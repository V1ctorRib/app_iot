// Roteamento avancado: alterar uma rota, a matriz (padroes x areas), as excecoes por sala e o
// simulador. Toda escrita passa pela auditoria (ADR-0005) e pode ser desfeita.
import { endpoints } from "@botoeira/contrato";
import type { FastifyInstance } from "fastify";
import { origemDe } from "../../compartilhado/contexto.js";
import { ehViolacaoUnica, type Db, type Executor } from "../../compartilhado/db.js";
import { registrarEndpoint } from "../../compartilhado/endpoint.js";
import { conflito, naoEncontrado } from "../../compartilhado/erros.js";
import { ehUuid, idDaRota } from "../../compartilhado/idDaRota.js";
import type { ServicoAuditoria } from "../auditoria/servico.js";
import type { ServicoAvisos } from "../avisos/servico.js";
import type { SimuladorDeRotas } from "./simulador.js";

interface RetratoRotaDaSala {
  id: string;
  salaId: string;
  padrao: string;
  areaId: string;
  prioridadeMinima: "normal" | "alta" | null;
}

async function retratoRotaDaSala(
  c: Executor,
  id: string,
  travar = false,
): Promise<RetratoRotaDaSala | null> {
  const { rows } = await c.query<RetratoRotaDaSala>(
    `SELECT id, sala_id AS "salaId", padrao, area_id AS "areaId", prioridade_minima AS "prioridadeMinima"
       FROM rotas_sala WHERE id = $1 ${travar ? "FOR UPDATE" : ""}`,
    [id],
  );
  return rows[0] ?? null;
}

const SELECT_ROTA = (tabela: "rotas" | "rotas_sala") =>
  `SELECT r.id, r.padrao, r.prioridade_minima AS "prioridadeMinima",
          json_build_object('id', a.id, 'codigo', a.codigo, 'nome', a.nome) AS area
     FROM ${tabela} r JOIN areas a ON a.id = r.area_id`;

