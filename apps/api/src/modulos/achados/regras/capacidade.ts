// Capacidade: numa faixa de 2 h de um dia da semana, a espera mediana de uma area passa de
// fatorMeta x a meta, com mais de chamadosPorPessoa chamados por pessoa em servico. Faixas vizinhas
// se juntam, e os dias com a mesma faixa viram uma frase so ("tercas e quintas, das 14h as 16h").
// A sugestao compara os chamados do mesmo horario com mais gente em servico (3 de cada lado, no minimo).
import type { Configuracoes } from "@botoeira/contrato";
import type { Caso, ContextoRegra, Redacao, Regra } from "../motor.js";
import { duracao, faixaHoras, fator, listaDias, mediana, plural } from "../portugues.js";

export interface LinhaCapacidade {
  id: string;
  areaId: string;
  codigo: string;
  area: string;
  /** Dia da semana ISO (1 = segunda) e hora local. */
  dia: number;
  hora: number;
  /** Data local (dias distintos = ocorrencias da faixa). */
  data: string;
  esperaSeg: number | null;
  /** Pessoas da area em servico quando o chamado chegou. */
  pessoas: number;
}

export interface DadosCapacidade {
  areaId: string;
  area: string;
  dias: number[];
  de: number;
  ate: number;
  chamados: number;
  esperaSeg: number;
  metaSeg: number;
  pessoas: number;
  comMaisGente: { pessoas: number; esperaSeg: number } | null;
}

type Limites = Configuracoes["achados"]["capacidade"];

/** Pura: das linhas (um chamado por area) aos casos. */
export function casosDeCapacidade(
  linhas: readonly LinhaCapacidade[],
  metas: ReadonlyMap<string, number>,
  limites: Limites,
): Caso[] {
  // 1. faixas de 2 h por area e dia da semana que passam dos limites
  const grupos = new Map<string, LinhaCapacidade[]>();
  for (const l of linhas) {
    const k = `${l.areaId}|${l.dia}|${Math.floor(l.hora / 2)}`;
    grupos.set(k, [...(grupos.get(k) ?? []), l]);
  }
  const quentes = new Map<string, number[]>(); // areaId|dia -> faixas
  for (const [k, ls] of grupos) {
    const [areaId, dia, faixa] = k.split("|");
    const meta = metas.get(areaId!) ?? 600;
    const espera = mediana(ls.flatMap((l) => (l.esperaSeg === null ? [] : [l.esperaSeg])));
    const pessoas = mediana(ls.map((l) => l.pessoas)) ?? 0;
    const ocorrencias = new Set(ls.map((l) => l.data)).size;
    const porPessoa = ls.length / ocorrencias / Math.max(pessoas, 1);
    if (
      ls.length >= limites.minChamados &&
      espera !== null &&
      espera > limites.fatorMeta * meta &&
      porPessoa > limites.chamadosPorPessoa
    ) {
      const chave = `${areaId}|${dia}`;
      quentes.set(chave, [...(quentes.get(chave) ?? []), Number(faixa)]);
    }
  }

  // 2. junta faixas vizinhas do mesmo dia; depois, os dias com a mesma faixa
  const blocos = new Map<string, { areaId: string; dias: number[]; de: number; ate: number }>();
  for (const [chave, faixas] of quentes) {
    const [areaId, dia] = chave.split("|");
    const ordenadas = [...faixas].sort((a, b) => a - b);
    let inicio = ordenadas[0]!;
    for (let i = 0; i < ordenadas.length; i++) {
      const atual = ordenadas[i]!;
      if (ordenadas[i + 1] === atual + 1) continue;
      const k = `${areaId}|${inicio}|${atual}`;
      const b = blocos.get(k) ?? {
        areaId: areaId!,
        dias: [],
        de: inicio * 2,
        ate: (atual + 1) * 2,
      };
      b.dias.push(Number(dia));
      blocos.set(k, b);
      inicio = ordenadas[i + 1]!;
    }
  }

  // 3. um caso por bloco, com os numeros de todos os chamados dele
  const casos: Caso[] = [];
  for (const b of blocos.values()) {
    const ls = linhas.filter(
      (l) => l.areaId === b.areaId && b.dias.includes(l.dia) && l.hora >= b.de && l.hora < b.ate,
    );
    const esperas = (xs: LinhaCapacidade[]) =>
      xs.flatMap((l) => (l.esperaSeg === null ? [] : [l.esperaSeg]));
    const espera = mediana(esperas(ls))!;
    const pessoas = Math.round(mediana(ls.map((l) => l.pessoas)) ?? 0);
    const meta = metas.get(b.areaId) ?? 600;
    const com = ls.filter((l) => l.pessoas > pessoas);
    const sem = ls.filter((l) => l.pessoas <= pessoas);
    const esperaCom = mediana(esperas(com));
    const comMaisGente =
      esperas(com).length >= 3 &&
      esperas(sem).length >= 3 &&
      esperaCom !== null &&
      esperaCom < espera
        ? {
            pessoas: Math.round(mediana(com.map((l) => l.pessoas))!),
            esperaSeg: Math.round(esperaCom),
          }
        : null;
    const dias = [...b.dias].sort((x, y) => x - y);
    const dados: DadosCapacidade = {
      areaId: b.areaId,
      area: ls[0]!.area,
      dias,
      de: b.de,
      ate: b.ate,
      chamados: ls.length,
      esperaSeg: Math.round(espera),
      metaSeg: meta,
      pessoas,
      comMaisGente,
    };
    casos.push({
      chave: `capacidade:${ls[0]!.codigo}:${dias.join("-")}:${b.de}-${b.ate}`,
      areaIds: [b.areaId],
      dados: dados as unknown as Record<string, unknown>,
      chamadoIds: ls.map((l) => l.id),
      relevancia: Math.round((espera / meta) * ls.length * 10) / 10,
    });
  }
  return casos;
}

