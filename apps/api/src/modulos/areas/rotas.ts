import { endpoints } from "@botoeira/contrato";
import type { FastifyInstance } from "fastify";
import { registrarEndpoint } from "../../compartilhado/endpoint.js";
import { ehViolacaoUnica, type Db } from "../../compartilhado/db.js";
import { conflito, naoEncontrado } from "../../compartilhado/erros.js";
import { idDaRota } from "../../compartilhado/idDaRota.js";

/** Areas e tabela de rotas (RF10, secao 3, regra 1: editavel sem mudar o firmware). */
export function rotasAreas(app: FastifyInstance, db: Db) {
  // Lista publica para usuarios logados (ex.: escolher destino de transferencia)
  registrarEndpoint(
    app,
    endpoints.listarAreas,
    async () =>
      (await db.query("SELECT id, codigo, nome FROM areas WHERE ativa ORDER BY nome")).rows,
  );

  registrarEndpoint(
    app,
    endpoints.adminListarAreas,
    async () => (await db.query("SELECT id, codigo, nome, ativa FROM areas ORDER BY nome")).rows,
  );

  registrarEndpoint(app, endpoints.adminCriarArea, async (req) => {
    const d = req.body;
    try {
      const { rows } = await db.query(
        "INSERT INTO areas (codigo, nome) VALUES ($1, $2) RETURNING id, codigo, nome, ativa",
        [d.codigo, d.nome],
      );
      return rows[0];
    } catch (e) {
      if (ehViolacaoUnica(e)) throw conflito("codigo_em_uso", "Já existe uma área com este código");
      throw e;
    }
  });

  registrarEndpoint(app, endpoints.adminAlterarArea, async (req) => {
    const id = idDaRota(req.params, "Área não encontrada");
    const d = req.body;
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
  registrarEndpoint(
    app,
    endpoints.adminListarRotas,
    async () =>
      (
        await db.query(
          `SELECT r.id, r.padrao, r.prioridade_minima AS "prioridadeMinima",
              json_build_object('id', a.id, 'codigo', a.codigo, 'nome', a.nome) AS area
         FROM rotas r JOIN areas a ON a.id = r.area_id ORDER BY r.padrao, a.nome`,
        )
      ).rows,
  );

  registrarEndpoint(app, endpoints.adminCriarRota, async (req) => {
    const d = req.body;
    try {
      const { rows } = await db.query(
        "INSERT INTO rotas (padrao, area_id, prioridade_minima) VALUES ($1, $2, $3) RETURNING id",
        [d.padrao, d.areaId, d.prioridadeMinima],
      );
      return rows[0];
    } catch (e) {
      if (ehViolacaoUnica(e))
        throw conflito("rota_existente", "Esta rota já existe para essa área");
      throw e;
    }
  });

  registrarEndpoint(app, endpoints.adminExcluirRota, async (req) => {
    const id = idDaRota(req.params, "Rota não encontrada");
    await db.query("DELETE FROM rotas WHERE id = $1", [id]);
  });
}
