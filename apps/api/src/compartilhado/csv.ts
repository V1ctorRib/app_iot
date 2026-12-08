/**
 * CSV no formato do Excel brasileiro: separador ";", BOM no inicio e aspas quando preciso.
 * Valores que comecam com = + - @ ganham um apostrofo (injecao de formula na planilha).
 */
export function gerarCsv(cabecalho: string[], linhas: unknown[][]): string {
  const celula = (v: unknown): string => {
    if (v === null || v === undefined) return "";
    let s =
      v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v);
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + [cabecalho, ...linhas].map((l) => l.map(celula).join(";")).join("\r\n") + "\r\n";
}
