// Transferencia: um par de areas concentra percentualPar% ou mais das transferencias das ultimas
// 4 semanas (com pelo menos minTransferencias no total).
import type { Caso, Redacao, Regra } from "../motor.js";
import { proporcao } from "../portugues.js";

export interface DadosTransferencia {
  de: string;
  deCodigo: string;
  para: string;
  transferencias: number;
  total: number;
  pct: number;
}

export function redigirTransferencia(d: DadosTransferencia): Redacao {
  return {
    texto:
      `${proporcao(d.pct)} transferências saem da ${d.de} para a ${d.para} ` +
      `(${d.transferencias} de ${d.total} em 4 semanas).`,
    sugestao:
      d.deCodigo === "triagem"
        ? "Os pedidos que chegam sem rota podem ter uma rota direta: veja quais são."
        : `Talvez parte dos pedidos que hoje vão para a ${d.de} devesse ir direto para a ${d.para}.`,
  };
}

export const regraTransferencia: Regra = {
  tipo: "transferencia",
  frequencia: "hora",
  async consultar(ctx) {
    const { minTransferencias, percentualPar } = ctx.limites.transferencia;
    const { rows } = await ctx.db.query<{
      de_id: string;
      de_codigo: string;
      de_nome: string;
      para_id: string;
      para_codigo: string;
      para_nome: string;
      n: number;
      ids: string[];
    }>(
      `SELECT ad.id AS de_id, ad.codigo AS de_codigo, ad.nome AS de_nome,
              ap.id AS para_id, ap.codigo AS para_codigo, ap.nome AS para_nome,
              count(*)::int AS n, array_agg(DISTINCT e.chamado_id) AS ids
         FROM chamado_eventos e
         CROSS JOIN LATERAL jsonb_array_elements_text(e.detalhe->'de') AS d(codigo)
         JOIN areas ad ON ad.codigo = d.codigo
         JOIN areas ap ON ap.id = e.area_id
        WHERE e.tipo = 'transferido' AND e.criado_em >= $1::timestamptz - interval '28 days'
          AND e.criado_em < $1
        GROUP BY ad.id, ap.id`,
      [ctx.agora],
    );
    const total = rows.reduce((s, r) => s + r.n, 0);
    if (total < minTransferencias) return [];
    const casos: Caso[] = [];
    for (const r of rows) {
      const pct = (100 * r.n) / total;
      if (pct < percentualPar) continue;
      const dados: DadosTransferencia = {
        de: r.de_nome,
        deCodigo: r.de_codigo,
        para: r.para_nome,
        transferencias: r.n,
        total,
        pct: Math.round(pct * 10) / 10,
      };
      casos.push({
        chave: `transferencia:${r.de_codigo}:${r.para_codigo}`,
        areaIds: [r.de_id, r.para_id],
        dados: dados as unknown as Record<string, unknown>,
        chamadoIds: r.ids,
        relevancia: r.n,
      });
    }
    return casos;
  },
  redigir: (c) => redigirTransferencia(c.dados as unknown as DadosTransferencia),
};
