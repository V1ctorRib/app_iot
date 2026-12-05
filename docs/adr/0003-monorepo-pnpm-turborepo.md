# ADR-0003: Monorepo com pnpm e Turborepo

- Status: aceito
- Data: 2026-12-05
- Proposta: [propostas/produto-e-ux.md](../propostas/produto-e-ux.md), seção 6

## Contexto

O repositório tem três pastas soltas (`backend/`, `frontend/`, `botoeira_wokwi/`), cada uma com o
seu `package-lock.json`. Os tipos que o app usa são copiados à mão do backend (`frontend/src/api/tipos.ts`),
e nada garante que os dois concordam. A plataforma nova acrescenta um console web e um design system,
que também precisam dos mesmos tipos e das mesmas permissões.

O Smart Soccer Hub, outro projeto da equipe, já resolveu isso com pnpm e Turborepo, e as pessoas já
conhecem os comandos.

## Decisão

```
apps/api        o backend (Fastify 5, pg, Zod, mqtt.js, Vitest)
apps/agente     o app Expo (APK e web do agente em /app)
apps/console    o console web (Vite e React, em /console)
packages/config tsconfig e ESLint base
packages/contrato  schemas Zod, DTOs, permissões, registro de endpoints, eventos de tempo real
packages/cliente-api  cliente tipado, renovação de sessão, WebSocket
design-system/  Base Nuvem (ADR-0006)
firmware/       o antigo botoeira_wokwi/, fora do pnpm (PlatformIO)
e2e/            Playwright
env/            local.env, piloto.env, producao.env, sem segredo
```

- **pnpm** com a versão fixada em `packageManager`, **Turborepo** para orquestrar `build`, `lint`,
  `typecheck` e `test`, **Node 24** em `.nvmrc`.
- Versões exatas (`save-exact`), lockfile no mesmo commit da dependência.
- `lint`, `typecheck` e `test` sem cache no Turbo: o resultado depende do banco e do ambiente.
- Os pacotes internos compilam com `tsc` para `dist/`, e o Turbo roda com `dependsOn: ['^build']`.
- O firmware só muda de nome. O `verificar_arquitetura.py` usa caminhos relativos a ele mesmo.
- As pastas são movidas com `git mv`, para o histórico acompanhar os arquivos.

## Alternativas

- **npm workspaces:** funciona, mas não tem o `catalog` nem o filtro do pnpm, e a equipe já usa pnpm
  no outro projeto.
- **Manter as pastas soltas e copiar os tipos:** é o que temos hoje, e é a origem das divergências.
- **Nx:** mais poder do que precisamos, e ninguém na equipe conhece.

## Consequências

- Um `pnpm install` na raiz instala tudo; o CI usa os mesmos scripts da raiz.
- O Expo precisa da configuração de monorepo do SDK 58 (Metro e symlinks). Se o pnpm isolado der
  problema, usar `node-linker=hoisted` só onde for exigido.
- Os caminhos de documentação, CI e `WEB_DIR` mudam. O `CLAUDE.md` e os docs são atualizados no
  mesmo PR.
