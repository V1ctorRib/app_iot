// Avisos da operacao: a lista respeita o escopo (as listas filtram em silencio) e resolver um aviso
// de fora do escopo responde 404 com registro em auditoria_acessos (regra 1).
import { endpoints } from "@botoeira/contrato";
import type { FastifyInstance } from "fastify";
import { registrarEndpoint } from "../../compartilhado/endpoint.js";
import { idDaRota } from "../../compartilhado/idDaRota.js";
import type { ServicoAvisos } from "./servico.js";

export function rotasAvisos(app: FastifyInstance, avisos: ServicoAvisos, fuso: string) {
  registrarEndpoint(app, endpoints.listarAvisos, async (req) =>
    avisos.listar(req.usuario, req.query.estado, req.query.limite, fuso),
  );

  registrarEndpoint(app, endpoints.resolverAviso, async (req) => {
    const id = idDaRota(req.params, "Aviso não encontrado");
    return avisos.resolver(req.usuario, id, req.body.nota);
  });
}
