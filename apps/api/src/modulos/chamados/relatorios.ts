import { endpoints, type LinhaRelatorioTempos } from "@botoeira/contrato";
import type { FastifyInstance } from "fastify";
import type { Db } from "../../compartilhado/db.js";
import { registrarEndpoint } from "../../compartilhado/endpoint.js";
import { areasDoEscopo } from "../permissoes/escopo.js";

/** RF15: tempos medios por area, com exportacao CSV. So as areas do escopo de quem pede (T22). */
export function rotasRelatorios(app: FastifyInstance, db: Db) {
  registrarEndpoint(app, endpoints.relatorioTempos, async (req, rep) => {
    const q = req.query;

    const { rows } = await db.query<LinhaRelatorioTempos>(
      `SELECT a.nome AS area,
              count(*)::int AS total,
              count(*) FILTER (WHERE c.status = 'atendido')::int AS atendidos,
              count(*) FILTER (WHERE c.status = 'cancelado')::int AS cancelados,
              count(*) FILTER (WHERE c.status IN ('aguardando', 'a_caminho'))::int AS abertos,
              round(avg(extract(epoch FROM c.assumido_em - c.recebido_em)))::int AS media_resposta_seg,
              round(avg(extract(epoch FROM c.concluido_em - c.recebido_em)))::int AS media_atendimento_seg
         FROM chamados c
         JOIN chamado_areas ca ON ca.chamado_id = c.id
         JOIN areas a ON a.id = ca.area_id
        WHERE ($1::timestamptz IS NULL OR c.recebido_em >= $1)
          AND ($2::timestamptz IS NULL OR c.recebido_em <= $2)
          AND ($3::uuid[] IS NULL OR ca.area_id = ANY($3::uuid[]))
        GROUP BY a.nome ORDER BY a.nome`,
      [q.de ?? null, q.ate ?? null, areasDoEscopo(req.usuario)],
    );

    if (q.formato === "csv") {
      const cab =
        "area;total;atendidos;cancelados;abertos;media_resposta_seg;media_atendimento_seg";
      const linhas = rows.map((r) =>
        [
          r.area,
          r.total,
          r.atendidos,
          r.cancelados,
          r.abertos,
          r.media_resposta_seg ?? "",
          r.media_atendimento_seg ?? "",
        ].join(";"),
      );
      return rep
        .header("content-type", "text/csv; charset=utf-8")
        .header("content-disposition", 'attachment; filename="relatorio-tempos.csv"')
        .send("﻿" + [cab, ...linhas].join("\n"));
    }
    return rows;
  });
}
