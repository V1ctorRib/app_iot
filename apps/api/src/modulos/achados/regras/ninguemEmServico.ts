// Ninguem em servico: chamados que chegaram numa area sem nenhuma pessoa dela em servico (pelos
// periodos dos turnos), nos ultimos 7 dias. So vale para areas que usam o turno (tiveram algum
// nas ultimas 4 semanas): sem isso, todo chamado contaria.
import type { Redacao, Regra } from "../motor.js";
import { faixaHoras, plural } from "../portugues.js";

export interface DadosNinguemEmServico {
  area: string;
  chamados: number;
  /** A faixa de 2 h com mais da metade deles, se houver. */
  faixa: { de: number; ate: number } | null;
}

export function redigirNinguemEmServico(d: DadosNinguemEmServico): Redacao {
  const verbo = d.chamados === 1 ? "chegou" : "chegaram";
  const faixa = d.faixa ? ` A maioria ${faixaHoras(d.faixa.de, d.faixa.ate)}.` : "";
  return {
    texto: `${d.area}: ${plural(d.chamados, "chamado")} ${verbo} sem ninguém em serviço nos últimos 7 dias.${faixa}`,
    sugestao: "Defina quem fica em serviço nesse horário ou ajuste o expediente da área.",
  };
}

export const regraNinguemEmServico: Regra = {
  tipo: "ninguem_em_servico",
  frequencia: "hora",
  async consultar(ctx) {
    const { minOcorrencias } = ctx.limites.ninguemEmServico;
    const { rows } = await ctx.db.query<{
      area_id: string;
      codigo: string;
      nome: string;
      ids: string[];
      horas: number[];
    }>(
      `SELECT a.id AS area_id, a.codigo, a.nome, array_agg(c.id ORDER BY c.recebido_em) AS ids,
              array_agg(extract(hour FROM c.recebido_em AT TIME ZONE $2)::int ORDER BY c.recebido_em) AS horas
         FROM chamados c
         JOIN chamado_areas ca ON ca.chamado_id = c.id
         JOIN areas a ON a.id = ca.area_id AND a.codigo <> 'triagem'
        WHERE c.recebido_em >= $1::timestamptz - interval '7 days' AND c.recebido_em < $1
          AND EXISTS (SELECT 1 FROM turnos t JOIN turno_areas ta ON ta.turno_id = t.id AND ta.area_id = a.id
                       WHERE t.inicio >= $1::timestamptz - interval '28 days')
          AND NOT EXISTS (SELECT 1 FROM turnos t JOIN turno_areas ta ON ta.turno_id = t.id AND ta.area_id = a.id
                           WHERE t.periodo @> c.recebido_em)
        GROUP BY a.id`,
      [ctx.agora, ctx.fuso],
    );
    return rows
      .filter((r) => r.ids.length >= minOcorrencias)
      .map((r) => {
        const porFaixa = new Map<number, number>();
        for (const h of r.horas)
          porFaixa.set(Math.floor(h / 2), (porFaixa.get(Math.floor(h / 2)) ?? 0) + 1);
        const [faixa, n] = [...porFaixa].sort((x, y) => y[1] - x[1])[0]!;
        const dados: DadosNinguemEmServico = {
          area: r.nome,
          chamados: r.ids.length,
          faixa: n * 2 > r.ids.length ? { de: faixa * 2, ate: faixa * 2 + 2 } : null,
        };
        return {
          chave: `ninguem_em_servico:${r.codigo}`,
          areaIds: [r.area_id],
          dados: dados as unknown as Record<string, unknown>,
          chamadoIds: r.ids,
          relevancia: r.ids.length,
        };
      });
  },
  redigir: (c) => redigirNinguemEmServico(c.dados as unknown as DadosNinguemEmServico),
};
