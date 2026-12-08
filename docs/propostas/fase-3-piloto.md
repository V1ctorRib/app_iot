# Fase 3 — Pronto para o piloto

**Objetivo:** fechar o que a especificação exige antes do piloto no Hub.
**Esforço:** 1 a 2 semanas, em paralelo com a montagem da botoeira física.
**Depende de:** decisões D7, D8, D10, D11 e D12, e da chegada do hardware para os testes finais.
Os itens 3.5 (E2E) e 3.6 (OpenAPI) ficaram aqui, como o autor sugeriu: são boas práticas, mas não
bloqueiam as Fases 0 a 2.

---

## 3.1 Tópico de chamados por sala

**Problema:** a especificação promete que _"uma botoeira roubada ou clonada não pode … se passar"_
por outras salas (seção 8). Com o contrato atual, essa promessa não se cumpre:

- todas as botoeiras publicam no mesmo tópico `<raiz>/chamados`, e a sala vem **dentro do JSON**;
- a ACL do broker permite que qualquer botoeira publique nesse tópico, e não tem como olhar o
  conteúdo da mensagem;
- a botoeira da sala-03 pode publicar `"sala": "sala-07"`, e o backend não tem como perceber,
  porque o Mosquitto não informa quem publicou.

O ADR 0001 já registra essa limitação.

**Proposta (decisão D7):**

- O tópico passa a ser `<raiz>/<sala>/chamados`.
- A ACL ganha a regra `pattern write <raiz>/%u/chamados`, e cada botoeira só consegue publicar no
  tópico da própria sala.
- O backend confere que a sala do JSON é a mesma do tópico e descarta a mensagem se não for.

**Transição sem quebrar nada:**

1. O backend passa a assinar os dois tópicos.
2. O firmware é atualizado: a mudança é só o nome do tópico.
3. A permissão de escrita no tópico antigo sai da ACL.

**Teste:** além do T13 (assinar o tópico de resposta de outra sala é negado), um **T13b**:
publicar um chamado em nome de outra sala é negado pelo broker.

## 3.2 Mudanças obrigatórias no firmware para o piloto

As mudanças da seção 10 da especificação, que dependem do autor:

| Mudança | O que é                                                                              | Situação na especificação |
| ------- | ------------------------------------------------------------------------------------ | ------------------------- |
| F1      | Broker privado com TLS (8883), certificado da autoridade e usuário próprio           | Obrigatória               |
| F2      | Raiz de tópicos privada                                                              | Obrigatória               |
| F3      | Configuração por botoeira (sala, Wi-Fi, credenciais) fora do código e do repositório | Obrigatória               |
| F6      | Tirar o canal 6 fixo do Wi-Fi                                                        | Obrigatória               |
| F7      | Conferir a pinagem com a montagem física                                             | Obrigatória               |
| F4      | Resposta em JSON com o id do chamado                                                 | Recomendada (decisão D8)  |
| F5      | Texto neutro ("Equipe a caminho!") ou a área que respondeu                           | Recomendada               |

**Sobre a F4:** com a resposta trazendo o id, a botoeira sabe exatamente qual chamado está sendo
respondido, e a regra de responder só ao chamado mais recente deixa de ser necessária. Do lado do
backend:

- uma variável `MQTT_RESPOSTA_FORMATO` (`texto` ou `json`), para a troca acontecer sem quebrar as
  botoeiras antigas;
- o texto simples continua sendo aceito pelo firmware, como a especificação pede.

As mudanças da Fase 2 (a flash e o reenvio) entram no mesmo ciclo de revisão do firmware.

## 3.3 Broker privado no ar

**Situação:** o Mosquitto com TLS e ACL por sala já está pronto em
[infra/mosquitto/](../../infra/mosquitto). Falta:

- ajustar a ACL para o tópico por sala (3.1);
- gerar as credenciais de cada botoeira e do backend;
- trocar a `MQTT_URL` do backend para `mqtts://`, o que a Fase 1 passa a exigir fora do `local`;
- rodar o T13 e o T13b contra o broker real.

## 3.4 Alerta de emergência com o app fechado (RF07)

**Problema:** o RF07 pede tela cheia, som e vibração **contínuos** até alguém reconhecer, inclusive
com o app fechado. O push de emergência já usa um canal próprio no Android, com som de alarme e
vibração longa ([push.ts:61](../../frontend/src/notificacoes/push.ts)). Mesmo assim, com o app
fechado, o som desse canal toca uma vez só, e a tela cheia não é garantida.

