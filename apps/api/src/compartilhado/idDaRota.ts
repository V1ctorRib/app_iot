import { naoEncontrado } from "./erros.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ehUuid = (id: unknown): id is string => typeof id === "string" && UUID.test(id);

/**
 * Le o :id da rota. Um id que nao e UUID responde 404, em vez de chegar ao Postgres e virar
 * erro 500 ("invalid input syntax for type uuid").
 */
export function idDaRota(params: unknown, mensagem = "Não encontrado"): string {
  const id = (params as { id?: unknown } | undefined)?.id;
  if (!ehUuid(id)) throw naoEncontrado(mensagem);
  return id;
}
