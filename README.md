# Botoeira Inteligente — Hub Goiás

Sistema de chamados das salas do Hub Goiás. A **botoeira** (ESP32) envia o pedido por MQTT, o **backend** descobre a **área** responsável (Segurança, Manutenção, Limpeza, TI, Gestão, Triagem) e o **app** (Android e web) mostra o chamado **somente** para quem é daquela área. O agente toca "A caminho" e "Concluir", e a botoeira atualiza a tela. Líderes, gestão e administração acompanham a operação, a análise e os cadastros no **console web**.

```Shell
Botoeira (ESP32) ──MQTT──▶ Broker ──▶ Backend (Node.js) ──REST/WebSocket/Push──▶ App (Android / Web) e console web
        ▲                                  │   └── PostgreSQL (chamados, histórico, auditoria)
        └──────── resposta a_caminho/concluido ┘
```

## Estrutura

Monorepo com pnpm e Turborepo ([ADR-0003](docs/adr/0003-monorepo-pnpm-turborepo.md)).

| Pasta                                                      | O que é                                                                                             |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| [apps/api/](apps/api/)                                     | API, WebSocket e integração MQTT (Node.js, TypeScript, Fastify, PostgreSQL)                         |
| [apps/agente/](apps/agente/)                               | App do agente: Android (APK) e web em `/app` (Expo / React Native, TypeScript)                      |
| [apps/console/](apps/console/)                             | Console web em `/console`: operação, análise, administração e painel de parede (Vite, React)        |
| [packages/](packages/)                                     | `contrato` (schemas e endpoints), `cliente-api` (cliente tipado) e `config` (tsconfig e ESLint)     |
| [design-system/](design-system/)                           | Base Nuvem: tokens, fontes, componentes do console e o protótipo de referência                      |
| [e2e/](e2e/)                                               | Testes de ponta a ponta (Playwright), com o teste publicando como a botoeira                        |
| [firmware/](firmware/)                                     | Firmware da botoeira (ESP32) para o simulador Wokwi                                                 |
| [infra/](infra/)                                           | Docker Compose do notebook (PostgreSQL, broker Mosquitto privado com ACL/TLS), backup e restauração |
| `compose.yaml`, [apps/api/Dockerfile](apps/api/Dockerfile) | Piloto no servidor: banco, broker e a imagem da API com o console e o app web                       |
| [docs/](docs/)                                             | Operação, APK, testes de aceite e decisões de arquitetura                                           |

## Subir tudo no notebook (PoC)

Pré-requisitos: **Node.js 24** (`.nvmrc`), **pnpm** (`corepack enable` usa a versão do
`package.json`) e **Docker Desktop** aberto. Os scripts da raiz rodam também no Windows. A
telemetria do Turborepo já vem desligada no CI e no devcontainer; na sua máquina, desligue uma vez
com `pnpm exec turbo telemetry disable`.

```bash
# 1. Dependências e banco (se a porta 5432 já estiver em uso: POSTGRES_PORTA=5433 pnpm infra:up)
pnpm install
pnpm infra:up

# 2. Backend (primeira vez: copiar apps/api/.env.example para apps/api/.env)
pnpm --filter @botoeira/api seed:demo   # contas de teste @demo.local (agentes, líderes, gestor@, admin@), senha Demo@2026, e 4 semanas de histórico
# ou seed:vitrine: o mesmo com mais pessoas e salas, o dia de hoje cheio e uso nas telas de administração (para apresentar)
pnpm --filter @botoeira/api dev         # API em http://localhost:3000

# 3. Console e app web (outro terminal)
pnpm build                              # gera apps/console/dist e apps/agente/dist, servidos pelo backend
```

Console: **http://localhost:3000/console** (`admin@demo.local`, `gestor@demo.local` ou um líder).
No primeiro acesso, o app e o console abrem um tutorial guiado; para rever, "Rever tutorial".
App do agente: **http://localhost:3000/app**. No celular (mesmo Wi-Fi), use **http://IP-DO-NOTEBOOK:3000/app**, ou o APK.

Administrador inicial: `ADMIN_EMAIL` / `ADMIN_SENHA` do `apps/api/.env`.

**Testar sem a botoeira:** `pnpm --filter @botoeira/api simular:chamado limpeza` (ou `emergencia`, `ar_ligar`, `ti`...).
**Com a botoeira:** rode o projeto do Wokwi. Ela publica no mesmo broker e na mesma raiz de tópicos.

## Mais detalhes

- [docs/operacao.md](docs/operacao.md): configurar, rodar, broker privado, backup e recuperação, problemas comuns
- [docs/apk.md](docs/apk.md): gerar o APK para instalar no celular e ativar as notificações push
- [docs/testes-aceite.md](docs/testes-aceite.md): testes T01 a T43 (automáticos e manuais) e os fluxos de ponta a ponta
- [docs/propostas/produto-e-ux.md](docs/propostas/produto-e-ux.md): a visão de produto da plataforma nova
- [docs/adr/](docs/adr/README.md): decisões de arquitetura (índice)
- [docs/adr/0001-arquitetura.md](docs/adr/0001-arquitetura.md): decisões de arquitetura e stack
- [docs/adr/0002-ciclo-de-vida-do-chamado.md](docs/adr/0002-ciclo-de-vida-do-chamado.md): o sistema nunca encerra um chamado sozinho (botoeira que reinicia, pedido novo, transferência)

## Testes

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm build   # inclui isolamento por área (T02, T08, T10); precisa do PostgreSQL do passo 1
cd firmware && pio test -e native && python3 tools/verificar_arquitetura.py

pnpm e2e:broker && pnpm test:e2e   # ponta a ponta (Playwright), com o broker só do teste
```

Com o banco em outra porta: `TEST_DATABASE_URL=postgres://botoeira:botoeira@localhost:5433/botoeira_teste pnpm test`.
Os testes apagam o banco antes de rodar e, por isso, recusam qualquer banco cujo nome não termine em `_teste`.
O CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) roda tudo isso em cada push e PR. Como contribuir: [CONTRIBUTING.md](CONTRIBUTING.md).
