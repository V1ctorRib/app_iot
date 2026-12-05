import { endpoints } from "@botoeira/contrato";
import type { FastifyInstance } from "fastify";
import { origemDe } from "../../compartilhado/contexto.js";
import { registrarEndpoint } from "../../compartilhado/endpoint.js";
import { ehViolacaoUnica, type Db, type Executor } from "../../compartilhado/db.js";
import { conflito, naoEncontrado } from "../../compartilhado/erros.js";
import { idDaRota } from "../../compartilhado/idDaRota.js";
import type { ServicoAuditoria } from "../auditoria/servico.js";
import { garantirSala, type ServicoBotoeiras } from "./servico.js";

interface RetratoSala {
  id: string;
  codigo: string;
  nome: string;
  ativa: boolean;
}

async function retratoSala(c: Executor, id: string, travar = false): Promise<RetratoSala | null> {
  const { rows } = await c.query<RetratoSala>(
    `SELECT id, codigo, nome, ativa FROM salas WHERE id = $1 ${travar ? "FOR UPDATE" : ""}`,
    [id],
  );
  return rows[0] ?? null;
}

/** Salas (RF10) e painel de botoeiras (RF12). */
export function rotasSalas(
  app: FastifyInstance,
  db: Db,
  botoeiras: ServicoBotoeiras,
  auditoria: ServicoAuditoria,
) {
  auditoria.registrarDesfazedor("sala.alterar", {
    atual: (c, id) => retratoSala(c, id, true),
    restaurar: async (c, id, antes) => {
      const s = antes as RetratoSala;
      await c.query("UPDATE salas SET nome = $2, ativa = $3 WHERE id = $1", [id, s.nome, s.ativa]);
    },
  });

  registrarEndpoint(app, endpoints.listarBotoeiras, async () => botoeiras.listar());

  registrarEndpoint(
    app,
    endpoints.adminListarSalas,
    async () => (await db.query("SELECT id, codigo, nome, ativa FROM salas ORDER BY nome")).rows,
  );

  registrarEndpoint(app, endpoints.adminCriarSala, async (req) => {
    const d = req.body;
    try {
      return await auditoria.mudar(
        { ator: req.usuario, origem: origemDe(req), motivo: d.motivo },
        async (c, auditar) => {
          const existe = await c.query("SELECT 1 FROM salas WHERE codigo = $1", [d.codigo]);
          if (existe.rowCount)
            throw conflito("codigo_em_uso", "Já existe uma sala com este código");
          const id = await garantirSala(c, d.codigo, d.nome);
          const sala = (await retratoSala(c, id))!;
          await auditar({
            acao: "sala.criar",
            recurso: "sala",
            recursoId: id,
            antes: null,
            depois: sala,
          });
          return sala;
        },
      );
    } catch (e) {
      if (ehViolacaoUnica(e)) throw conflito("codigo_em_uso", "Já existe uma sala com este código");
      throw e;
    }
  });

  registrarEndpoint(app, endpoints.adminAlterarSala, async (req) => {
    const id = idDaRota(req.params, "Sala não encontrada");
    const d = req.body;
    return auditoria.mudar(
      { ator: req.usuario, origem: origemDe(req), motivo: d.motivo },
      async (c, auditar) => {
        const antes = await retratoSala(c, id, true);
        if (!antes) throw naoEncontrado("Sala não encontrada");
        const { rows } = await c.query<RetratoSala>(
          "UPDATE salas SET nome = COALESCE($2, nome), ativa = COALESCE($3, ativa) WHERE id = $1 RETURNING id, codigo, nome, ativa",
          [id, d.nome ?? null, d.ativa ?? null],
        );
        await auditar({
          acao: "sala.alterar",
          recurso: "sala",
          recursoId: id,
          antes,
          depois: rows[0],
        });
        return rows[0]!;
      },
    );
  });
}
