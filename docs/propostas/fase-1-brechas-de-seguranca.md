# Fase 1 — Brechas de segurança e operação

**Objetivo:** fechar falhas de segurança e de estabilidade sem mudar o que o sistema faz para quem
usa. **Esforço:** 2 a 3 dias. **Decisão D1:** o autocadastro fica como está, para a demonstração
(veja 1.2).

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

| Configuração   | Recusada quando                                                                                                                           |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `JWT_SEGREDO`  | igual ao valor do `.env.example`                                                                                                          |
| `ADMIN_SENHA`  | igual ao valor do `.env.example`                                                                                                          |
| `CORS_ORIGENS` | `*`, ou alguma origem que não comece com `https://`                                                                                       |
| `MQTT_URL`     | vazia, não começa com `mqtts://` ou aponta para um broker público conhecido (`broker.hivemq.com`, `test.mosquitto.org`, `broker.emqx.io`) |
| Autocadastro   | ligado sem `CADASTRO_DOMINIOS` (veja 1.2)                                                                                                 |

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

**Decisão (D1): o autocadastro fica como está, para a demonstração.**

- No `local`, nada muda: a pessoa cria a conta e escolhe a área no primeiro acesso.
- Fora do `local`, a 1.1 recusa subir com o autocadastro ligado sem `CADASTRO_DOMINIOS`. Assim, a
  configuração da demonstração não vai ao piloto por esquecimento.
- Antes do piloto, o grupo volta a esta decisão. As opções continuam valendo: remover, aprovação do
  administrador para todos, ou aprovação só para Segurança e Gestão, o meio-termo sugerido pelo
  autor.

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

**Proposta**, sem banco e sem plugin:

- comparar a **rota** (`req.routeOptions.url`) e o método, e não a URL. Assim, `/auth/login?x=1`
  também conta;
- trocar os `Map`s por uma janela por chave com limpeza periódica das chaves vencidas, que acaba com
  o crescimento sem limite;
- continuar contando **só os logins errados**, como hoje;
- `TRUST_PROXY` vira uma variável, vazia por padrão (o Fastify ignora o `X-Forwarded-For`). Quando
  houver um proxy reverso na frente, ela recebe **o endereço do proxy** (IP ou faixa), e o Fastify
  só acredita no cabeçalho quando a requisição vem dele;
- fazer o incremento de `tentativas_falhas` num comando atômico
  (`SET tentativas_falhas = tentativas_falhas + 1 … RETURNING`).

**Por que não guardar no banco:** com uma instância só, como no piloto, a contagem na memória basta.
O autor tem razão que guardar no banco só faz sentido com mais de uma instância (Fase 4). A contagem
zera quando o backend reinicia, mas o bloqueio por usuário, que é o que protege cada conta, já fica
no banco.

**Por que não o `@fastify/rate-limit`:** o plugin conta todas as requisições da rota, e não tem
opção para contar só as falhas (conferido no README da versão 11.3.0). Com ele, uma sala de
treinamento cheia, fazendo login ao mesmo tempo atrás do mesmo IP, seria bloqueada mesmo acertando
a senha. O contador atual já conta só as falhas e precisa apenas das correções acima.

**Por que o endereço do proxy, e não só ligar ou desligar:** a API vai ter HTTPS com proxy reverso
(3.10). Com o `trustProxy` desligado, todas as requisições chegam com o IP do proxy, e o Hub inteiro
divide um único limite: 20 erros de qualquer pessoa bloqueiam o login de todos por um minuto. Com
ele ligado para qualquer origem, o IP volta a poder ser forjado. Informar o endereço do proxy
resolve os dois casos.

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

| Problema                                                                      | Onde                                                                        | Proposta                                                     |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Um id que não é UUID nas rotas `PATCH /admin/*/:id` vira erro 500 no Postgres | rotas de usuários, áreas e salas                                            | Validar o id e responder 404                                 |
| `/auth/logout` não exige login e apaga qualquer token de push informado       | [autenticacao/rotas.ts:57](../../backend/src/modulos/autenticacao/rotas.ts) | Só apagar o token de push do usuário dono da sessão revogada |
| `/saude` é público e informa quantas conexões estão abertas                   | [criarApp.ts:128](../../backend/src/app/criarApp.ts)                        | Deixar só `ok`, `banco` e `mqtt`                             |
| Código que nunca executa (`else if (p.vibracao)`)                             | [useTempoReal.ts:27](../../frontend/src/tempo-real/useTempoReal.ts)         | Remover                                                      |

---

## Pronto quando

- Cada item tem o seu teste, e o CI está verde.
- O backend se recusa a subir fora do `local` com a configuração de exemplo.
- No `local`, o sistema continua igual, com o autocadastro funcionando.
