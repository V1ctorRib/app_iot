# ADR-0006: Design system Base Nuvem na raiz

- Status: aceito
- Data: 2026-12-05

## Contexto

O app tem um `tema.ts` próprio, e o console novo precisaria de outro. O protótipo aprovado foi feito
no Base Nuvem, um design system nosso que já tem tokens, fontes (Figtree e JetBrains Mono) e um
gerador. Sem uma fonte única, o app e o console começam a divergir na primeira tela.

## Decisão

- `design-system/` na raiz, como pacote `@botoeira/design-system`.
- **`tokens.json` é a fonte da verdade** dos valores (claro e escuro); o `DESIGN.md` é o guia de uso.
- `scripts/gerar-tokens.mjs` gera:
  - `tokens/tokens.css` (`--bn-*` e `[data-tema="escuro"]`), para o console;
  - `tokens/theme.css`, a ponte do Tailwind v4, mantendo as sombras;
  - `src/tokens.ts`, para o React Native.
  - Com `--check`, o lint falha se os gerados estiverem desatualizados.
- O sabor base é reconstruído sem os tokens de futebol (`home`, `draw`, `away`) do projeto de origem.
- Os componentes React do console (Botao, Chip, Ponto, Painel, Tracos, Colunas, MapaDeCalor, Tabela,
  Menu lateral e os demais) moram aqui, tirados do `plataforma.css` do protótipo.
- O protótipo fica em `reference/prototipo/`, **só como referência**: nunca é importado.
- O ESLint do console recusa cor em hex e tamanho em px soltos.

## Alternativas

- **Tailwind puro, sem tokens:** rápido no começo, mas o app em React Native não usa Tailwind.
- **Uma biblioteca pronta (MUI, Chakra):** brigaria com o visual aprovado e não serve ao RN.

## Consequências

- Mudar uma cor é editar o `DESIGN.md` e rodar o gerador; app e console mudam juntos.
- O teste de fidelidade dos tokens no E2E confere que o console usa os valores gerados.
