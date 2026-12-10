# Terminal de Chamado por Salas — Hub Goiás

**Quem pede escolhe na tela. A equipe certa recebe no celular. E a sala vê que alguém está a caminho.**

O Terminal de Chamado por Salas é um sistema de chamados para as salas do Hub Goiás. Cada sala tem
um terminal: um ESP32 com tela e joystick. A pessoa escolhe o que precisa (ar-condicionado, limpeza,
manutenção, internet, segurança ou emergência), e o pedido vai por MQTT até o servidor. O servidor
descobre a equipe responsável e avisa só essa equipe, no app do agente. Quando alguém toca "A
caminho" e depois "Concluir", a tela da sala acompanha. Líderes, gestão e administração veem a
operação, os números e os cadastros num console web.

<p align="center">
  <img src="docs/imagens/terminal-na-caixa.jpg" alt="O terminal montado na caixa impressa em 3D, com o menu &quot;Como podemos ajudar?&quot; na tela e o joystick embaixo" width="360">
  &nbsp;
  <img src="firmware/docs/telas/depois/02-menu.png" alt="Menu do terminal: ar-condicionado, apoio da segurança, manutenção, limpeza, internet/TI e emergência" width="240">
  &nbsp;
  <img src="firmware/docs/telas/depois/09-a-caminho.png" alt="Tela do terminal depois que a equipe tocou &quot;A caminho&quot;" width="240">
</p>

## O problema

No Hub Goiás, os pedidos de apoio das salas (segurança, limpeza, manutenção e TI) eram feitos por
mensagem em grupo ou por telefone. Nem sempre chegavam a tempo a quem resolve. Não ficava registro
de quem pediu, de quem atendeu e de quanto tempo levou. E quem pediu não sabia se alguém estava
vindo.

A proposta inicial era um botão para chamar a segurança. Numa reunião com a responsável pelo
espaço, o escopo cresceu para todas as equipes de apoio, com cinco requisitos:

1. uma tela que qualquer pessoa entenda, sem ser da área de tecnologia;
2. a equipe atende pelo celular, que já usa no dia a dia;
3. os usuários principais são as equipes de TI, limpeza e vigilância;
4. quem pediu acompanha o andamento (enviado, a caminho, concluído), e a emergência alerta o
   celular da segurança;
5. a validação começa como prova de conceito numa sala.

### De botoeira a terminal

O projeto nasceu como **Botoeira Inteligente**, o nome da proposta original: uma botoeira, um
painel de botões que só dispara um alerta. Os requisitos pediam mais que isso. Quem pede precisa
escolher entre várias equipes e ver o andamento, e um botão não mostra nada disso. Os botões e LEDs
da primeira ideia deram lugar a uma tela e a um joystick, e a botoeira virou um terminal.

O nome antigo continua no código: nos pacotes (`@botoeira/*`), na raiz dos tópicos MQTT, nos bancos
(`botoeira_*`) e em algumas telas. Mudar isso quebraria o contrato com o firmware sem ganho nenhum,
então ficou assim de propósito.

## Como funciona

```text
 Sala                        Servidor                                Equipes
┌──────────────┐  MQTT   ┌────────┐   ┌──────────────────────┐  REST, WebSocket  ┌──────────────────┐
│  Terminal    │ ──────▶ │ Broker │ ─▶│ API (Node.js)        │ ────────────────▶ │ App do agente    │
│  ESP32, tela │         │        │   │ rota por área,       │  e push           │ (Android e web)  │
│  e joystick  │ ◀────── │        │ ◀─│ deduplicação, avisos │ ◀──────────────── │ Console e painel │
└──────────────┘         └────────┘   └──────────┬───────────┘  "A caminho",     └──────────────────┘
                 resposta                        │              "Concluir"
                                           PostgreSQL
                                (chamados, histórico, auditoria)
```

1. **A sala pede.** A pessoa move o joystick, escolhe o pedido e confirma. A emergência pede uma
   confirmação a mais e sai com prioridade alta.
