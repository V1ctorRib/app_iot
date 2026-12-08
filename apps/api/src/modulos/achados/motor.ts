// Motor de achados (ADR-0008). Cada regra encontra casos em SQL e redige a frase; o motor grava
// pela chave (o mesmo caso atualiza o mesmo achado) e fecha os achados abertos da regra que nao
// apareceram de novo. Uma regra com erro nao impede as outras.
import type { Configuracoes, TipoAchado } from "@botoeira/contrato";
import type { Db } from "../../compartilhado/db.js";

export interface Caso {
  chave: string;
  areaIds: string[];
  salaId?: string | null;
  dados: Record<string, unknown>;
  chamadoIds: string[];
  /** Ordena a lista: maior primeiro. */
  relevancia: number;
}

export interface Redacao {
  texto: string;
  sugestao: string | null;
}

export interface ContextoRegra {
  db: Db;
  agora: Date;
  fuso: string;
  limites: Configuracoes["achados"];
  /** Meta de resposta da area, em segundos (Configuracoes). */
  metaDaArea(areaId: string): Promise<number>;
}

export interface Regra {
  tipo: TipoAchado;
  /** "hora": roda de hora em hora; "completo": so na rodada da noite (consultas mais pesadas). */
  frequencia: "hora" | "completo";
  consultar(ctx: ContextoRegra): Promise<Caso[]>;
  redigir(caso: Caso): Redacao;
}

export interface ResultadoRegra {
  abertos: number;
  atualizados: number;
  fechados: number;
}

export async function rodarRegras(
  db: Db,
  regras: readonly Regra[],
  ctx: ContextoRegra,
): Promise<Record<string, ResultadoRegra>> {
  const resultado: Record<string, ResultadoRegra> = {};
  const erros: string[] = [];
  for (const regra of regras) {
    try {
      resultado[regra.tipo] = await gravar(db, regra, await regra.consultar(ctx), ctx.agora);
    } catch (e) {
      erros.push(`${regra.tipo}: ${(e as Error).message}`);
    }
  }
  if (erros.length) throw new Error(`regras com erro (${erros.join("; ")})`);
  return resultado;
}

async function gravar(db: Db, regra: Regra, casos: Caso[], agora: Date): Promise<ResultadoRegra> {
  let abertos = 0;
  let atualizados = 0;
  for (const caso of casos) {
    const { texto, sugestao } = regra.redigir(caso);
    const { rows } = await db.query<{ novo: boolean }>(
      `INSERT INTO achados (tipo, chave, area_ids, sala_id, dados, texto, sugestao, chamado_ids, relevancia,
                            criado_em, atualizado_em, confirmado_em)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10, $10)
       ON CONFLICT (chave) WHERE fechado_em IS NULL DO UPDATE SET
         area_ids = EXCLUDED.area_ids, sala_id = EXCLUDED.sala_id, texto = EXCLUDED.texto,
         sugestao = EXCLUDED.sugestao, chamado_ids = EXCLUDED.chamado_ids, relevancia = EXCLUDED.relevancia,
         confirmado_em = EXCLUDED.confirmado_em,
         atualizado_em = CASE WHEN achados.dados IS DISTINCT FROM EXCLUDED.dados
                                OR achados.texto IS DISTINCT FROM EXCLUDED.texto
                              THEN EXCLUDED.atualizado_em ELSE achados.atualizado_em END,
         dados = EXCLUDED.dados
       RETURNING (xmax = 0) AS novo`,
      [
        regra.tipo,
        caso.chave,
        caso.areaIds,
        caso.salaId ?? null,
        caso.dados,
        texto,
        sugestao,
        caso.chamadoIds,
        caso.relevancia,
        agora,
      ],
    );
    if (rows[0]?.novo) abertos++;
    else atualizados++;
  }
  const fechados = await db.query(
    `UPDATE achados SET fechado_em = $3
      WHERE tipo = $1 AND fechado_em IS NULL AND NOT (chave = ANY($2::text[]))`,
    [regra.tipo, casos.map((c) => c.chave), agora],
  );
  return { abertos, atualizados, fechados: fechados.rowCount ?? 0 };
}
