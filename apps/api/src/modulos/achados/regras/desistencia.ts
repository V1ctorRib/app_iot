// Desistencia: numa faixa de espera, mais de `percentual`% dos chamados de uma area foram
// cancelados pela sala antes de alguem assumir (com pelo menos minChamados na faixa, em 4 semanas).
import type { Redacao, Regra } from "../motor.js";
import { proporcao } from "../portugues.js";

const ROTULOS: Record<string, string> = {
  "0-2": "até 2 min",
  "2-5": "de 2 a 5 min",
  "5-10": "de 5 a 10 min",
  "10-20": "de 10 a 20 min",
  "20+": "acima de 20 min",
};

export interface DadosDesistencia {
  area: string;
  faixa: string;
  chamados: number;
  cancelados: number;
  pct: number;
}

export function redigirDesistencia(d: DadosDesistencia): Redacao {
  const quantos = proporcao(d.pct);
  const verbo = quantos.startsWith("1 em") ? "desiste" : "desistem";
  return {
    texto:
      `${d.area}: com espera ${ROTULOS[d.faixa]}, ${quantos} salas ${verbo} ` +
      `(${d.cancelados} de ${d.chamados} chamados em 4 semanas).`,
    sugestao: null,
  };
}

export const regraDesistencia: Regra = {
  tipo: "desistencia",
  frequencia: "hora",
  async consultar(ctx) {
    const { minChamados, percentual } = ctx.limites.desistencia;
    const { rows } = await ctx.db.query<{
      area_id: string;
      codigo: string;
      nome: string;
      faixa: string;
      n: number;
      cancelados: number;
      ids: string[];
    }>(
      `WITH base AS (
         SELECT c.id, ca.area_id,
                extract(epoch FROM COALESCE(c.assumido_em, c.cancelado_em) - c.recebido_em) / 60 AS espera,
                (c.status = 'cancelado' AND c.assumido_em IS NULL) AS desistiu
           FROM chamados c JOIN chamado_areas ca ON ca.chamado_id = c.id
          WHERE c.recebido_em >= $1::timestamptz - interval '28 days' AND c.recebido_em < $1
            AND COALESCE(c.assumido_em, c.cancelado_em) IS NOT NULL)
       SELECT b.area_id, a.codigo, a.nome,
              CASE WHEN espera < 2 THEN '0-2' WHEN espera < 5 THEN '2-5' WHEN espera < 10 THEN '5-10'
                   WHEN espera < 20 THEN '10-20' ELSE '20+' END AS faixa,
              count(*)::int AS n, count(*) FILTER (WHERE desistiu)::int AS cancelados,
              COALESCE(array_agg(b.id) FILTER (WHERE desistiu), '{}') AS ids
         FROM base b JOIN areas a ON a.id = b.area_id AND a.codigo <> 'triagem'
        GROUP BY b.area_id, a.codigo, a.nome, faixa`,
      [ctx.agora],
    );
    return rows
      .filter((r) => r.n >= minChamados && (100 * r.cancelados) / r.n > percentual)
      .map((r) => {
        const dados: DadosDesistencia = {
          area: r.nome,
          faixa: r.faixa,
          chamados: r.n,
          cancelados: r.cancelados,
          pct: Math.round((1000 * r.cancelados) / r.n) / 10,
        };
        return {
          chave: `desistencia:${r.codigo}:${r.faixa}`,
          areaIds: [r.area_id],
          dados: dados as unknown as Record<string, unknown>,
          chamadoIds: r.ids,
          relevancia: r.cancelados,
        };
      });
  },
  redigir: (c) => redigirDesistencia(c.dados as unknown as DadosDesistencia),
};
