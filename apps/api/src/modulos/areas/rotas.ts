import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { ehViolacaoUnica, type Db } from "../../compartilhado/db.js";
import { conflito, naoEncontrado } from "../../compartilhado/erros.js";
import { idDaRota } from "../../compartilhado/idDaRota.js";

const codigo = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_-]{2,30}$/, "Use letras minúsculas, números, _ ou -");
const padrao = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]+\*?$/, "Use o código exato (ex.: limpeza) ou prefixo com * (ex.: manut_*)");

/** Areas e tabela de rotas (RF10, secao 3, regra 1: editavel sem mudar o firmware). */
export function rotasAreas(app: FastifyInstance, db: Db) {
  const admin = { preHandler: app.exigirPerfil("administrador") };

  // Lista publica para usuarios logados (ex.: escolher destino de transferencia)
  app.get(
    "/areas",
    { preHandler: app.autenticar },
    async () =>
      (await db.query("SELECT id, codigo, nome FROM areas WHERE ativa ORDER BY nome")).rows,
  );

  app.get(
    "/admin/areas",
    admin,
    async () => (await db.query("SELECT id, codigo, nome, ativa FROM areas ORDER BY nome")).rows,
  );

  app.post("/admin/areas", admin, async (req, rep) => {
    const d = z.object({ codigo, nome: z.string().trim().min(2) }).parse(req.body);
    try {
      const { rows } = await db.query(
        "INSERT INTO areas (codigo, nome) VALUES ($1, $2) RETURNING id, codigo, nome, ativa",
        [d.codigo, d.nome],
      );
      return rep.code(201).send(rows[0]);
    } catch (e) {
      if (ehViolacaoUnica(e)) throw conflito("codigo_em_uso", "Já existe uma área com este código");
      throw e;
    }
  });

  app.patch("/admin/areas/:id", admin, async (req) => {
    const id = idDaRota(req.params, "Área não encontrada");
    const d = z
      .object({ nome: z.string().trim().min(2).optional(), ativa: z.boolean().optional() })
      .parse(req.body);
    const { rows } = await db.query(
      `UPDATE areas SET nome = COALESCE($2, nome), ativa = COALESCE($3, ativa)
        WHERE id = $1 AND (codigo NOT IN ('triagem', 'gestao') OR $3::boolean IS DISTINCT FROM false)
       RETURNING id, codigo, nome, ativa`,
      [id, d.nome ?? null, d.ativa ?? null],
    );
    if (!rows[0])
      throw naoEncontrado("Área não encontrada (Triagem e Gestão não podem ser desativadas)");
    return rows[0];
  });

  // ---- Rotas ----
  app.get(
    "/admin/rotas",
    admin,
    async () =>
      (
        await db.query(
          `SELECT r.id, r.padrao, r.prioridade_minima AS "prioridadeMinima",
              json_build_object('id', a.id, 'codigo', a.codigo, 'nome', a.nome) AS area
         FROM rotas r JOIN areas a ON a.id = r.area_id ORDER BY r.padrao, a.nome`,
        )
      ).rows,
  );

  app.post("/admin/rotas", admin, async (req, rep) => {
    const d = z
      .object({
        padrao,
        areaId: z.string().uuid(),
        prioridadeMinima: z.enum(["normal", "alta"]).nullable().default(null),
      })
      .parse(req.body);
    try {
      const { rows } = await db.query(
        "INSERT INTO rotas (padrao, area_id, prioridade_minima) VALUES ($1, $2, $3) RETURNING id",
        [d.padrao, d.areaId, d.prioridadeMinima],
      );
      return rep.code(201).send(rows[0]);
    } catch (e) {
      if (ehViolacaoUnica(e))
        throw conflito("rota_existente", "Esta rota já existe para essa área");
      throw e;
    }
  });

  app.delete("/admin/rotas/:id", admin, async (req, rep) => {
    const id = idDaRota(req.params, "Rota não encontrada");
    await db.query("DELETE FROM rotas WHERE id = $1", [id]);
    return rep.code(204).send();
  });
}