**Proposta:**

- **Android:** notificação de tela cheia (_full-screen intent_) com som repetido, que exige um
  módulo nativo e um build de desenvolvimento do Expo (não funciona no Expo Go).
- **iOS (desejável):** alertas críticos dependem de uma autorização especial que precisa ser pedida
  à Apple. Sem ela, o iOS ignora o nível crítico.
- **Teste em pelo menos dois modelos de aparelho,** como a especificação pede na fase F4 do plano
  dela.

**Decisão D9:** quando uma pessoa toca "Estou a caminho", o alerta para em todos os aparelhos ou só
no dela? Recomendamos parar em todos e mostrar quem assumiu.

## 3.5 Teste de ponta a ponta (E2E)

**Proposta:** um teste com Playwright no CI, nos moldes do smart-soccer-hub:

1. `simular:chamado limpeza`;
2. o chamado aparece na fila do app web para o usuário da Limpeza, e não aparece para o da TI;
3. "A caminho" e "Concluir" publicam a resposta no tópico da sala.

**Por quê:** hoje os testes cobrem o backend. Nada testa o app junto com o backend, e é aí que
aparecem os erros de integração.

## 3.6 Tipos da API gerados automaticamente

**Problema:** os tipos da API no app são escritos à mão
([frontend/src/api/tipos.ts](../../frontend/src/api/tipos.ts)). Se uma rota muda no backend e
ninguém atualiza o app, o erro só aparece com o app rodando.

**Proposta:**

- gerar o OpenAPI a partir dos esquemas Zod que o backend já tem (`@fastify/swagger` com
  `fastify-type-provider-zod`);
- gerar os tipos do app a partir dele;
- o CI confere que os tipos gerados estão em dia. É a regra do smart-soccer-hub.

## 3.7 Backup com restauração testada

**Situação:** os scripts [infra/backup.sh](../../infra/backup.sh) e
[infra/restaurar.sh](../../infra/restaurar.sh) existem. A especificação exige _"backup diário do
banco e teste de restauração antes do piloto"_.

**Proposta:**

- agendar o backup diário no servidor do piloto;
- fazer um ensaio de restauração documentado (restaurar num banco separado e conferir a contagem
  de chamados);
- anexar o resultado ao relatório de aceite.

## 3.8 Versão web em produção

**Problema:**

- na web, os tokens ficam no `localStorage` (o ADR 0001 já aponta isso), e não no armazenamento
  seguro que a especificação pede;
- com duas abas abertas, a troca do token de renovação numa aba pode deslogar a outra.

**Opções (decisão D12):**

- **A)** No piloto, a web serve só para gestor e administrador, e os agentes usam o app Android.
- **B)** Migrar a web para um cookie `HttpOnly` e coordenar a renovação entre as abas.

Recomendamos a opção A no piloto e a B depois.

## 3.9 Privacidade (LGPD)

**Decisão D11, com o Hub:** por quanto tempo o histórico de chamados e a auditoria ficam guardados.
Com o prazo definido, uma rotina mensal anonimiza ou apaga o que passou do prazo.

## 3.10 HTTPS da API

**Problema** (apontado pelo autor na revisão): a Fase 3 tratava TLS só para o broker. A API e o
WebSocket também precisam de HTTPS no piloto, porque levam a senha no login e os tokens em todas as
requisições. Além disso, o APK de produção ainda aceita HTTP comum (`usesCleartextTraffic`, ligado
para o PoC em [app.json:53](../../frontend/app.json)).

**Proposta:**

- um proxy reverso (Caddy ou Nginx) com certificado na frente do backend, servindo a API, o
  WebSocket (`wss://`) e a versão web;
- `TRUST_PROXY` com o endereço desse proxy (Fase 1, item 1.3), para o limite de login enxergar o
  IP de cada pessoa;
- `CORS_ORIGENS` só com origens `https://`, o que a 1.1 já exige fora do `local`;
- o `usesCleartextTraffic` desligado no build de produção do APK, mantendo ligado só no perfil de
  desenvolvimento.

---

## Pronto quando

- T01 a T14 passam com a botoeira física no Wi-Fi do Hub (critério da fase F5 da especificação).
- T13 e T13b passam contra o broker privado.
- O alerta de emergência foi testado em dois aparelhos com o app fechado.
- A restauração do backup foi testada e registrada.
- A API responde só em HTTPS, e o APK de produção recusa HTTP comum.
