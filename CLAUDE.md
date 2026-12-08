# Botoeira Inteligente — Hub Goiás

A botoeira (ESP32) publica chamados por MQTT. O backend recebe, roteia por área e avisa o app
(Android e web) por REST, WebSocket e push. A especificação está no PDF do projeto, e as decisões de
arquitetura em [docs/adr/](docs/adr/).

## Mapa

Monorepo com pnpm e Turborepo ([ADR-0003](docs/adr/0003-monorepo-pnpm-turborepo.md)).

| Pasta                                 | O que é                                                                                                                                         |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/`                           | API, WebSocket e integração MQTT (Node.js, TypeScript, Fastify 5, PostgreSQL, Zod)                                                              |
| `apps/api/src/modulos/`               | Um módulo por assunto (`chamados`, `permissoes`, `avisos`, `analise`, `achados`, `configuracoes`…); `src/agendador/` roda as tarefas periódicas |
| `apps/api/src/integracoes/mqtt/`      | Contrato com a botoeira (`contrato.ts`) e cliente MQTT (`cliente.ts`)                                                                           |
| `apps/api/migrations/`                | SQL aplicado ao iniciar, em ordem. Nunca edite uma migration já publicada: crie outra                                                           |
| `apps/api/tests/`                     | `integration/` (T01 a T43, um arquivo por assunto, ver [docs/testes-aceite.md](docs/testes-aceite.md)) e `unit/`                                |
| `apps/agente/`                        | App do agente em Expo (APK e web em `/app`). Leia [apps/agente/AGENTS.md](apps/agente/AGENTS.md)                                                |
| `apps/console/`                       | Console web em `/console` (Vite, React, TanStack Query, Tailwind v4): operação, análise, administração, painel                                  |
| `packages/contrato/`                  | Schemas Zod, permissões e o registro de endpoints e eventos, usados pela API, pelo console e pelo app                                           |
| `packages/cliente-api/`               | Cliente tipado (`chamar(endpoints.x)`), sessão com renovação e tempo real                                                                       |
| `e2e/`                                | Playwright de ponta a ponta: o teste publica como a botoeira no broker do teste                                                                 |
| `packages/config/`                    | tsconfig e ESLint base                                                                                                                          |
| `design-system/`                      | Base Nuvem ([ADR-0006](docs/adr/0006-design-system-base-nuvem.md)); `reference/prototipo/` é só referência                                      |
| `firmware/`                           | Firmware do ESP32 em portas e adaptadores (`dominio`, `aplicacao`, `adaptadores`, `config`)                                                     |
| `infra/`                              | `docker-compose.yml` do notebook (Postgres e Mosquitto), backup e restauração                                                                   |
| `compose.yaml`, `apps/api/Dockerfile` | Piloto no servidor: banco, broker e a imagem da API com os builds do console e do app                                                           |
| `docs/`                               | Operação, APK, testes de aceite, [ADRs](docs/adr/README.md) e [propostas/](docs/propostas/)                                                     |

A visão de produto está em [docs/propostas/produto-e-ux.md](docs/propostas/produto-e-ux.md) e o
desenho do backend em [docs/propostas/plataforma-nova-backend.md](docs/propostas/plataforma-nova-backend.md).
As permissões ficam no catálogo do servidor (`apps/api/src/modulos/permissoes/catalogo.ts`); o app e
o console só escondem o que a pessoa não pode, e o servidor recusa de qualquer forma.

## Antes de fechar qualquer tarefa

```bash
# Node 24 (.nvmrc) e pnpm pela versão do packageManager (corepack enable)
pnpm install
# Postgres do projeto (POSTGRES_PORTA=5433 se a 5432 estiver ocupada)
pnpm infra:up

pnpm lint && pnpm typecheck && pnpm test && pnpm build
# banco em outra porta: TEST_DATABASE_URL=postgres://botoeira:botoeira@localhost:5433/botoeira_teste pnpm test

cd firmware && pio test -e native && python3 tools/verificar_arquitetura.py

# ponta a ponta: broker só do teste (porta 18830) e banco botoeira_e2e_teste recriado
pnpm e2e:broker && pnpm test:e2e
```

O CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) roda os mesmos comandos. Merge só com o
CI verde. Os PRs vão para a `dev`; a `main` só recebe PR da `dev` ou de `hotfix/*`
([ADR-0009](docs/adr/0009-fluxo-dev-main.md)).

## Regras que não podem ser quebradas

1. **O isolamento por área é feito só no servidor,** em todos os caminhos: REST, WebSocket e push.
   Quem não é da área recebe 404, e a tentativa vai para `auditoria_acessos`. Nunca confie em
   filtro feito no app.
2. **O app nunca fala MQTT.** Só o backend conversa com a botoeira.
3. **O contrato MQTT não muda sem o acordo do autor do firmware:** tópicos, formato do JSON de
   chamado e de cancelamento, estados e o texto da resposta.
4. **O sistema nunca encerra um chamado sozinho.** Diante de uma situação ambígua (a botoeira
   reiniciou, a sala fez outro pedido), ele marca o chamado, avisa e deixa uma pessoa decidir.
5. **Toda correção vem com o teste que prova que ela funciona.**
6. **Os testes apagam o banco.** Só rodam num banco cujo nome termine em `_teste`. Não contorne a
   trava.
7. **Configuração insegura só no `local`.** Fora do `APP_ENV=local`, o backend recusa subir com
   segredos de exemplo, CORS aberto, broker público ou autocadastro sem domínio. Não afrouxe essas
   recusas.
8. **O firmware respeita a regra de dependência**
   ([firmware/docs/adr/](firmware/docs/adr/)): `dominio` só depende de `config`;
   `aplicacao` de `dominio` e `config`; um adaptador não inclui outro; e só `adaptadores` e
   `main.cpp` usam bibliotecas do Arduino. O `verificar_arquitetura.py` confere isso.

## Convenções

- Código, mensagens de log, commits e documentos em português.
- Commits no formato `tipo(escopo): descrição` (`feat`, `fix`, `test`, `docs`, `chore`, `ci`).
- Segredos só no `apps/api/.env`, que nunca é versionado.
