# Fase 0 — Rede de proteção

**Objetivo:** poder mexer no código sabendo, a cada mudança, se algo quebrou.
**Esforço:** 1 a 2 dias. **Muda o comportamento do sistema?** Não.

Hoje o projeto tem bons testes (36 no backend: 22 de aceite, 8 de unidade e 6 do autocadastro; e
testes nativos no firmware), mas nada os roda
automaticamente, e não há como saber se continuam passando. Antes de corrigir qualquer coisa,
precisamos dessa base, senão cada correção é feita às cegas.

Parte desta fase segue o que já funciona no smart-soccer-hub, outro projeto do grupo: o CI, a trava
do banco de teste e as regras do projeto escritas para quem for mexer no código.

---

## 0.1 Trava no banco de teste

**Problema:** antes de cada execução, os testes apagam o banco inteiro
(`DROP SCHEMA public CASCADE`, em [backend/tests/ambiente.ts:45](../../backend/tests/ambiente.ts)).
O banco é o da variável `TEST_DATABASE_URL`, e nada confere qual é. Se essa variável apontar por
engano para o banco de desenvolvimento ou de produção, os testes apagam tudo.

**Proposta:** os testes só rodam se o nome do banco terminar em `_teste`. Em qualquer outro caso,
param com uma mensagem clara antes de tocar no banco.

**Teste:** um teste da própria trava, com nomes válidos e inválidos.

## 0.2 Postgres numa porta configurável

**Problema:** o `docker-compose.yml` fixa a porta 5432. Quem já tem outro Postgres na máquina não
consegue subir o banco do projeto, e corre o risco de rodar os testes no banco de outro projeto.

**Proposta:** a porta vira uma variável (`POSTGRES_PORTA`, com 5432 como padrão), documentada no
`docs/operacao.md`.

## 0.3 Rodar o que já existe e registrar o ponto de partida

**Proposta:** rodar e anotar o resultado de:

- `npm test` e `npm run typecheck` no backend;
- `npm run typecheck` no frontend;
- `pio test -e native` e `python tools/verificar_arquitetura.py` no firmware.

**Por quê:** se algo já falha hoje, precisamos saber antes de mudar, para não confundir um problema
antigo com um problema criado pelas correções.

## 0.4 CI no GitHub

**Problema:** o repositório não tem CI. Um PR pode quebrar o isolamento por área, que é o requisito
central, e ninguém fica sabendo.

**Proposta:** um workflow em `.github/workflows/ci.yml` que roda em todo PR:

| Job      | O que roda                                                                                                                  |
| -------- | --------------------------------------------------------------------------------------------------------------------------- |
| Backend  | Postgres como serviço do CI, `npm ci`, typecheck e testes (inclui T02, T08 e T10, que a especificação exige a cada mudança) |
| Frontend | `npm ci`, typecheck e `build:web`                                                                                           |
| Firmware | `pio test -e native` e `verificar_arquitetura.py`                                                                           |

Detalhes que vêm do smart-soccer-hub:

- actions fixadas pelo SHA do commit, para que uma versão alterada de uma action não mude o código
  que roda no CI;
- `concurrency`: um push novo no mesmo PR cancela a rodada anterior;
- permissões mínimas (`contents: read`).

O merge só é feito com o CI verde.

## 0.5 Regras do projeto escritas

**Proposta:** um `CLAUDE.md` na raiz, com os comandos que precisam passar antes de fechar qualquer
tarefa e as regras que não podem ser quebradas:

- o isolamento por área é feito só no servidor, em todos os caminhos;
- o app nunca fala MQTT;
- o contrato MQTT não muda sem o acordo do autor do firmware;
- toda correção vem com teste;
- o sistema nunca encerra um chamado sozinho (princípio da Fase 2).

**Por quê:** o projeto vai passar por várias mãos (o grupo e as ferramentas de IA). Regras escritas
evitam que alguém, sem conhecer o contexto, desfaça uma decisão importante.

**Versões exatas:** ficaram de fora, como o autor sugeriu. O `package-lock.json` versionado e o
`npm ci` do CI já travam as versões instaladas.

---

## Pronto quando

- O CI roda em todo PR e está verde na `main`.
- Os testes recusam um banco que não seja de teste.
- O resultado da execução inicial está registrado.
