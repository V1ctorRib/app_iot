# Fase 1 — Brechas de segurança e operação

**Objetivo:** fechar falhas de segurança e de estabilidade sem mudar o que o sistema faz para quem
usa. **Esforço:** 2 a 3 dias. **Depende de:** decisão D1 (autocadastro).

Cada item entra com um teste.

---

## 1.1 Configuração insegura recusada fora do ambiente local

**Problema:** o backend sobe normalmente com valores que só servem para desenvolvimento:

- o `JWT_SEGREDO` e o `ADMIN_SENHA` copiados do `.env.example`;
- `CORS_ORIGENS=*`;
- `MQTT_URL` apontando para o broker público (`broker.hivemq.com`).

Basta esquecer um `.env` de desenvolvimento no servidor do piloto para o sistema ir ao ar inseguro,
sem nenhum aviso.

**Proposta:** uma variável `APP_ENV` (`local`, `piloto`, `producao`), com `local` como padrão,
para o PoC continuar funcionando como hoje. Fora do `local`, o backend se recusa a subir e lista o
que está errado se:

| Configuração | Recusada quando |
|---|---|
| `JWT_SEGREDO` | igual ao valor do `.env.example` |
| `ADMIN_SENHA` | igual ao valor do `.env.example` |
| `CORS_ORIGENS` | `*` |
| `MQTT_URL` | não começa com `mqtts://` ou aponta para um broker público conhecido |
| Autocadastro | ligado sem `CADASTRO_DOMINIOS` (veja 1.2) |

**Por quê:** o mesmo padrão funciona no smart-soccer-hub. O valor padrão vale quando ninguém
configura a variável, então esquecer de configurar nunca libera nada.

## 1.2 Autocadastro

**Problema:** o autocadastro vem **ligado por padrão**. Em
[criarApp.ts:102](../../backend/src/app/criarApp.ts), `CADASTRO_ABERTO` vazio conta como ligado, e
`CADASTRO_DOMINIOS` vem vazio no `.env.example`. Qualquer pessoa que alcance o servidor pode:

1. criar uma conta ([autenticacao/rotas.ts:72](../../backend/src/modulos/autenticacao/rotas.ts));
2. escolher a própria área no primeiro acesso, inclusive Segurança ou Gestão
   ([autenticacao/rotas.ts:92](../../backend/src/modulos/autenticacao/rotas.ts));
3. a partir daí, receber as emergências, os nomes das salas e os push dessa área.

Isso esvazia o isolamento por área, que é o requisito central. A Gestão recebe um aviso, mas só
depois que a pessoa já tem acesso. A especificação, além disso, não prevê autocadastro: quem cria
usuários é o administrador (RF10 e seção 8).

**Opções (decisão D1):**

- **A) Remover o autocadastro.** O administrador cria todas as contas, como na especificação.
- **B) Manter, com aprovação** (recomendada, se o grupo quiser facilitar a entrada de pessoas).
  - A pessoa cria a conta e indica a área em que trabalha, mas a conta fica **pendente**: entra no
    app, mas não vê nenhum chamado.
  - O administrador aprova na aba Cadastros, e só então a área passa a valer.
  - O autocadastro fica desligado por padrão e, fora do `local`, só liga com `CADASTRO_DOMINIOS`
    preenchido.

**Teste:** uma conta criada pelo app não recebe chamado nem push até ser aprovada.

## 1.3 Limite de tentativas de login

**Problema:** o limite por IP (20 logins errados por minuto, 10 cadastros por hora) pode ser
contornado, e a contagem fica na memória do processo
([autenticacao/rotas.ts:24](../../backend/src/modulos/autenticacao/rotas.ts)):

- **A checagem compara a URL exata** (`req.url === '/auth/login'`, linha 31). Basta chamar
  `/auth/login?x=1` para a requisição escapar da checagem e da contagem de falhas.
