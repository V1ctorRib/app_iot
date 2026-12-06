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

/** O padrao que decidiu (o mesmo criterio de resolverAreas), para o simulador explicar. */
function padraoVencedor(pedido: string, prioridade: "normal" | "alta", rotas: Rota[]) {
  const areas = resolverAreas(pedido, prioridade, rotas);
  if (!areas.length) return null;
  const casa = rotas.filter(
    (r) =>
      areas.includes(r.areaId) &&
      (r.prioridadeMinima !== "alta" || prioridade === "alta") &&
      (r.padrao.endsWith("*") ? pedido.startsWith(r.padrao.slice(0, -1)) : r.padrao === pedido),
  );
  return casa.find((r) => !r.padrao.endsWith("*"))?.padrao ?? casa[0]?.padrao ?? null;
}

export interface RotaResolvida {
  areaIds: string[];
  /** sala: uma excecao da sala venceu; geral: a tabela geral; triagem: nada casou. */
  origem: "sala" | "geral" | "triagem";
  regra: string | null;
}

/**
 * Areas de um pedido numa sala: as rotas da sala, quando alguma casa, vencem a tabela geral.
 * Usada pela producao (receberChamado) e pelo simulador, para os dois nunca divergirem.
 */
export function resolverRota(
  pedido: string,
  prioridade: "normal" | "alta",
  gerais: Rota[],
  daSala: Rota[],
): RotaResolvida {
  const naSala = resolverAreas(pedido, prioridade, daSala);
  if (naSala.length)
    return { areaIds: naSala, origem: "sala", regra: padraoVencedor(pedido, prioridade, daSala) };
  const geral = resolverAreas(pedido, prioridade, gerais);
  if (geral.length)
    return { areaIds: geral, origem: "geral", regra: padraoVencedor(pedido, prioridade, gerais) };
  return { areaIds: [], origem: "triagem", regra: null };
}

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

export async function carregarRotasDaSala(db: Executor, salaId: string): Promise<Rota[]> {
  const { rows } = await db.query<{
    padrao: string;
    area_id: string;
    prioridade_minima: Rota["prioridadeMinima"];
  }>(
    `SELECT r.padrao, r.area_id, r.prioridade_minima
       FROM rotas_sala r JOIN areas a ON a.id = r.area_id AND a.ativa WHERE r.sala_id = $1`,
    [salaId],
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
