import { endpoints, type Perfil } from "@botoeira/contrato";
import type { FastifyInstance } from "fastify";
import { origemDe } from "../../compartilhado/contexto.js";
import { registrarEndpoint } from "../../compartilhado/endpoint.js";
import { ehViolacaoUnica, type Db, type Executor } from "../../compartilhado/db.js";
import { conflito, invalido, naoEncontrado } from "../../compartilhado/erros.js";
import { idDaRota } from "../../compartilhado/idDaRota.js";
import { mesmoRetrato, type ServicoAuditoria } from "../auditoria/servico.js";
import type { ServicoAutenticacao } from "../autenticacao/servico.js";
import { gerarHashSenha, validarForcaSenha } from "../autenticacao/senhas.js";
import type { HubTempoReal } from "../notificacoes/hub.js";
import { buscarUsuario, definirAreas, listarUsuarios } from "./repositorio.js";

/** O que a auditoria guarda de um usuario: nunca a senha nem tokens. */
export interface RetratoUsuario {
  id: string;
  nome: string;
  email: string;
  perfil: Perfil;
  ativo: boolean;
  aprovacao: string;
  areaIds: string[];
}

export async function retratoUsuario(
  c: Executor,
  id: string,
  travar = false,
): Promise<RetratoUsuario | null> {
  if (travar) await c.query("SELECT 1 FROM usuarios WHERE id = $1 FOR UPDATE", [id]);
  const { rows } = await c.query<RetratoUsuario>(
    `SELECT u.id, u.nome, u.email, u.perfil, u.ativo, u.aprovacao,
            COALESCE(array_agg(ua.area_id::text ORDER BY ua.area_id) FILTER (WHERE ua.area_id IS NOT NULL), '{}') AS "areaIds"
       FROM usuarios u LEFT JOIN usuario_areas ua ON ua.usuario_id = u.id
      WHERE u.id = $1 GROUP BY u.id`,
    [id],
  );
  return rows[0] ?? null;
}

/** Revoga as sessoes e tira os aparelhos de push (na transacao da desativacao). */
export async function revogarAcessos(c: Executor, usuarioId: string): Promise<void> {
  await c.query(
    `UPDATE sessoes SET revogada_em = now(), motivo_revogacao = 'desativacao'
      WHERE usuario_id = $1 AND revogada_em IS NULL`,
    [usuarioId],
  );
  await c.query("DELETE FROM dispositivos_push WHERE usuario_id = $1", [usuarioId]);
}

/** Cadastro de usuarios (RF10) - somente administrador. */
export function rotasUsuarios(
  app: FastifyInstance,
  db: Db,
  auth: ServicoAutenticacao,
  hub: HubTempoReal,
  auditoria: ServicoAuditoria,
) {
  auditoria.registrarDesfazedor("usuario.alterar", {
    atual: (c, id) => retratoUsuario(c, id, true),
    restaurar: async (c, id, antes) => {
      const u = antes as RetratoUsuario;
      await c.query(
        `UPDATE usuarios SET nome = $2, perfil = $3, ativo = $4,
                desativado_em = CASE WHEN $4 THEN NULL ELSE COALESCE(desativado_em, now()) END
          WHERE id = $1`,
        [id, u.nome, u.perfil, u.ativo],
      );
      await definirAreas(c, id, u.areaIds);
      if (!u.ativo) await revogarAcessos(c, id);
    },
    depois: (id) => hub.desconectarUsuario(id, "permissoes_alteradas"),
  });

  registrarEndpoint(app, endpoints.adminListarUsuarios, async () => listarUsuarios(db));

  registrarEndpoint(app, endpoints.adminCriarUsuario, async (req) => {
    const d = req.body;
    const fraca = validarForcaSenha(d.senha);
    if (fraca) throw invalido(fraca);
    const hash = await gerarHashSenha(d.senha);
    try {
      const id = await auditoria.mudar(
        { ator: req.usuario, origem: origemDe(req), motivo: d.motivo },
        async (c, auditar) => {
          const { rows } = await c.query<{ id: string }>(
            "INSERT INTO usuarios (nome, email, senha_hash, perfil) VALUES ($1, $2, $3, $4) RETURNING id",
            [d.nome, d.email, hash, d.perfil],
          );
          const novo = rows[0]!.id;
          await definirAreas(c, novo, d.areaIds);
          await auditar({
            acao: "usuario.criar",
            recurso: "usuario",
            recursoId: novo,
            antes: null,
            depois: await retratoUsuario(c, novo),
          });
          return novo;
        },
      );
      return (await buscarUsuario(db, id))!;
    } catch (e) {
      if (ehViolacaoUnica(e))
        throw conflito("email_em_uso", "Já existe um usuário com este e-mail");
      throw e;
    }
  });

  registrarEndpoint(app, endpoints.adminAlterarUsuario, async (req) => {
    const id = idDaRota(req.params, "Usuário não encontrado");
    const d = req.body;
    if (id === req.usuario.id && (d.ativo === false || (d.perfil && d.perfil !== "administrador")))
      throw invalido("Você não pode desativar nem rebaixar o próprio usuário");
    if (d.senha !== undefined) {
      const fraca = validarForcaSenha(d.senha);
      if (fraca) throw invalido(fraca);
    }
    const hash = d.senha !== undefined ? await gerarHashSenha(d.senha) : undefined;

    await auditoria.mudar(
      { ator: req.usuario, origem: origemDe(req), motivo: d.motivo },
      async (c, auditar) => {
        const antes = await retratoUsuario(c, id, true);
        if (!antes) throw naoEncontrado("Usuário não encontrado");
        await c.query(
          `UPDATE usuarios SET nome = COALESCE($2, nome), perfil = COALESCE($3, perfil),
                  ativo = COALESCE($4, ativo), senha_hash = COALESCE($5, senha_hash),
                  desativado_em = CASE WHEN $4::boolean IS NULL THEN desativado_em
                                       WHEN $4 THEN NULL ELSE COALESCE(desativado_em, now()) END,
                  tentativas_falhas = CASE WHEN $5::text IS NULL THEN tentativas_falhas ELSE 0 END,
                  bloqueado_ate = CASE WHEN $5::text IS NULL THEN bloqueado_ate ELSE NULL END
            WHERE id = $1`,
          [id, d.nome ?? null, d.perfil ?? null, d.ativo ?? null, hash ?? null],
        );
        if (d.areaIds) await definirAreas(c, id, d.areaIds);
        const depois = await retratoUsuario(c, id);
        if (!hash || !mesmoRetrato(antes, depois))
          await auditar({
            acao: "usuario.alterar",
            recurso: "usuario",
            recursoId: id,
            antes,
            depois,
          });
        // a senha nunca vai para a auditoria: so o fato de ter sido trocada
        if (hash)
          await auditar({
            acao: "usuario.senha_definida",
            recurso: "usuario",
            recursoId: id,
            antes: null,
            depois: { id },
          });
      },
    );

    // Desativado ou senha trocada: tokens revogados, push removido, WebSocket derrubado (T12)
    if (d.ativo === false || hash)
      await auth.revogarTudo(
        id,
        d.ativo === false ? "desativacao" : "senha_alterada",
        req.usuario.id,
      );
    if (d.ativo === false || hash || d.areaIds || d.perfil)
      hub.desconectarUsuario(id, "permissoes_alteradas");
    return (await buscarUsuario(db, id))!;
  });
}