- **O IP pode ser forjado.** Com `trustProxy: true`
  ([criarApp.ts:56](../../backend/src/app/criarApp.ts)), o IP vem do cabeçalho
  `X-Forwarded-For`, que qualquer um forja quando não há proxy na frente.
- **A contagem fica em `Map`s na memória:** nunca é limpa, cresce sem limite e zera quando o
  backend reinicia.
- **O contador por usuário tem uma corrida:** duas tentativas erradas ao mesmo tempo podem contar
  como uma.

O bloqueio por usuário (5 erros bloqueiam por 15 minutos) continua funcionando, por isso o risco é
moderado.

**Proposta:**

- comparar a **rota** (`req.routeOptions.url`), e não a URL;
- `TRUST_PROXY` vira uma variável, desligada por padrão, e só é ligada quando houver proxy de verdade
  na frente;
- guardar a contagem **no banco**, numa tabela de tentativas com um único comando que soma e
  confere o limite ao mesmo tempo, e limpar as linhas antigas. É o padrão da cota do chat do
  smart-soccer-hub;
- fazer o incremento de `tentativas_falhas` num comando atômico.

**Por quê guardar no banco:** no futuro, com mais de uma instância do backend, a contagem na memória
seria por instância. No banco, ela é uma só e sobrevive aos reinícios.

## 1.4 O processo não pode cair por causa de um aviso

**Problema:** o aviso de botoeira offline envia o push sem tratar o erro (`void
this.push.paraGestao(...)` sem `.catch`, em
[salas/servico.ts:77](../../backend/src/modulos/salas/servico.ts)). Se o banco falhar nessa hora, o
Node.js trata a rejeição não tratada como erro fatal e **o backend inteiro cai**, levando junto o
WebSocket, a integração com o MQTT e os chamados em andamento.

**Proposta:**

- adicionar o `.catch` que falta, com log;
- registrar um tratamento global de `unhandledRejection` no `main.ts`, que só faz log, como rede de
  segurança para casos parecidos no futuro.

## 1.5 Logs sem dados sensíveis

**Problema:**

- o Fastify registra as requisições com a configuração padrão do pino, que não esconde campos
  sensíveis se algum dia eles forem registrados;
- o e-mail do administrador vai para o log na primeira subida
  ([main.ts:24](../../backend/src/main.ts)).

**Proposta:**

- configurar o `redact` do pino para `authorization`, `senha`, `tokenRenovacao`, `tokenAcesso` e
  `token`;
- registrar a rota (`/chamados/:id`), e não a URL com o valor;
- tirar o e-mail do log de criação do administrador.

**Por quê:** a especificação pede logs estruturados e cuidado com a LGPD. O smart-soccer-hub segue
a mesma regra: logs sem segredo e sem dado pessoal.

## 1.6 Ajustes pequenos

| Problema | Onde | Proposta |
|---|---|---|
| Um id que não é UUID nas rotas `PATCH /admin/*/:id` vira erro 500 no Postgres | rotas de usuários, áreas e salas | Validar o id e responder 404 |
| `/auth/logout` não exige login e apaga qualquer token de push informado | [autenticacao/rotas.ts:57](../../backend/src/modulos/autenticacao/rotas.ts) | Só apagar o token de push do usuário dono da sessão revogada |
| `/saude` é público e informa quantas conexões estão abertas | [criarApp.ts:128](../../backend/src/app/criarApp.ts) | Deixar só `ok`, `banco` e `mqtt` |
| Código que nunca executa (`else if (p.vibracao)`) | [useTempoReal.ts:27](../../frontend/src/tempo-real/useTempoReal.ts) | Remover |

---

## Pronto quando

- Cada item tem o seu teste, e o CI está verde.
- O backend se recusa a subir fora do `local` com a configuração de exemplo.
- Uma conta autocadastrada não vê nenhum chamado sem aprovação, ou não existe, conforme a D1.
