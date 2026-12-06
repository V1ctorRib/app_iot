// Botoeira instavel: na semana, uma botoeira reiniciou (reconectou) ou ficou offline muito acima
// das outras: pelo menos o limite e mais que o dobro da mediana das demais salas.
import type { Caso, Redacao, Regra } from "../motor.js";
import { duracao, mediana, vezes } from "../portugues.js";

export interface DadosBotoeiraInstavel {
  sala: string;
  reinicios: number | null;
  offlineSeg: number | null;
}

export function redigirBotoeiraInstavel(d: DadosBotoeiraInstavel): Redacao {
  const partes = [
    d.reinicios !== null ? `reiniciou ${vezes(d.reinicios)}` : null,
    d.offlineSeg !== null ? `ficou ${duracao(d.offlineSeg)} offline` : null,
  ].filter(Boolean);
  return {
    texto: `A botoeira da ${d.sala} ${partes.join(" e ")} na semana.`,
    sugestao: `Verifique o Wi-Fi e a tomada da ${d.sala}.`,
  };
}

export const regraBotoeiraInstavel: Regra = {
  tipo: "botoeira_instavel",
  frequencia: "hora",
  async consultar(ctx) {
    const { minReinicios, minOfflineMin } = ctx.limites.botoeiraInstavel;
    const { rows } = await ctx.db.query<{
      id: string;
      codigo: string;
      nome: string;
      reinicios: number;
      offline: number;
    }>(
      `WITH ev AS (
         SELECT sala_id, tipo, retido, criado_em,
                lead(criado_em) OVER (PARTITION BY sala_id ORDER BY criado_em, id) AS prox
           FROM botoeira_eventos WHERE tipo IN ('online', 'offline'))
       SELECT s.id, s.codigo, s.nome,
              (SELECT count(*) FROM ev WHERE ev.sala_id = s.id AND tipo = 'online' AND NOT retido
                  AND criado_em >= $1::timestamptz - interval '7 days' AND criado_em < $1)::int AS reinicios,
              COALESCE((SELECT sum(extract(epoch FROM least(COALESCE(prox, $1), $1)
                                     - greatest(criado_em, $1::timestamptz - interval '7 days')))
                          FROM ev WHERE ev.sala_id = s.id AND tipo = 'offline' AND criado_em < $1
                           AND COALESCE(prox, $1) > $1::timestamptz - interval '7 days'), 0)::int AS offline
         FROM salas s JOIN botoeiras b ON b.sala_id = s.id WHERE s.ativa`,
      [ctx.agora],
    );
    const casos: Caso[] = [];
    for (const r of rows) {
      const outras = rows.filter((o) => o.id !== r.id);
      const medRein = mediana(outras.map((o) => o.reinicios)) ?? 0;
      const medOff = mediana(outras.map((o) => o.offline)) ?? 0;
      const reinicios = r.reinicios >= minReinicios && r.reinicios > 2 * medRein;
      const offline = r.offline >= minOfflineMin * 60 && r.offline > 2 * medOff;
      if (!reinicios && !offline) continue;
      const dados: DadosBotoeiraInstavel = {
        sala: r.nome,
        reinicios: reinicios ? r.reinicios : null,
        offlineSeg: offline ? r.offline : null,
      };
      casos.push({
        chave: `botoeira_instavel:${r.codigo}`,
        areaIds: [],
        salaId: r.id,
        dados: dados as unknown as Record<string, unknown>,
        chamadoIds: [],
        relevancia: r.reinicios + r.offline / 3600,
      });
    }
    return casos;
  },
  redigir: (c) => redigirBotoeiraInstavel(c.dados as unknown as DadosBotoeiraInstavel),
};
