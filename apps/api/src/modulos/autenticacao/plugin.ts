import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Db } from "../../compartilhado/db.js";
import { naoAutenticado, proibido } from "../../compartilhado/erros.js";
import type { Permissao } from "@botoeira/contrato";
import { origemDe, type Origem } from "../../compartilhado/contexto.js";
import { ehUuid } from "../../compartilhado/idDaRota.js";
import type { UsuarioAtual } from "../../compartilhado/tipos.js";
import { carregarUsuarioAtual } from "../usuarios/repositorio.js";

declare module "@fastify/jwt" {
  interface FastifyJWT {
    payload: { sub: string; sid: string };
    user: { sub: string; sid: string };
  }
}

declare module "fastify" {
  interface FastifyRequest {
    usuario: UsuarioAtual;
  }
  interface FastifyInstance {
    autenticar: (req: FastifyRequest, rep: FastifyReply) => Promise<void>;
    /** Autentica e exige TODAS as permissoes (403 sem elas). */
    exigirPermissao: (
      ...ps: Permissao[]
    ) => (req: FastifyRequest, rep: FastifyReply) => Promise<void>;
  }
}

/**
 * Valida o token e recarrega o usuario do banco: usuario desativado ou sessao encerrada perde o
 * acesso na hora (T12, T24).
 */
export async function usuarioDoToken(
  app: FastifyInstance,
  db: Db,
  token: string,
  origem?: Origem,
): Promise<UsuarioAtual> {
  let sub: string;
  let sid: string;
  try {
    ({ sub, sid } = app.jwt.verify<{ sub: string; sid: string }>(token));
  } catch {
    throw naoAutenticado();
  }
  if (!ehUuid(sub) || !ehUuid(sid)) throw naoAutenticado();
  const u = await carregarUsuarioAtual(db, sub, sid, origem);
  if (!u) throw naoAutenticado();
  return u;
}

export function registrarAutenticacao(app: FastifyInstance, db: Db): void {
  app.decorateRequest("usuario", null as unknown as UsuarioAtual);

  app.decorate("autenticar", async (req: FastifyRequest) => {
    const cab = req.headers.authorization;
    if (!cab?.startsWith("Bearer ")) throw naoAutenticado();
    req.usuario = await usuarioDoToken(app, db, cab.slice(7), origemDe(req));
  });

  app.decorate(
    "exigirPermissao",
    (...ps: Permissao[]) =>
      async (req: FastifyRequest, rep: FastifyReply) => {
        await app.autenticar(req, rep);
        if (!ps.every((p) => req.usuario.permissoes.has(p))) throw proibido();
      },
  );
}
