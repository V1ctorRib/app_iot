# Botoeira Inteligente — Hub Goiás

Sistema de chamados das salas do Hub Goiás. A **botoeira** (ESP32) envia o pedido por MQTT, o **backend** descobre a **área** responsável (Segurança, Manutenção, Limpeza, TI, Gestão, Triagem) e o **app** (Android e web) mostra o chamado **somente** para quem é daquela área. O agente toca "A caminho" e "Concluir", e a botoeira atualiza a tela e os LEDs.

```Shell
Botoeira (ESP32) ──MQTT──▶ Broker ──▶ Backend (Node.js) ──REST/WebSocket/Push──▶ App (Android / Web)
        ▲                                  │   └── PostgreSQL (chamados, histórico, auditoria)
        └──────── resposta a_caminho/concluido ┘
```

## Estrutura

Monorepo com pnpm e Turborepo ([ADR-0003](docs/adr/0003-monorepo-pnpm-turborepo.md)).

| Pasta                            | O que é                                                                                 |
| -------------------------------- | --------------------------------------------------------------------------------------- |
| [apps/api/](apps/api/)           | API, WebSocket e integração MQTT (Node.js, TypeScript, Fastify, PostgreSQL)             |
| [apps/agente/](apps/agente/)     | App do agente: Android (APK) e web em `/app` (Expo / React Native, TypeScript)          |
| [packages/](packages/)           | Configuração compartilhada (tsconfig e ESLint)                                          |
| [design-system/](design-system/) | Base Nuvem e o protótipo de referência da plataforma nova                               |
| [firmware/](firmware/)           | Firmware da botoeira (ESP32) para o simulador Wokwi                                     |
| [infra/](infra/)                 | Docker Compose (PostgreSQL, broker Mosquitto privado com ACL/TLS), backup e restauração |
| [docs/](docs/)                   | Operação, APK, testes de aceite e decisões de arquitetura                               |

## Subir tudo no notebook (PoC)

Pré-requisitos: **Node.js 24** (`.nvmrc`), **pnpm** (`corepack enable` usa a versão do
`package.json`) e **Docker Desktop** aberto.

```bash
# 1. Dependências e banco (se a porta 5432 já estiver em uso: POSTGRES_PORTA=5433 pnpm infra:up)
pnpm install
pnpm infra:up

# 2. Backend (primeira vez: copiar apps/api/.env.example para apps/api/.env)
pnpm --filter @botoeira/api seed:demo   # usuários de teste: seguranca@ / manutencao@ / limpeza@ / ti@ / gestor@demo.local (senha Demo@2026)
pnpm --filter @botoeira/api dev         # API em http://localhost:3000

# 3. App web (outro terminal)
pnpm --filter @botoeira/agente build    # gera apps/agente/dist, servido pelo backend em http://localhost:3000/app
```

Abra **http://localhost:3000/app**. No celular (mesmo Wi-Fi), use **http://IP-DO-NOTEBOOK:3000/app**, ou o APK.

Administrador inicial: `ADMIN_EMAIL` / `ADMIN_SENHA` do `apps/api/.env` (troque a senha no primeiro acesso, em Cadastros).

**Testar sem a botoeira:** `pnpm --filter @botoeira/api simular:chamado limpeza` (ou `emergencia`, `ar_ligar`, `ti`...).
**Com a botoeira:** rode o projeto do Wokwi. Ela publica no mesmo broker e na mesma raiz de tópicos.

## Mais detalhes

- [docs/operacao.md](docs/operacao.md): configurar, rodar, broker privado, backup e recuperação, problemas comuns
- [docs/apk.md](docs/apk.md): gerar o APK para instalar no celular e ativar as notificações push
- [docs/testes-aceite.md](docs/testes-aceite.md): testes T01 a T20 (automáticos e manuais)
- [docs/adr/](docs/adr/README.md): decisões de arquitetura (índice)
- [docs/adr/0001-arquitetura.md](docs/adr/0001-arquitetura.md): decisões de arquitetura e stack
- [docs/adr/0002-ciclo-de-vida-do-chamado.md](docs/adr/0002-ciclo-de-vida-do-chamado.md): o sistema nunca encerra um chamado sozinho (botoeira que reinicia, pedido novo, transferência)

## Testes

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm build   # inclui isolamento por área (T02, T08, T10); precisa do PostgreSQL do passo 1
cd firmware && pio test -e native && python3 tools/verificar_arquitetura.py
```

Com o banco em outra porta: `TEST_DATABASE_URL=postgres://botoeira:botoeira@localhost:5433/botoeira_teste pnpm test`.
Os testes apagam o banco antes de rodar e, por isso, recusam qualquer banco cujo nome não termine em `_teste`.
O CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) roda tudo isso em cada push e PR. Como contribuir: [CONTRIBUTING.md](CONTRIBUTING.md).