2. **O servidor roteia.** Cada código de pedido tem uma área de destino (Segurança, Manutenção,
   Limpeza, TI, Gestão ou Triagem). As rotas mudam no console, até por sala.
3. **A equipe certa recebe.** O chamado aparece na fila do app de quem é daquela área, com alerta e
   push. Ninguém de outra área vê.
4. **A sala vê o andamento.** "A caminho" e "Concluir" voltam para o terminal, que mostra a equipe
   a caminho e, depois, o atendimento concluído.
5. **A gestão acompanha.** O console mostra o que está aguardando e quem está atendendo, avisa
   quando um chamado passa da meta e guarda o histórico para a análise.

### Três garantias

| Pergunta                           | Como o sistema responde                                                                                                                                                                                                                                       |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| O pedido chegou? E chegou uma vez? | A confirmação é feita na aplicação, não no MQTT. O terminal guarda um identificador estável na memória flash e reenvia o pedido até o servidor responder. O servidor deduplica esse identificador por sala, com um índice único no banco como garantia final. |
| Só a equipe certa vê?              | O isolamento por área é decidido **só no servidor**, em todos os caminhos: REST, WebSocket e push. Quem não é da área recebe 404, e a tentativa fica registrada na auditoria. O app e o console só escondem botões.                                           |
| E quando algo sai do normal?       | O sistema **nunca encerra um chamado sozinho**. Se o terminal reinicia, fica fora do ar ou a sala faz outro pedido com um aberto, o chamado é marcado, a gestão é avisada e uma pessoa decide ([ADR-0002](docs/adr/0002-ciclo-de-vida-do-chamado.md)).        |

## O que cada pessoa usa

| Quem                 | Onde                                   | O que faz                                                                                                  |
| -------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Quem está na sala    | Terminal                               | Escolhe o pedido, cancela, troca de pedido e acompanha o andamento na tela                                 |
| Agente de uma equipe | App (APK Android e `/app`)             | Entra em serviço, recebe os chamados da própria área, toca "A caminho" e "Concluir"; emergência com alarme |
| Líder de equipe      | Console (`/console`)                   | Acompanha a fila da própria área, as pessoas em serviço e os chamados acima da meta                        |
| Gestão               | Console                                | Vê todas as áreas, os avisos e a análise (volume, horários, tempos de resposta e achados)                  |
| Administração        | Console                                | Cadastra pessoas, salas e rotas, define metas e expediente, consulta a auditoria e a saúde do sistema      |
| Uma TV na parede     | Painel de parede (aberto pelo console) | Mostra a operação em tela cheia e destaca a emergência                                                     |

<p align="center">
  <img src="docs/imagens/app-fila.png" alt="App do agente: fila da Limpeza" width="200">
  <img src="docs/imagens/app-a-caminho.png" alt="App do agente: chamado depois do &quot;A caminho&quot;" width="200">
  <img src="docs/imagens/app-emergencia.png" alt="App do agente: alarme de emergência" width="200">
</p>

<p align="center">
  <img src="docs/imagens/console-agora-admin.png" alt="Console: tela Agora, com os chamados aguardando, a caminho e concluídos de todas as áreas" width="720">
</p>

<p align="center">
  <img src="docs/imagens/painel-emergencia.png" alt="Painel de parede destacando uma emergência" width="720">
</p>

As telas acima são do banco de demonstração (`seed:demo`): os nomes e as salas são fictícios.

## O terminal

- **Hardware:** ESP32, tela TFT ILI9341 de 2,8" e joystick analógico (HW-504), numa caixa impressa
  em 3D com janela para a tela, furo para o joystick e encaixe para pendurar na parede.
- **Firmware:** C++ com Arduino e PlatformIO, telas em LVGL no visual do design system Base Nuvem
  ([ADR-0006](docs/adr/0006-design-system-base-nuvem.md)). Segue portas e adaptadores: as regras
  (`dominio` e `aplicacao`) não dependem do Arduino e são testadas no computador. A conexão com o
  broker roda numa tarefa separada do FreeRTOS, e a tela continua respondendo sem rede.
