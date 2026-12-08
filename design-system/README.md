# Design system: Base Nuvem

O visual da Botoeira, compartilhado pelo console (`apps/console`) e pelo app do agente
(`apps/agente`). Decisão em [ADR-0006](../docs/adr/0006-design-system-base-nuvem.md); o guia de uso
(cores, tipografia, espaço, estados) está em [DESIGN.md](DESIGN.md).

| Arquivo                    | O que é                                                                                                                                                     |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tokens.json`              | **A fonte da verdade** dos tokens (cores claro e escuro, tipografia, espaço, raios, sombras)                                                                |
| `scripts/gerar-tokens.mjs` | Gera os três arquivos abaixo. `pnpm --filter @botoeira/design-system generate`                                                                              |
| `tokens/tokens.css`        | Variáveis `--bn-*` e as fontes. Tema escuro com `data-tema="escuro"`                                                                                        |
| `tokens/theme.css`         | Ponte do Tailwind v4: `bg-panel`, `text-ink-muted`, `rounded-lg`, `shadow-card`...                                                                          |
| `src/tokens.ts`            | Os mesmos valores para o React Native (`@botoeira/design-system/nativo`)                                                                                    |
| `src/base.css`             | As classes do protótipo (`card`, `painel`, `chip`, `tracos`...) usadas pelos componentes                                                                    |
| `src/componentes/`         | Componentes React do console: Botao, Chip, Ponto, CardMetrica, Tracos, Colunas, MapaDeCalor, Tabela, Segmentos, Abas, Interruptor, Gaveta, Banner, Icone... |
| `fonts/`                   | Figtree e JetBrains Mono (OFL)                                                                                                                              |
| `reference/prototipo/`     | As telas aprovadas. Só referência, nunca importado                                                                                                          |

Gerados fora de dia quebram o lint (`--check`). Para mudar uma cor: edite `tokens.json`, rode o
gerador e commite os gerados junto.

No console:

```css
@import "tailwindcss";
@import "@botoeira/design-system/tokens.css";
@import "@botoeira/design-system/theme.css";
@import "@botoeira/design-system/base.css";
```
