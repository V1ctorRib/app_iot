import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { ehViolacaoUnica, type Db } from "../../compartilhado/db.js";
import { conflito, naoEncontrado } from "../../compartilhado/erros.js";
import { garantirSala, type ServicoBotoeiras } from "./servico.js";
import { idDaRota } from "../../compartilhado/idDaRota.js";

/** Salas (RF10) e painel de botoeiras (RF12). */
export function rotasSalas(app: FastifyInstance, db: Db, botoeiras: ServicoBotoeiras) {
  const admin = { preHandler: app.exigirPerfil("administrador") };

  app.get("/botoeiras", { preHandler: app.exigirPerfil("gestor", "administrador") }, async () =>
    botoeiras.listar(),
  );

  app.get(
    "/admin/salas",
    admin,
    async () => (await db.query("SELECT id, codigo, nome, ativa FROM salas ORDER BY nome")).rows,
  );

  app.post("/admin/salas", admin, async (req, rep) => {
    const d = z
      .object({
        codigo: z
          .string()
          .trim()
          .toLowerCase()
          .regex(/^[a-z0-9_-]{2,40}$/, "Igual ao SALA_ID do firmware, ex.: sala-03"),
        nome: z
          .string()
          .trim()
          .min(1)
          .max(8, "O nome exibido na botoeira tem no máximo 8 caracteres"),
      })
      .parse(req.body);
    const existe = await db.query("SELECT 1 FROM salas WHERE codigo = $1", [d.codigo]);
    if (existe.rowCount) throw conflito("codigo_em_uso", "Já existe uma sala com este código");
    try {
      const id = await garantirSala(db, d.codigo, d.nome);
      return rep
        .code(201)
        .send(
          (await db.query("SELECT id, codigo, nome, ativa FROM salas WHERE id = $1", [id])).rows[0],
        );
    } catch (e) {
      if (ehViolacaoUnica(e)) throw conflito("codigo_em_uso", "Já existe uma sala com este código");
      throw e;
    }
  });

  app.patch("/admin/salas/:id", admin, async (req) => {
    const id = idDaRota(req.params, "Sala não encontrada");
    const d = z
      .object({ nome: z.string().trim().min(1).max(8).optional(), ativa: z.boolean().optional() })
      .parse(req.body);
    const { rows } = await db.query(
      "UPDATE salas SET nome = COALESCE($2, nome), ativa = COALESCE($3, ativa) WHERE id = $1 RETURNING id, codigo, nome, ativa",
      [id, d.nome ?? null, d.ativa ?? null],
    );
    if (!rows[0]) throw naoEncontrado("Sala não encontrada");
    return rows[0];
  });
}
