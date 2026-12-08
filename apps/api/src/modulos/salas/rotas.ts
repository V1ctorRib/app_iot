import { endpoints, type SalaDto } from "@botoeira/contrato";
import type { FastifyInstance } from "fastify";
import { origemDe } from "../../compartilhado/contexto.js";
import { registrarEndpoint } from "../../compartilhado/endpoint.js";
import { ehViolacaoUnica, type Db, type Executor } from "../../compartilhado/db.js";
import { conflito, naoEncontrado } from "../../compartilhado/erros.js";
import { idDaRota } from "../../compartilhado/idDaRota.js";
import type { ServicoAuditoria } from "../auditoria/servico.js";
import type { ServicoAvisos } from "../avisos/servico.js";
import { COLUNAS_SALA, criarOuObterSala, type ServicoBotoeiras } from "./servico.js";

type RetratoSala = SalaDto;

async function retratoSala(c: Executor, id: string, travar = false): Promise<RetratoSala | null> {
  const { rows } = await c.query<RetratoSala>(
    `SELECT ${COLUNAS_SALA} FROM salas s WHERE s.id = $1 ${travar ? "FOR UPDATE" : ""}`,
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
  avisos: ServicoAvisos,
) {
  auditoria.registrarDesfazedor("sala.alterar", {
    atual: (c, id) => retratoSala(c, id, true),
    restaurar: async (c, id, antes) => {
      const s = antes as RetratoSala;
      await c.query(
        "UPDATE salas SET nome = $2, ativa = $3, andar = $4, bloco = $5, capacidade = $6 WHERE id = $1",
        [id, s.nome, s.ativa, s.andar ?? null, s.bloco ?? null, s.capacidade ?? null],
      );
    },
  });

  registrarEndpoint(app, endpoints.listarBotoeiras, async () => botoeiras.listar());

  registrarEndpoint(
    app,
    endpoints.adminListarSalas,
    async () => (await db.query(`SELECT ${COLUNAS_SALA} FROM salas s ORDER BY s.nome`)).rows,
  );

  // Cadastrar: cria a sala, ou cadastra a que surgiu pela botoeira (o mesmo codigo do firmware)
  registrarEndpoint(app, endpoints.adminCriarSala, async (req) => {
    const d = req.body;
    try {
      const sala = await auditoria.mudar(
        { ator: req.usuario, origem: origemDe(req), motivo: d.motivo },
        async (c, auditar) => {
          const existe = await c.query<{ cadastrada: boolean }>(
            "SELECT cadastrada_em IS NOT NULL AS cadastrada FROM salas WHERE codigo = $1 FOR UPDATE",
            [d.codigo],
          );
          if (existe.rows[0]?.cadastrada)
            throw conflito("codigo_em_uso", "Já existe uma sala com este código");
          const { id } = await criarOuObterSala(c, d.codigo, d.nome);
          const antes = existe.rows[0] ? await retratoSala(c, id) : null;
          await c.query(
            `UPDATE salas SET nome = $2, andar = $3, bloco = $4, capacidade = $5, cadastrada_em = now()
              WHERE id = $1`,
            [id, d.nome, d.andar ?? null, d.bloco ?? null, d.capacidade ?? null],
          );
          const depois = (await retratoSala(c, id))!;
          await auditar({ acao: "sala.criar", recurso: "sala", recursoId: id, antes, depois });
          return depois;
        },
      );
      await avisos.resolverPorCondicao([`botoeira_nova:${sala.id}`]);
      return sala;
    } catch (e) {
      if (ehViolacaoUnica(e)) throw conflito("codigo_em_uso", "Já existe uma sala com este código");
      throw e;
    }
  });

  registrarEndpoint(app, endpoints.adminAlterarSala, async (req) => {
    const id = idDaRota(req.params, "Sala não encontrada");
    const d = req.body;
    const sala = await auditoria.mudar(
      { ator: req.usuario, origem: origemDe(req), motivo: d.motivo },
      async (c, auditar) => {
        const antes = await retratoSala(c, id, true);
        if (!antes) throw naoEncontrado("Sala não encontrada");
        // nulo apaga o campo; ausente mantem
        await c.query(
          `UPDATE salas SET nome = COALESCE($2, nome), ativa = COALESCE($3, ativa),
                  andar = CASE WHEN $4 THEN $5 ELSE andar END,
                  bloco = CASE WHEN $6 THEN $7 ELSE bloco END,
                  capacidade = CASE WHEN $8 THEN $9::integer ELSE capacidade END,
                  cadastrada_em = COALESCE(cadastrada_em, now())
            WHERE id = $1`,
          [
            id,
            d.nome ?? null,
            d.ativa ?? null,
            d.andar !== undefined,
            d.andar ?? null,
            d.bloco !== undefined,
            d.bloco ?? null,
            d.capacidade !== undefined,
            d.capacidade ?? null,
          ],
        );
        const depois = (await retratoSala(c, id))!;
        await auditar({ acao: "sala.alterar", recurso: "sala", recursoId: id, antes, depois });
        return depois;
      },
    );
    await avisos.resolverPorCondicao([`botoeira_nova:${id}`]);
    return sala;
  });
}
