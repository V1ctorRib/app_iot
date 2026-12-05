import { endpoints } from "@botoeira/contrato";
import type { FastifyInstance } from "fastify";
import { registrarEndpoint } from "../../compartilhado/endpoint.js";
import { idDaRota } from "../../compartilhado/idDaRota.js";
import type { ServicoChamados } from "./servico.js";

export function rotasChamados(app: FastifyInstance, chamados: ServicoChamados) {
  const id = (p: unknown) => idDaRota(p, "Chamado não encontrado");

  // Lista SEMPRE filtrada pelas areas do usuario (agente) - gestor/admin veem tudo
  registrarEndpoint(app, endpoints.listarChamados, async (req) =>
    chamados.listar(req.usuario, req.query),
  );

  registrarEndpoint(app, endpoints.detalharChamado, async (req) =>
    chamados.detalhar(req.usuario, id(req.params)),
  );

  registrarEndpoint(app, endpoints.aCaminho, async (req) =>
    chamados.aCaminho(req.usuario, id(req.params)),
  );

  registrarEndpoint(app, endpoints.concluir, async (req) =>
    chamados.concluir(req.usuario, id(req.params)),
  );

  registrarEndpoint(app, endpoints.transferir, async (req) =>
    chamados.transferir(req.usuario, id(req.params), req.body.area),
  );
}