- **Simulação:** o mesmo firmware roda no [Wokwi](https://wokwi.com), dentro do VS Code. Deu para
  desenvolver e testar antes de a placa ficar pronta.

Pinos, builds (`wokwi` e `esp32`) e como gravar na placa: [firmware/README.md](firmware/README.md).

### Contrato MQTT

Todos os tópicos ficam sob uma raiz comum (`MQTT_RAIZ` no `apps/api/.env`). O contrato é o mesmo no
firmware e no servidor ([contrato.ts](apps/api/src/integracoes/mqtt/contrato.ts)) e só muda com o
acordo de quem mantém o firmware.

| Tópico                   | Quem publica | Conteúdo                                                                      |
| ------------------------ | ------------ | ----------------------------------------------------------------------------- |
| `<raiz>/chamados`        | Terminal     | JSON do chamado ou do cancelamento, com o identificador estável e a tentativa |
| `<raiz>/<sala>/status`   | Terminal     | `online` ou `offline` (retido; o `offline` é o Last Will)                     |
| `<raiz>/<sala>/estado`   | Terminal     | `ocioso`, `aguardando`, `a_caminho` ou `atendido` (retido)                    |
| `<raiz>/<sala>/resposta` | Servidor     | `a_caminho` ou `concluido`, com QoS 1 e sem retenção                          |

## Tecnologias

| Parte          | Stack                                                                              |
| -------------- | ---------------------------------------------------------------------------------- |
| API            | Node.js 24, TypeScript, Fastify 5, PostgreSQL, Zod, WebSocket e push (Expo e FCM)  |
| App do agente  | Expo e React Native (React 19): APK Android e versão web                           |
| Console        | Vite, React, TanStack Query e Tailwind v4                                          |
| Firmware       | C++, Arduino, PlatformIO, PubSubClient, LVGL 8.3                                   |
| Infraestrutura | Docker Compose com PostgreSQL e Mosquitto (broker privado com ACL e TLS no piloto) |
| Qualidade      | Vitest, Playwright, testes nativos do firmware (Unity) e GitHub Actions            |

Senhas com Argon2id, sessões com JWT que podem ser encerradas na hora, e permissões por capacidade
para cinco perfis ([ADR-0005](docs/adr/0005-permissoes-por-capacidade.md)).

## Estrutura

Monorepo com pnpm e Turborepo ([ADR-0003](docs/adr/0003-monorepo-pnpm-turborepo.md)).

| Pasta                                                      | O que é                                                                                             |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| [apps/api/](apps/api/)                                     | API, WebSocket e integração MQTT                                                                    |
| [apps/agente/](apps/agente/)                               | App do agente: Android (APK) e web em `/app`                                                        |
| [apps/console/](apps/console/)                             | Console web em `/console`: operação, análise, administração e painel de parede                      |
| [packages/](packages/)                                     | `contrato` (schemas e endpoints), `cliente-api` (cliente tipado) e `config` (tsconfig e ESLint)     |
| [design-system/](design-system/)                           | Base Nuvem: tokens, fontes, componentes do console e o protótipo de referência                      |
| [e2e/](e2e/)                                               | Testes de ponta a ponta (Playwright), com o teste publicando como o terminal                        |
| [firmware/](firmware/)                                     | Firmware do terminal (ESP32) , para a placa e para o simulador Wokwi                                |
| [infra/](infra/)                                           | Docker Compose do notebook (PostgreSQL, broker Mosquitto privado com ACL/TLS), backup e restauração |
| `compose.yaml`, [apps/api/Dockerfile](apps/api/Dockerfile) | Piloto no servidor: banco, broker e a imagem da API com o console e o app web                       |
| [docs/](docs/)                                             | Operação, APK, testes de aceite e decisões de arquitetura                                           |

## Subir tudo no notebook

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
pnpm --filter @botoeira/api dev         # API em http://localhost:3000

# 3. Console e app web (outro terminal)
pnpm build                              # gera apps/console/dist e apps/agente/dist, servidos pelo backend
```

- Console: **http://localhost:3000/console** (`admin@demo.local`, `gestor@demo.local` ou um líder).
- App do agente: **http://localhost:3000/app**. No celular (mesmo Wi-Fi), use
  **http://IP-DO-NOTEBOOK:3000/app** ou o APK ([docs/apk.md](docs/apk.md)).
- Administrador inicial: `ADMIN_EMAIL` / `ADMIN_SENHA` do `apps/api/.env`.
- No primeiro acesso, o app e o console abrem um tutorial guiado; para rever, "Rever tutorial".

**Testar sem o terminal:** `pnpm --filter @botoeira/api simular:chamado limpeza` (ou `emergencia`,
`ar_ligar`, `ti`...). **Com o terminal:** rode o firmware no Wokwi ou na placa. Ele publica no mesmo
broker e na mesma raiz de tópicos.

Fora do `APP_ENV=local`, o backend recusa subir com segredos de exemplo, CORS aberto, broker público
ou autocadastro sem domínio. O piloto no servidor está em [docs/operacao.md](docs/operacao.md).

## Testes

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm build   # inclui isolamento por área (T02, T08, T10); precisa do PostgreSQL do passo 1
cd firmware && pio test -e native && python3 tools/verificar_arquitetura.py

pnpm e2e:broker && pnpm test:e2e   # ponta a ponta (Playwright), com o broker só do teste
```

Com o banco em outra porta: `TEST_DATABASE_URL=postgres://botoeira:botoeira@localhost:5433/botoeira_teste pnpm test`.
Os testes apagam o banco antes de rodar e, por isso, recusam qualquer banco cujo nome não termine
em `_teste`. O CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) roda tudo isso em cada push
e PR.

