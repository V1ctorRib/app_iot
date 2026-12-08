// Os scripts do pnpm rodam tambem no Windows (cmd e PowerShell), onde "VAR=1 comando" nao funciona.
// Variavel de ambiente vai no CI, no devcontainer, no .env ou num arquivo de config, nunca no script.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const raiz = resolve(import.meta.dirname, "../../../..");
const pacotes = [
  "package.json",
  "apps/api/package.json",
  "apps/console/package.json",
  "apps/agente/package.json",
  "e2e/package.json",
  "packages/contrato/package.json",
  "packages/cliente-api/package.json",
  "design-system/package.json",
];

describe("scripts portateis", () => {
  it.each(pacotes)("%s nao usa VAR=valor antes do comando", (arquivo) => {
    const { scripts = {} } = JSON.parse(readFileSync(resolve(raiz, arquivo), "utf8")) as {
      scripts?: Record<string, string>;
    };
    const comPrefixo = Object.entries(scripts)
      .filter(([, cmd]) => /(^|&&|\|\||;)\s*[A-Z][A-Z0-9_]*=\S*\s/.test(cmd))
      .map(([nome]) => nome);
    expect(comPrefixo).toEqual([]);
  });
});
