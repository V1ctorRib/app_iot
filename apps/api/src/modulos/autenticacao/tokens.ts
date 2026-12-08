// Tokens de uso unico: convite (a pessoa define a senha), redefinicao de senha e o codigo do
// painel. Guardados so como hash; gerar outro do mesmo tipo invalida o anterior.
import { randomBytes, randomInt } from "node:crypto";
import type { Executor } from "../../compartilhado/db.js";
import { hashToken } from "./servico.js";

export type TipoToken = "convite" | "redefinicao" | "painel";

export const VALIDADE_MINUTOS: Record<TipoToken, number> = {
  convite: 7 * 24 * 60,
  redefinicao: 24 * 60,
  painel: 15,
};

// Sem 0/O, 1/I/L: o codigo do painel e digitado na TV pelo controle remoto ou teclado
const ALFABETO_CODIGO = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function novoCodigo(): string {
  let c = "";
  for (let i = 0; i < 8; i++) c += ALFABETO_CODIGO[randomInt(ALFABETO_CODIGO.length)];
  return c;
}

export async function gerarToken(
  c: Executor,
  usuarioId: string,
  tipo: TipoToken,
  criadoPor: string | null,
): Promise<{ token: string; expiraEm: Date }> {
  const token = tipo === "painel" ? novoCodigo() : randomBytes(32).toString("base64url");
  // o anterior do mesmo tipo deixa de valer (marcado como usado)
  await c.query(
    "UPDATE tokens_uso_unico SET usado_em = now() WHERE usuario_id = $1 AND tipo = $2 AND usado_em IS NULL",
    [usuarioId, tipo],
  );
  const { rows } = await c.query<{ expira_em: Date }>(
    `INSERT INTO tokens_uso_unico (usuario_id, tipo, token_hash, expira_em, criado_por)
     VALUES ($1, $2, $3, now() + make_interval(mins => $4), $5) RETURNING expira_em`,
    [usuarioId, tipo, hashToken(token), VALIDADE_MINUTOS[tipo], criadoPor],
  );
  return { token, expiraEm: rows[0]!.expira_em };
}

/** Usa o token (uma vez so). Devolve o dono, ou null se nao existe, venceu ou ja foi usado. */
export async function consumirToken(
  c: Executor,
  token: string,
  tipo: TipoToken,
): Promise<string | null> {
  const { rows } = await c.query<{ usuario_id: string }>(
    `UPDATE tokens_uso_unico SET usado_em = now()
      WHERE token_hash = $1 AND tipo = $2 AND usado_em IS NULL AND expira_em > now()
     RETURNING usuario_id`,
    [hashToken(token), tipo],
  );
  return rows[0]?.usuario_id ?? null;
}

export const caminhoDoLink = (tipo: "convite" | "redefinicao", token: string) =>
  tipo === "convite"
    ? `/console/convite?token=${token}`
    : `/console/redefinir-senha?token=${token}`;
