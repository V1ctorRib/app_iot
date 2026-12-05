import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { idDaRota } from "../../compartilhado/idDaRota.js";
import type { ServicoChamados } from "./servico.js";

const listaStatus = z
  .string()
  .transform((s) =>
    s
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
  )
  .pipe(z.array(z.enum(["aguardando", "a_caminho", "atendido", "cancelado"])));

const filtros = z.object({
  status: listaStatus.optional(),
  de: z.coerce.date().optional(),
  ate: z.coerce.date().optional(),
  sala: z.string().optional(),
  area: z.string().optional(),
  ordem: z.enum(["fila", "recentes"]).optional(),
  limite: z.coerce.number().int().optional(),
});

export function rotasChamados(app: FastifyInstance, chamados: ServicoChamados) {
  const autenticado = { preHandler: app.autenticar };
  const id = (p: unknown) => idDaRota(p, "Chamado não encontrado");

  // Lista SEMPRE filtrada pelas areas do usuario (agente) - gestor/admin veem tudo
  app.get("/chamados", autenticado, async (req) =>
    chamados.listar(req.usuario, filtros.parse(req.query)),
  );

  app.get("/chamados/:id", autenticado, async (req) =>
    chamados.detalhar(req.usuario, id(req.params)),
  );

  app.post("/chamados/:id/a-caminho", autenticado, async (req) =>
    chamados.aCaminho(req.usuario, id(req.params)),
  );

  app.post("/chamados/:id/concluir", autenticado, async (req) =>
    chamados.concluir(req.usuario, id(req.params)),
  );

  app.post("/chamados/:id/transferir", autenticado, async (req) => {
    const { area } = z.object({ area: z.string().min(1) }).parse(req.body);
    return chamados.transferir(req.usuario, id(req.params), area);
  });
}