export function rotasDeRoteamento(
  app: FastifyInstance,
  db: Db,
  auditoria: ServicoAuditoria,
  avisos: ServicoAvisos,
  simulador: SimuladorDeRotas,
) {
  auditoria.registrarDesfazedor("rota.alterar", {
    atual: async (c, id) =>
      (
        await c.query(
          `SELECT id, padrao, area_id AS "areaId", prioridade_minima AS "prioridadeMinima"
             FROM rotas WHERE id = $1 FOR UPDATE`,
          [id],
        )
      ).rows[0] ?? null,
    restaurar: async (c, id, antes) => {
      const r = antes as { areaId: string; prioridadeMinima: string | null };
      await c.query("UPDATE rotas SET area_id = $2, prioridade_minima = $3 WHERE id = $1", [
        id,
        r.areaId,
        r.prioridadeMinima,
      ]);
    },
  });
  auditoria.registrarDesfazedor("rota_sala.criar", {
    atual: (c, id) => retratoRotaDaSala(c, id, true),
    restaurar: async (c, id) => {
      await c.query("DELETE FROM rotas_sala WHERE id = $1", [id]);
    },
  });
  auditoria.registrarDesfazedor("rota_sala.excluir", {
    atual: (c, id) => retratoRotaDaSala(c, id, true),
    restaurar: async (c, id, antes) => {
      const r = antes as RetratoRotaDaSala;
      await c.query(
        `INSERT INTO rotas_sala (id, sala_id, padrao, area_id, prioridade_minima)
         VALUES ($1, $2, $3, $4, $5)`,
        [id, r.salaId, r.padrao, r.areaId, r.prioridadeMinima],
      );
    },
  });

  registrarEndpoint(app, endpoints.adminAlterarRota, async (req) => {
    const id = idDaRota(req.params, "Rota não encontrada");
    const d = req.body;
    try {
      const r = await auditoria.mudar(
        { ator: req.usuario, origem: origemDe(req), motivo: d.motivo },
        async (c, auditar) => {
          const { rows } = await c.query(
            `SELECT id, padrao, area_id AS "areaId", prioridade_minima AS "prioridadeMinima"
               FROM rotas WHERE id = $1 FOR UPDATE`,
            [id],
          );
          const antes = rows[0];
          if (!antes) throw naoEncontrado("Rota não encontrada");
          const depois = (
            await c.query(
              `UPDATE rotas SET area_id = COALESCE($2, area_id),
                      prioridade_minima = CASE WHEN $4 THEN $3 ELSE prioridade_minima END
                WHERE id = $1
                RETURNING id, padrao, area_id AS "areaId", prioridade_minima AS "prioridadeMinima"`,
              [id, d.areaId ?? null, d.prioridadeMinima ?? null, d.prioridadeMinima !== undefined],
            )
          ).rows[0];
          await auditar({ acao: "rota.alterar", recurso: "rota", recursoId: id, antes, depois });
          return (await c.query(`${SELECT_ROTA("rotas")} WHERE r.id = $1`, [id])).rows[0];
        },
      );
      await avisos.reavaliarSemRota();
      return r;
    } catch (e) {
      if (ehViolacaoUnica(e))
        throw conflito("rota_existente", "Esta rota já existe para essa área");
      throw e;
    }
  });

  registrarEndpoint(app, endpoints.adminMatrizRotas, async () => {
    const areas = (
      await db.query<{ id: string; codigo: string; nome: string }>(
        "SELECT id, codigo, nome FROM areas WHERE ativa ORDER BY nome",
      )
    ).rows;
    const { rows } = await db.query<{
      padrao: string;
      celulas: { areaId: string; rotaId: string; prioridadeMinima: "normal" | "alta" | null }[];
      excecoes: number;
    }>(
      `SELECT r.padrao,
              json_agg(json_build_object('areaId', r.area_id, 'rotaId', r.id,
                                         'prioridadeMinima', r.prioridade_minima) ORDER BY a.nome) AS celulas,
              (SELECT count(DISTINCT rs.sala_id) FROM rotas_sala rs WHERE rs.padrao = r.padrao)::int AS excecoes
         FROM rotas r JOIN areas a ON a.id = r.area_id
        GROUP BY r.padrao ORDER BY r.padrao`,
    );
    return { areas, linhas: rows };
  });

  registrarEndpoint(app, endpoints.simularRota, async (req) => simulador.simular(req.body));

  // ---- Excecoes por sala ----
  const salaExiste = async (id: string) => {
    if (!ehUuid(id) || !(await db.query("SELECT 1 FROM salas WHERE id = $1", [id])).rowCount)
      throw naoEncontrado("Sala não encontrada");
  };

  registrarEndpoint(app, endpoints.adminListarRotasDaSala, async (req) => {
    await salaExiste(req.params.id);
    return (
      await db.query(
        `${SELECT_ROTA("rotas_sala")} WHERE r.sala_id = $1 ORDER BY r.padrao, a.nome`,
        [req.params.id],
      )
    ).rows;
  });

  registrarEndpoint(app, endpoints.adminCriarRotaDaSala, async (req, rep) => {
    await salaExiste(req.params.id);
    const d = req.body;
    try {
      const criada = await auditoria.mudar(
        { ator: req.usuario, origem: origemDe(req), motivo: d.motivo },
        async (c, auditar) => {
          const { rows } = await c.query<{ id: string }>(
            `INSERT INTO rotas_sala (sala_id, padrao, area_id, prioridade_minima)
             VALUES ($1, $2, $3, $4) RETURNING id`,
            [req.params.id, d.padrao, d.areaId, d.prioridadeMinima],
          );
          const id = rows[0]!.id;
          await auditar({
            acao: "rota_sala.criar",
            recurso: "rota_sala",
            recursoId: id,
            antes: null,
            depois: await retratoRotaDaSala(c, id),
          });
          return { id };
        },
      );
      return rep.code(201).send(criada);
    } catch (e) {
      if (ehViolacaoUnica(e))
        throw conflito("rota_existente", "Esta exceção já existe para essa sala e área");
      throw e;
    }
  });

  registrarEndpoint(app, endpoints.adminExcluirRotaDaSala, async (req) => {
    const { id: salaId, rotaId } = req.params;
    if (!ehUuid(salaId) || !ehUuid(rotaId)) throw naoEncontrado("Exceção não encontrada");
    await auditoria.mudar({ ator: req.usuario, origem: origemDe(req) }, async (c, auditar) => {
      const antes = await retratoRotaDaSala(c, rotaId, true);
      if (!antes || antes.salaId !== salaId) throw naoEncontrado("Exceção não encontrada");
      await c.query("DELETE FROM rotas_sala WHERE id = $1", [rotaId]);
      await auditar({
        acao: "rota_sala.excluir",
        recurso: "rota_sala",
        recursoId: rotaId,
        antes,
        depois: null,
      });
    });
  });
}
