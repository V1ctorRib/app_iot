// Gera os tokens da Base Nuvem a partir de tokens.json (a fonte da verdade, ADR-0006):
//   tokens/tokens.css  variáveis --bn-* (claro em :root, escuro em [data-tema="escuro"])
//   tokens/theme.css   ponte do Tailwind v4 (@theme inline apontando para as --bn-*)
//   src/tokens.ts      os mesmos valores para o React Native (app do agente)
// Com --check, só confere se os arquivos estão em dia (usado no lint e no CI).
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const t = JSON.parse(readFileSync(join(raiz, "tokens.json"), "utf8"));
const conferir = process.argv.includes("--check");

const AVISO = "Gerado por scripts/gerar-tokens.mjs a partir de tokens.json. Não edite à mão.";
const ref = (v) => (typeof v === "string" && /^\{.+\}$/.test(v) ? v.slice(1, -1) : null);
const valorCor = (tok, tema) => {
  const r = ref(tok.value);
  if (r) return `var(--bn-${r})`;
  return tok.value[tema];
};
const resolverCor = (nome, tema) => {
  const tok = t.color.tokens.find((x) => x.name === nome);
  const r = ref(tok.value);
  return r ? resolverCor(r, tema) : tok.value[tema];
};
const estilos = t.type.groups.flatMap((g) =>
  g.styles.map((s) => ({ ...s, familia: g.family === "mono" ? "mono" : (s.family ?? g.family) })),
);

// ---- tokens.css ----
const cores = (tema) => t.color.tokens.map((c) => `  --bn-${c.name}: ${valorCor(c, tema)};`);
const sombras = (tema) => t.shadow.tokens.map((s) => `  --bn-${s.name}: ${s.value[tema]};`);
const css = [
  `/* ${AVISO} */`,
  ...t.type.fonts.map(
    (f) =>
      `@font-face {\n  font-family: "${f.family}";\n  src: url("${f.file}") format("woff2");\n  font-weight: ${f.weight};\n  font-style: ${f.style};\n  font-display: swap;\n}`,
  ),
  ":root {",
  "  color-scheme: light;",
  ...cores("light"),
  ...sombras("light"),
  ...t.spacing.tokens.map((s) => `  --bn-${s.name}: ${s.value};`),
  ...t.radius.tokens.map((s) => `  --bn-${s.name}: ${s.value};`),
  `  --bn-font-sans: ${t.type.families.sans};`,
  `  --bn-font-mono: ${t.type.families.mono};`,
  ...estilos.flatMap((s) => [
    `  --bn-text-${s.name}: ${s.fontSize};`,
    `  --bn-text-${s.name}--line-height: ${s.lineHeight};`,
    `  --bn-text-${s.name}--font-weight: ${s.fontWeight};`,
    `  --bn-text-${s.name}--letter-spacing: ${s.letterSpacing ?? "normal"};`,
  ]),
  "}",
  '[data-tema="escuro"] {',
  "  color-scheme: dark;",
  ...cores("dark"),
  ...sombras("dark"),
  "}",
  "",
].join("\n");

// ---- theme.css (Tailwind v4) ----
const tema = [
  `/* ${AVISO} */`,
  '/* Use depois de @import "tailwindcss". As classes do Tailwind apontam para as --bn-*. */',
  "@theme inline {",
  "  --color-*: initial;",
  "  --color-transparent: transparent;",
  "  --color-current: currentColor;",
  ...t.color.tokens.map((c) => `  --color-${c.name}: var(--bn-${c.name});`),
  "  --spacing: 4px;",
  ...t.radius.tokens.map(
    (r) => `  --radius-${r.name.replace("radius-", "")}: var(--bn-${r.name});`,
  ),
  ...t.shadow.tokens.map(
    (s) => `  --shadow-${s.name.replace("shadow-", "")}: var(--bn-${s.name});`,
  ),
  "  --font-sans: var(--bn-font-sans);",
  "  --font-mono: var(--bn-font-mono);",
  "  --text-*: initial;",
  ...estilos.flatMap((s) => [
    `  --text-${s.name}: var(--bn-text-${s.name});`,
    `  --text-${s.name}--line-height: var(--bn-text-${s.name}--line-height);`,
    `  --text-${s.name}--font-weight: var(--bn-text-${s.name}--font-weight);`,
    `  --text-${s.name}--letter-spacing: var(--bn-text-${s.name}--letter-spacing);`,
  ]),
  "}",
  "",
].join("\n");

// ---- tokens.ts (React Native) ----
const camel = (s) => s.replace(/-(\w)/g, (_, c) => c.toUpperCase());
const px = (v) => Number(String(v).replace("px", ""));
const objCores = (tema) =>
  `{\n${t.color.tokens.map((c) => `    ${camel(c.name)}: ${JSON.stringify(resolverCor(c.name, tema))},`).join("\n")}\n  }`;
const ts = `// ${AVISO}
// Tokens da Base Nuvem para o React Native. O console usa tokens.css.

export const cores = {
  claro: ${objCores("light")},
  escuro: ${objCores("dark")},
} as const;

export type NomeCor = keyof typeof cores.claro;
export type Paleta = Record<NomeCor, string>;

export const espaco = {
${t.spacing.tokens.map((s) => `  ${s.name.replace("space-", "e")}: ${px(s.value)},`).join("\n")}
} as const;

export const raio = {
${t.radius.tokens.map((s) => `  ${camel(s.name.replace("radius-", "r-"))}: ${px(s.value)},`).join("\n")}
} as const;

export const familias = { sans: "Figtree", mono: "JetBrains Mono" } as const;

export const texto = {
${estilos
  .map(
    (s) =>
      `  ${JSON.stringify(camel(s.name))}: { familia: "${s.familia}", tamanho: ${px(s.fontSize)}, altura: ${px(s.lineHeight)}, peso: ${s.fontWeight}, espacamento: ${JSON.stringify(s.letterSpacing ?? "normal")} },`,
  )
  .join("\n")}
} as const;

export type EstiloTexto = keyof typeof texto;
`;

const saidas = [
  ["tokens/tokens.css", css],
  ["tokens/theme.css", tema],
  ["src/tokens.ts", ts],
];
let desatualizado = false;
for (const [arq, conteudo] of saidas) {
  const caminho = join(raiz, arq);
  if (conferir) {
    if (!existsSync(caminho) || readFileSync(caminho, "utf8") !== conteudo) {
      console.error(`desatualizado: ${arq} (rode pnpm --filter @botoeira/design-system generate)`);
      desatualizado = true;
    }
  } else writeFileSync(caminho, conteudo);
}
if (desatualizado) process.exit(1);
if (!conferir) console.log("tokens gerados");
