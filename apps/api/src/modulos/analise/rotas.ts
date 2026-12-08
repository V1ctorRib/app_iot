// Analise: toda rota resolve o periodo e o escopo. Uma area pedida fora do escopo responde 404 e
// vai para auditoria_acessos (regra 1); sem filtro, vale o escopo inteiro de quem pede.
import { endpoints, type ConsultaAnalise } from "@botoeira/contrato";
import type { FastifyInstance } from "fastify";
import type { Db } from "../../compartilhado/db.js";
import { registrarEndpoint } from "../../compartilhado/endpoint.js";
import type { Relogio } from "../../compartilhado/relogio.js";
import type { UsuarioAtual } from "../../compartilhado/tipos.js";
import { resolverFiltroDeAreas } from "../permissoes/escopo.js";
import { resolverPeriodo, type Periodo, type ServicoAnalise } from "./servico.js";

export function rotasAnalise(
  app: FastifyInstance,
  db: Db,
  analise: ServicoAnalise,
  relogio: Relogio,
) {
  const preparar = async (
    u: UsuarioAtual,
    q: ConsultaAnalise,
  ): Promise<[string[] | null, Periodo]> => [
    await resolverFiltroDeAreas(db, u, q.areaIds, "analisar", "analise"),
    resolverPeriodo(relogio.agora(), q.de, q.ate),
  ];

  registrarEndpoint(app, endpoints.analiseVisaoGeral, async (req) =>
    analise.visaoGeral(...(await preparar(req.usuario, req.query))),
  );
  registrarEndpoint(app, endpoints.analiseQuando, async (req) =>
    analise.quando(...(await preparar(req.usuario, req.query))),
  );
  registrarEndpoint(app, endpoints.analiseOnde, async (req) =>
    analise.onde(...(await preparar(req.usuario, req.query))),
  );
  registrarEndpoint(app, endpoints.analiseRoteamento, async (req) =>
    analise.roteamento(...(await preparar(req.usuario, req.query))),
  );
  registrarEndpoint(app, endpoints.analiseDesistencia, async (req) =>
    analise.desistencia(...(await preparar(req.usuario, req.query))),
  );
  // Nomes so para a gestao e para o lider (a propria equipe): pede analise.ver_pessoas
  registrarEndpoint(app, endpoints.analiseEquipe, async (req) =>
    analise.equipe(...(await preparar(req.usuario, req.query))),
  );
  registrarEndpoint(app, endpoints.analiseConfiabilidade, async (req) =>
    analise.confiabilidade(...(await preparar(req.usuario, req.query))),
  );
  registrarEndpoint(app, endpoints.analiseEmergencias, async (req) =>
    analise.emergencias(...(await preparar(req.usuario, req.query))),
  );
}
