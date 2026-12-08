import { endpoints } from "@botoeira/contrato";
import type { FastifyInstance } from "fastify";
import { origemDe } from "../../compartilhado/contexto.js";
import { registrarEndpoint } from "../../compartilhado/endpoint.js";
import { ehViolacaoUnica, type Db, type Executor } from "../../compartilhado/db.js";
import { conflito, naoEncontrado } from "../../compartilhado/erros.js";
import { idDaRota } from "../../compartilhado/idDaRota.js";
import type { ServicoAuditoria } from "../auditoria/servico.js";
import type { ServicoAvisos } from "../avisos/servico.js";

interface RetratoArea {
  id: string;
  codigo: string;
  nome: string;
  ativa: boolean;
}
interface RetratoRota {
  id: string;
  padrao: string;
  areaId: string;
  prioridadeMinima: "normal" | "alta" | null;
}

async function retratoArea(c: Executor, id: string, travar = false): Promise<RetratoArea | null> {
  const { rows } = await c.query<RetratoArea>(
    `SELECT id, codigo, nome, ativa FROM areas WHERE id = $1 ${travar ? "FOR UPDATE" : ""}`,
    [id],
  );
  return rows[0] ?? null;
}

async function retratoRota(c: Executor, id: string, travar = false): Promise<RetratoRota | null> {
  const { rows } = await c.query<RetratoRota>(
    `SELECT id, padrao, area_id AS "areaId", prioridade_minima AS "prioridadeMinima"
       FROM rotas WHERE id = $1 ${travar ? "FOR UPDATE" : ""}`,
    [id],
  );
  return rows[0] ?? null;
}

/** Areas e tabela de rotas (RF10, secao 3, regra 1: editavel sem mudar o firmware). */
export function rotasAreas(
  app: FastifyInstance,
  db: Db,
  auditoria: ServicoAuditoria,
  avisos: ServicoAvisos,
) {
  auditoria.registrarDesfazedor("area.alterar", {
    atual: (c, id) => retratoArea(c, id, true),
    restaurar: async (c, id, antes) => {
      const a = antes as RetratoArea;
      await c.query("UPDATE areas SET nome = $2, ativa = $3 WHERE id = $1", [id, a.nome, a.ativa]);
    },
  });
  auditoria.registrarDesfazedor("rota.criar", {
    atual: (c, id) => retratoRota(c, id, true),
    restaurar: async (c, id) => {
      await c.query("DELETE FROM rotas WHERE id = $1", [id]);
    },
  });
  auditoria.registrarDesfazedor("rota.excluir", {
    atual: (c, id) => retratoRota(c, id, true),
    restaurar: async (c, id, antes) => {
      const r = antes as RetratoRota;
      await c.query(
        "INSERT INTO rotas (id, padrao, area_id, prioridade_minima) VALUES ($1, $2, $3, $4)",
        [id, r.padrao, r.areaId, r.prioridadeMinima],
      );
    },
  });

  // Lista para usuarios logados (ex.: escolher destino de transferencia, primeiro acesso)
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
      return await auditoria.mudar(
        { ator: req.usuario, origem: origemDe(req), motivo: d.motivo },
        async (c, auditar) => {
          const { rows } = await c.query<RetratoArea>(
            "INSERT INTO areas (codigo, nome) VALUES ($1, $2) RETURNING id, codigo, nome, ativa",
            [d.codigo, d.nome],
          );
          const area = rows[0]!;
          await auditar({
            acao: "area.criar",
            recurso: "area",
            recursoId: area.id,
            antes: null,
            depois: area,
          });
          return area;
        },
      );
    } catch (e) {
      if (ehViolacaoUnica(e)) throw conflito("codigo_em_uso", "Já existe uma área com este código");
      throw e;
    }
  });

  registrarEndpoint(app, endpoints.adminAlterarArea, async (req) => {
    const id = idDaRota(req.params, "Área não encontrada");
    const d = req.body;
    return auditoria.mudar(
      { ator: req.usuario, origem: origemDe(req), motivo: d.motivo },
      async (c, auditar) => {
        const antes = await retratoArea(c, id, true);
        if (!antes) throw naoEncontrado("Área não encontrada");
        if (["triagem", "gestao"].includes(antes.codigo) && d.ativa === false)
          throw conflito("area_obrigatoria", "Triagem e Gestão não podem ser desativadas");
        const { rows } = await c.query<RetratoArea>(
          `UPDATE areas SET nome = COALESCE($2, nome), ativa = COALESCE($3, ativa)
            WHERE id = $1 RETURNING id, codigo, nome, ativa`,
          [id, d.nome ?? null, d.ativa ?? null],
        );
        await auditar({
          acao: "area.alterar",
          recurso: "area",
          recursoId: id,
          antes,
          depois: rows[0],
        });
        return rows[0]!;
      },
    );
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
      const criada = await auditoria.mudar(
        { ator: req.usuario, origem: origemDe(req), motivo: d.motivo },
        async (c, auditar) => {
          const { rows } = await c.query<{ id: string }>(
            "INSERT INTO rotas (padrao, area_id, prioridade_minima) VALUES ($1, $2, $3) RETURNING id",
            [d.padrao, d.areaId, d.prioridadeMinima],
          );
          const id = rows[0]!.id;
          await auditar({
            acao: "rota.criar",
            recurso: "rota",
            recursoId: id,
            antes: null,
            depois: await retratoRota(c, id),
          });
          return { id };
        },
      );
      // a rota nova pode resolver pedidos que estavam indo para a Triagem
      await avisos.reavaliarSemRota();
      return criada;
    } catch (e) {
      if (ehViolacaoUnica(e))
        throw conflito("rota_existente", "Esta rota já existe para essa área");
      throw e;
    }
  });

  registrarEndpoint(app, endpoints.adminExcluirRota, async (req) => {
    const id = idDaRota(req.params, "Rota não encontrada");
    await auditoria.mudar({ ator: req.usuario, origem: origemDe(req) }, async (c, auditar) => {
      const antes = await retratoRota(c, id, true);
      if (!antes) throw naoEncontrado("Rota não encontrada");
      await c.query("DELETE FROM rotas WHERE id = $1", [id]);
      await auditar({ acao: "rota.excluir", recurso: "rota", recursoId: id, antes, depois: null });
    });
  });
}
