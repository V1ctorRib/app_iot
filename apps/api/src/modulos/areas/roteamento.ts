import type { Executor } from "../../compartilhado/db.js";

export interface Rota {
  padrao: string; // "limpeza" (exato) ou "ar_*" (prefixo)
  areaId: string;
  prioridadeMinima: "normal" | "alta" | null; // rota so vale a partir dessa prioridade
}

/**
 * Decide as areas de um pedido (secao 3):
 *  1. rotas de codigo exato vencem;
 *  2. senao, vale o prefixo mais longo que casar (ex.: "manut_*");
 *  3. nada casou -> [] (o chamador manda para a Triagem).
 * Um padrao pode apontar para varias areas (emergencia -> Seguranca e Gestao).
 */
export function resolverAreas(
  pedido: string,
  prioridade: "normal" | "alta",
  rotas: Rota[],
): string[] {
  const validas = rotas.filter((r) => r.prioridadeMinima !== "alta" || prioridade === "alta");

  const exatas = validas.filter((r) => !r.padrao.endsWith("*") && r.padrao === pedido);
  if (exatas.length) return unicos(exatas.map((r) => r.areaId));

  const prefixos = validas.filter(
    (r) => r.padrao.endsWith("*") && pedido.startsWith(r.padrao.slice(0, -1)),
  );
  if (!prefixos.length) return [];
  const maior = Math.max(...prefixos.map((r) => r.padrao.length));
  return unicos(prefixos.filter((r) => r.padrao.length === maior).map((r) => r.areaId));
}

const unicos = (xs: string[]) => [...new Set(xs)];

export async function carregarRotas(db: Executor): Promise<Rota[]> {
  const { rows } = await db.query<{
    padrao: string;
    area_id: string;
    prioridade_minima: Rota["prioridadeMinima"];
  }>(
    `SELECT r.padrao, r.area_id, r.prioridade_minima FROM rotas r JOIN areas a ON a.id = r.area_id AND a.ativa`,
  );
  return rows.map((r) => ({
    padrao: r.padrao,
    areaId: r.area_id,
    prioridadeMinima: r.prioridade_minima,
  }));
}

export async function idDaArea(db: Executor, codigo: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>("SELECT id FROM areas WHERE codigo = $1", [
    codigo,
  ]);
  if (!rows[0]) throw new Error(`Area obrigatoria "${codigo}" nao cadastrada`);
  return rows[0].id;
}
