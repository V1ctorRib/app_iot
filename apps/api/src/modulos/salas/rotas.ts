import { endpoints } from "@botoeira/contrato";
import type { FastifyInstance } from "fastify";
import { registrarEndpoint } from "../../compartilhado/endpoint.js";
import { ehViolacaoUnica, type Db } from "../../compartilhado/db.js";
import { conflito, naoEncontrado } from "../../compartilhado/erros.js";
import { garantirSala, type ServicoBotoeiras } from "./servico.js";
import { idDaRota } from "../../compartilhado/idDaRota.js";

/** Salas (RF10) e painel de botoeiras (RF12). */
export function rotasSalas(app: FastifyInstance, db: Db, botoeiras: ServicoBotoeiras) {
  registrarEndpoint(app, endpoints.listarBotoeiras, async () => botoeiras.listar());

  registrarEndpoint(
    app,
    endpoints.adminListarSalas,
    async () => (await db.query("SELECT id, codigo, nome, ativa FROM salas ORDER BY nome")).rows,
  );

  registrarEndpoint(app, endpoints.adminCriarSala, async (req) => {
    const d = req.body;
    const existe = await db.query("SELECT 1 FROM salas WHERE codigo = $1", [d.codigo]);
    if (existe.rowCount) throw conflito("codigo_em_uso", "Já existe uma sala com este código");
    try {
      const id = await garantirSala(db, d.codigo, d.nome);
      return (await db.query("SELECT id, codigo, nome, ativa FROM salas WHERE id = $1", [id]))
        .rows[0];
    } catch (e) {
      if (ehViolacaoUnica(e)) throw conflito("codigo_em_uso", "Já existe uma sala com este código");
      throw e;
    }
  });

  registrarEndpoint(app, endpoints.adminAlterarSala, async (req) => {
    const id = idDaRota(req.params, "Sala não encontrada");
    const d = req.body;
    const { rows } = await db.query(
      "UPDATE salas SET nome = COALESCE($2, nome), ativa = COALESCE($3, ativa) WHERE id = $1 RETURNING id, codigo, nome, ativa",
      [id, d.nome ?? null, d.ativa ?? null],
    );
    if (!rows[0]) throw naoEncontrado("Sala não encontrada");
    return rows[0];
  });
}
