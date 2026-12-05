# Botoeira Inteligente — Hub Goiás

A botoeira (ESP32) publica chamados por MQTT. O backend recebe, roteia por área e avisa o app
(Android e web) por REST, WebSocket e push. A especificação está no PDF do projeto, e as decisões de
arquitetura em [docs/adr/](docs/adr/).

## Mapa

| Pasta                           | O que é                                                                                         |
| ------------------------------- | ----------------------------------------------------------------------------------------------- |
| `backend/`                      | API, WebSocket e integração MQTT (Node.js, TypeScript, Fastify 5, PostgreSQL, Zod)              |
| `backend/src/modulos/`          | Um módulo por assunto: `autenticacao`, `chamados`, `areas`, `salas`, `usuarios`, `notificacoes` |
| `backend/src/integracoes/mqtt/` | Contrato com a botoeira (`contrato.ts`) e cliente MQTT (`cliente.ts`)                           |
| `backend/migrations/`           | SQL aplicado ao iniciar, em ordem. Nunca edite uma migration já publicada: crie outra           |
| `backend/tests/`                | `integration/aceite.test.ts` (T01 a T14+), `integration/cadastro.test.ts` e `unit/`             |
| `frontend/`                     | App Expo (Android e web). Leia [frontend/AGENTS.md](frontend/AGENTS.md) antes de mexer          |
| `botoeira_wokwi/`               | Firmware do ESP32 em portas e adaptadores (`dominio`, `aplicacao`, `adaptadores`, `config`)     |
| `infra/`                        | `docker-compose.yml` (Postgres e Mosquitto), backup e restauração                               |
| `docs/`                         | Operação, APK, testes de aceite, ADRs e [propostas/](docs/propostas/) de robustez               |

## Antes de fechar qualquer tarefa

```bash
# Postgres do projeto (POSTGRES_PORTA=5433 se a 5432 estiver ocupada)
docker compose -f infra/docker-compose.yml up -d

cd backend && npm run typecheck && npm test
# banco em outra porta: TEST_DATABASE_URL=postgres://botoeira:botoeira@localhost:5433/botoeira_teste npm test

cd frontend && npm run typecheck && npm run build:web

cd botoeira_wokwi && pio test -e native && python3 tools/verificar_arquitetura.py
```

O CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) roda os mesmos comandos. Merge só com o
CI verde.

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
   ([botoeira_wokwi/docs/adr/](botoeira_wokwi/docs/adr/)): `dominio` só depende de `config`;
   `aplicacao` de `dominio` e `config`; um adaptador não inclui outro; e só `adaptadores` e
   `main.cpp` usam bibliotecas do Arduino. O `verificar_arquitetura.py` confere isso.

## Convenções

- Código, mensagens de log, commits e documentos em português.
- Commits no formato `tipo(escopo): descrição` (`feat`, `fix`, `test`, `docs`, `chore`, `ci`).
- Segredos só no `backend/.env`, que nunca é versionado.