export function redigirCapacidade(d: DadosCapacidade): Redacao {
  const equipe =
    d.pessoas === 0 ? "sem ninguém em serviço" : `com ${plural(d.pessoas, "pessoa")} em serviço`;
  return {
    texto:
      `${d.area}, ${listaDias(d.dias)} ${faixaHoras(d.de, d.ate)}: espera mediana de ` +
      `${duracao(d.esperaSeg)}, ${fator(d.esperaSeg / d.metaSeg)} a meta, ${equipe}.`,
    sugestao: d.comMaisGente
      ? `Nos dias com ${plural(d.comMaisGente.pessoas, "pessoa")} em serviço nesse horário, a espera ` +
        `mediana foi de ${duracao(d.comMaisGente.esperaSeg)}.`
      : null,
  };
}

export const regraCapacidade: Regra = {
  tipo: "capacidade",
  frequencia: "completo",
  async consultar(ctx: ContextoRegra) {
    const limites = ctx.limites.capacidade;
    const { rows } = await ctx.db.query<{
      id: string;
      area_id: string;
      codigo: string;
      nome: string;
      dia: number;
      hora: number;
      data: string;
      espera: number | null;
      pessoas: number;
    }>(
      `SELECT c.id, ca.area_id, a.codigo, a.nome,
              extract(isodow FROM c.recebido_em AT TIME ZONE $3)::int AS dia,
              extract(hour FROM c.recebido_em AT TIME ZONE $3)::int AS hora,
              (c.recebido_em AT TIME ZONE $3)::date::text AS data,
              extract(epoch FROM c.assumido_em - c.recebido_em)::float AS espera,
              (SELECT count(DISTINCT t.usuario_id) FROM turnos t
                 JOIN turno_areas ta ON ta.turno_id = t.id AND ta.area_id = ca.area_id
                WHERE t.periodo @> c.recebido_em)::int AS pessoas
         FROM chamados c
         JOIN chamado_areas ca ON ca.chamado_id = c.id
         JOIN areas a ON a.id = ca.area_id AND a.codigo <> 'triagem'
        WHERE c.recebido_em >= $1::timestamptz - make_interval(weeks => $2) AND c.recebido_em < $1`,
      [ctx.agora, limites.semanas, ctx.fuso],
    );
    const metas = new Map<string, number>();
    for (const r of rows)
      if (!metas.has(r.area_id)) metas.set(r.area_id, await ctx.metaDaArea(r.area_id));
    return casosDeCapacidade(
      rows.map((r) => ({
        id: r.id,
        areaId: r.area_id,
        codigo: r.codigo,
        area: r.nome,
        dia: r.dia,
        hora: r.hora,
        data: r.data,
        esperaSeg: r.espera,
        pessoas: r.pessoas,
      })),
      metas,
      limites,
    );
  },
  redigir: (caso) => redigirCapacidade(caso.dados as unknown as DadosCapacidade),
};
