// Operacao e painel de parede. Um filtro de area fora do escopo responde 404 e vai para
// auditoria_acessos (regra 1); sem filtro, vale o escopo inteiro de quem pede.
import { endpoints } from "@botoeira/contrato";
import type { FastifyInstance } from "fastify";
import type { Db } from "../../compartilhado/db.js";
import { registrarEndpoint } from "../../compartilhado/endpoint.js";
import { idDaRota } from "../../compartilhado/idDaRota.js";
import { areasDoEscopo, resolverFiltroDeAreas } from "../permissoes/escopo.js";
import type { ServicoOperacao } from "./servico.js";

export function rotasOperacao(app: FastifyInstance, db: Db, operacao: ServicoOperacao) {
  const areas = (u: Parameters<typeof resolverFiltroDeAreas>[1], pedidas?: string[]) =>
    resolverFiltroDeAreas(db, u, pedidas, "listar", "operacao");

  registrarEndpoint(app, endpoints.operacaoAgora, async (req) =>
    operacao.agora(await areas(req.usuario, req.query.areaIds)),
  );
  registrarEndpoint(app, endpoints.operacaoSalas, async (req) =>
    operacao.salas(await areas(req.usuario, req.query.areaIds)),
  );
  registrarEndpoint(app, endpoints.operacaoSala, async (req) =>
    operacao.sala(areasDoEscopo(req.usuario), idDaRota(req.params, "Sala não encontrada")),
  );
  registrarEndpoint(app, endpoints.operacaoEquipe, async (req) =>
    operacao.equipe(await areas(req.usuario, req.query.areaIds)),
  );
  // O painel ve o proprio escopo (sem areas: a operacao toda); a resposta nunca leva nomes
  registrarEndpoint(app, endpoints.painelEstado, async (req) =>
    operacao.painel(areasDoEscopo(req.usuario)),
  );
}