Os cenários de aceite (T01 a T43) estão em [docs/testes-aceite.md](docs/testes-aceite.md). Entre
eles: o mesmo pedido enviado três vezes vira um chamado só; 12 salas ao mesmo tempo, sem perda nem
duplicação; dois agentes tocando "A caminho" juntos, e só um fica com o chamado; o terminal que
reinicia com um chamado aberto; e o acesso a um chamado de outra área, que dá 404 e vai para a
auditoria.

## Resultados

- **599 testes automáticos**, todos passando no CI de 8/12/2026: 435 do servidor, 63 das
  interfaces (app, console e cliente da API), 17 de ponta a ponta e 84 do firmware.
- **Latência em bancada** (servidor e broker locais, sem Wi-Fi nem push): o servidor levou o
  chamado ao app do agente em 3,6 ms no p95 com uma sala, e em 46,7 ms com 12 salas ao mesmo tempo,
  porque processa uma mensagem por vez. A meta do Hub é de 3 s do toque ao celular.
- **Reenvio:** com cada pedido publicado três vezes, 360 mensagens viraram 120 chamados com o
  identificador estável. Sem ele, seriam 360.
- **Protótipo físico:** a eletrônica foi montada na caixa impressa em 3D em 8/12/2026.

Ainda não houve medição em campo, com o Wi-Fi do Hub, o broker remoto e o push nos aparelhos reais.

## Documentação

- [docs/operacao.md](docs/operacao.md): configurar, rodar, broker privado, backup e recuperação, problemas comuns
- [docs/apk.md](docs/apk.md): gerar o APK e ativar as notificações push
- [docs/testes-aceite.md](docs/testes-aceite.md): testes T01 a T43 (automáticos e manuais) e os fluxos de ponta a ponta
- [docs/propostas/produto-e-ux.md](docs/propostas/produto-e-ux.md): a visão de produto
- [docs/adr/](docs/adr/README.md): decisões de arquitetura (índice)
- [firmware/README.md](firmware/README.md): pinos, builds, simulação e gravação na placa
- [CONTRIBUTING.md](CONTRIBUTING.md): como contribuir (PRs para a `dev`, commits em português)

## Equipe

Projeto desenvolvido no Instituto de Informática da Universidade Federal de Goiás (UFG) para o Hub
Goiás.

- Victor Gabriel Ribeiro Jacome
- Bruno Moreira Lavalli Calura
- João Pedro de Castro Gomes Fernandes
- Lucas Fabricio Ozorio
- Wagner Victor Alves de Menezes
