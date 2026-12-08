// Achados na Analise: a lista filtra pelo escopo; um filtro de area fora dele, ou o detalhe de um
// achado de outra area, responde 404 com auditoria (regra 1).
import { endpoints } from "@botoeira/contrato";
import type { FastifyInstance } from "fastify";
import type { Db } from "../../compartilhado/db.js";
import { registrarEndpoint } from "../../compartilhado/endpoint.js";
import { idDaRota } from "../../compartilhado/idDaRota.js";
import { resolverFiltroDeAreas } from "../permissoes/escopo.js";
import type { ServicoAchados } from "./servico.js";

export function rotasAchados(app: FastifyInstance, db: Db, achados: ServicoAchados) {
  registrarEndpoint(app, endpoints.analiseAchados, async (req) => {
    const areas = await resolverFiltroDeAreas(
      db,
      req.usuario,
      req.query.areaIds,
      "listar",
      "achado",
    );
    return achados.listar(areas, req.query.estado, req.query.limite);
  });
  registrarEndpoint(app, endpoints.analiseAchado, async (req) =>
    achados.detalhar(req.usuario, idDaRota(req.params, "Achado não encontrado")),
  );
}
