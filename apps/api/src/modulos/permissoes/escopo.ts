// Escopo por area (regra 1 do projeto): feito so no servidor, em todos os caminhos.
import type { Escopo, Permissao } from "@botoeira/contrato";
import type { Executor } from "../../compartilhado/db.js";
import { naoEncontrado } from "../../compartilhado/erros.js";
import type { UsuarioAtual } from "../../compartilhado/tipos.js";

export const tem = (u: Pick<UsuarioAtual, "permissoes">, p: Permissao) => u.permissoes.has(p);

export function escopoDe(permissoes: ReadonlySet<Permissao>, areaIds: string[]): Escopo {
  if (permissoes.has("chamados.ver_todas_areas")) return { todas: true };
  // O painel de parede sem areas mostra a operacao toda (a TV da central). Ele so tem painel.ver,
  // entao "todas" nao abre nada alem do proprio painel, que nunca leva nomes.
  const soPainel = permissoes.has("painel.ver") && !permissoes.has("chamados.ver");
  if (soPainel && areaIds.length === 0) return { todas: true };
  return { todas: false, areaIds };
}

/** As areas do escopo; null quer dizer todas (para o SQL: `$n::uuid[] IS NULL OR ...`). */
export function areasDoEscopo(u: Pick<UsuarioAtual, "escopo">): string[] | null {
  return u.escopo.todas ? null : u.escopo.areaIds;
}

/** Alguma das areas esta no escopo? (um chamado com varias areas basta ter uma). */
export function alcanca(u: Pick<UsuarioAtual, "escopo">, areaIds: readonly string[]): boolean {
  return (
    u.escopo.todas || areaIds.some((a) => (u.escopo as { areaIds: string[] }).areaIds.includes(a))
  );
}

export interface Negacao {
  acao: string;
  recurso: string;
  recursoId?: string | null;
}

/**
 * Registra a tentativa em auditoria_acessos e devolve o 404 (o recurso "nao existe" para quem esta
 * fora da area). Use o pool, nunca o cliente da transacao: o registro nao pode sumir no ROLLBACK.
 */
export async function negarAcesso(
  db: Executor,
  u: Pick<UsuarioAtual, "id"> & Partial<Pick<UsuarioAtual, "origem">>,
  n: Negacao,
  mensagem = "Não encontrado",
): Promise<never> {
  await db.query(
    "INSERT INTO auditoria_acessos (usuario_id, acao, recurso, recurso_id, ip) VALUES ($1, $2, $3, $4, $5)",
    [u.id, n.acao, n.recurso, n.recursoId ?? null, u.origem?.ip ?? null],
  );
  throw naoEncontrado(mensagem);
}

/**
 * Filtro de areas pedido pelo cliente (`?areaIds=`). Sem filtro: o escopo inteiro (null = todas).
 * Uma area fora do escopo responde 404 com auditoria, como um recurso de outra area.
 */
export async function resolverFiltroDeAreas(
  db: Executor,
  u: Pick<UsuarioAtual, "id" | "escopo"> & Partial<Pick<UsuarioAtual, "origem">>,
  pedidas: string[] | undefined,
  acao: string,
  recurso: string,
): Promise<string[] | null> {
  if (!pedidas?.length) return areasDoEscopo(u);
  const fora = pedidas.filter((a) => !alcanca(u, [a]));
  if (fora.length) await negarAcesso(db, u, { acao, recurso, recursoId: fora[0] });
  return pedidas;
}
