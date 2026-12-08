import { endpoints } from "@botoeira/contrato";
import type { FastifyInstance } from "fastify";
import { origemDe } from "../../compartilhado/contexto.js";
import { gerarCsv } from "../../compartilhado/csv.js";
import { registrarEndpoint } from "../../compartilhado/endpoint.js";
import { naoEncontrado } from "../../compartilhado/erros.js";
import type { ServicoAuditoria } from "./servico.js";

export function rotasAuditoria(app: FastifyInstance, auditoria: ServicoAuditoria) {
  registrarEndpoint(app, endpoints.listarAuditoria, async (req) => auditoria.listar(req.query));

  registrarEndpoint(app, endpoints.exportarAuditoria, async (req, rep) => {
    const linhas = await auditoria.listar({ ...req.query, limite: 5000 });
    const csv = gerarCsv(
      [
        "id",
        "quando",
        "quem",
        "perfil",
        "acao",
        "recurso",
        "recurso_id",
        "motivo",
        "ip",
        "antes",
        "depois",
        "desfaz",
      ],
      linhas.map((l) => [
        l.id,
        l.criadoEm,
        l.ator?.nome ?? "Sistema",
        l.ator?.perfil,
        l.acao,
        l.recurso,
        l.recursoId,
        l.motivo,
        l.ip,
        l.antes,
        l.depois,
        l.desfazId,
      ]),
    );
    return rep
      .code(200)
      .header("content-type", "text/csv; charset=utf-8")
      .header("content-disposition", 'attachment; filename="auditoria.csv"')
      .send(csv);
  });

  registrarEndpoint(app, endpoints.desfazerAuditoria, async (req) => {
    if (!/^\d+$/.test(req.params.id)) throw naoEncontrado("Registro de auditoria não encontrado");
    return auditoria.desfazer(
      { ator: req.usuario, origem: origemDe(req), motivo: req.body.motivo },
      req.params.id,
    );
  });
}
