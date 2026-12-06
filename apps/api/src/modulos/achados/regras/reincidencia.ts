// Reincidencia: uma sala pede a mesma coisa muito mais que as outras (fatorSegunda x a segunda
// colocada), com pelo menos minPedidos em `dias` dias. Conta tambem os repetidos em menos de 24 h.
import type { Caso, Redacao, Regra } from "../motor.js";
import { fator, plural } from "../portugues.js";

export interface DadosReincidencia {
  sala: string;
  pedido: string;
  descricao: string;
  chamados: number;
  dias: number;
  segunda: { sala: string; chamados: number } | null;
  repetidos: number;
}

const minuscula = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

export function redigirReincidencia(d: DadosReincidencia): Redacao {
  let comparacao = "e nenhuma outra sala pediu o mesmo";
  if (d.segunda) {
    const r = d.chamados / d.segunda.chamados;
    const quanto = r >= 2 && r < 2.5 ? "o dobro" : r >= 3 && r < 3.5 ? "o triplo" : fator(r);
    comparacao = `${quanto} da segunda colocada (${d.segunda.sala}, com ${d.segunda.chamados})`;
  }
  const repetidos =
    d.repetidos === 0
      ? ""
      : d.repetidos === 1
        ? " Um deles veio menos de 24 h depois do anterior."
        : ` ${d.repetidos} deles vieram menos de 24 h depois do anterior.`;
  return {
    texto: `${d.sala}: ${plural(d.chamados, "pedido")} de ${minuscula(d.descricao)} em ${d.dias} dias, ${comparacao}.${repetidos}`,
    sugestao: null,
  };
}

export const regraReincidencia: Regra = {
  tipo: "reincidencia",
  frequencia: "hora",
  async consultar(ctx) {
    const { minPedidos, dias, fatorSegunda } = ctx.limites.reincidencia;
    const { rows } = await ctx.db.query<{
      sala_id: string;
      codigo: string;
      nome: string;
      pedido: string;
      descricao: string;
      n: number;
      repetidos: number;
      ids: string[];
      areas: string[];
    }>(
      `WITH base AS (
         SELECT c.id, c.sala_id, c.pedido, c.descricao, c.recebido_em,
                EXISTS (SELECT 1 FROM chamados x WHERE x.sala_id = c.sala_id AND x.pedido = c.pedido
                           AND x.id <> c.id AND x.recebido_em < c.recebido_em
                           AND x.recebido_em >= c.recebido_em - interval '24 hours') AS repetido
           FROM chamados c
          WHERE c.recebido_em >= $1::timestamptz - make_interval(days => $2) AND c.recebido_em < $1),
       g AS (
         SELECT sala_id, pedido, count(*)::int AS n, count(*) FILTER (WHERE repetido)::int AS repetidos,
                array_agg(id ORDER BY recebido_em) AS ids,
                (array_agg(descricao ORDER BY recebido_em DESC))[1] AS descricao
           FROM base GROUP BY sala_id, pedido)
       SELECT g.*, s.codigo, s.nome,
              (SELECT COALESCE(array_agg(DISTINCT ca.area_id), '{}') FROM chamado_areas ca
                WHERE ca.chamado_id = ANY(g.ids)) AS areas
         FROM g JOIN salas s ON s.id = g.sala_id
        ORDER BY g.pedido, g.n DESC, s.nome`,
      [ctx.agora, dias],
    );
    const casos: Caso[] = [];
    for (const pedido of new Set(rows.map((r) => r.pedido))) {
      const [topo, segunda] = rows.filter((r) => r.pedido === pedido);
      if (!topo || topo.n < minPedidos) continue;
      if (segunda && topo.n < fatorSegunda * segunda.n) continue;
      const dados: DadosReincidencia = {
        sala: topo.nome,
        pedido,
        descricao: topo.descricao,
        chamados: topo.n,
        dias,
        segunda: segunda ? { sala: segunda.nome, chamados: segunda.n } : null,
        repetidos: topo.repetidos,
      };
      casos.push({
        chave: `reincidencia:${topo.codigo}:${pedido}`,
        areaIds: topo.areas,
        salaId: topo.sala_id,
        dados: dados as unknown as Record<string, unknown>,
        chamadoIds: topo.ids,
        relevancia: topo.n,
      });
    }
    return casos;
  },
  redigir: (c) => redigirReincidencia(c.dados as unknown as DadosReincidencia),
};
