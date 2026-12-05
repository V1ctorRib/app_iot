import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Db } from "../../compartilhado/db.js";

interface LinhaRelatorio {
  area: string;
  total: number;
  atendidos: number;
  cancelados: number;
  abertos: number;
  media_resposta_seg: number | null; // recebido -> "A caminho"
  media_atendimento_seg: number | null; // recebido -> "Concluir"
}

/** RF15: tempos medios por area, com exportacao CSV para o gestor. */
export function rotasRelatorios(app: FastifyInstance, db: Db) {
  app.get(
    "/relatorios/tempos",
    { preHandler: app.exigirPerfil("gestor", "administrador") },
    async (req, rep) => {
      const q = z
        .object({
          de: z.coerce.date().optional(),
          ate: z.coerce.date().optional(),
          formato: z.enum(["json", "csv"]).default("json"),
        })
        .parse(req.query);

      const { rows } = await db.query<LinhaRelatorio>(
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
        GROUP BY a.nome ORDER BY a.nome`,
        [q.de ?? null, q.ate ?? null],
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
    },
  );
}
