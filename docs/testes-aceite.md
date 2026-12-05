# Testes de aceite (seção 12 da especificação)

Automáticos: `pnpm test` (precisa do PostgreSQL do Docker). Arquivo: [apps/api/tests/integration/aceite.test.ts](../apps/api/tests/integration/aceite.test.ts).

| ID  | Cenário                                  | Como é verificado                                                                                                                  | Situação                 |
| --- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| T01 | Chamado normal `ar_ligar`                | Automático (fila da Segurança, push, respostas `a_caminho`/`concluido` publicadas) + manual com a botoeira no Wokwi                | ✅ automático            |
| T02 | Isolamento: `limpeza` só para a Limpeza  | Automático (lista e push) + validado de ponta a ponta pelo WebSocket                                                               | ✅ automático            |
| T03 | Reenvio da botoeira                      | Automático (3 tentativas → 1 chamado, tentativa 3)                                                                                 | ✅ automático            |
| T04 | Cancelamento pela sala                   | Automático                                                                                                                         | ✅ automático            |
| T05 | Emergência                               | Automático (Segurança + Gestão, push de emergência). **Manual:** alerta com o app fechado, em 2 aparelhos                          | ✅ backend / ⏳ aparelho |
| T06 | Botoeira desligada (Last Will)           | Automático (status `offline` no painel) + manual: parar a simulação no Wokwi                                                       | ✅ automático            |
| T07 | Backend reinicia com chamado aberto      | Automático (persistência). O `ocioso` retido marca o chamado, sem cancelar (T15)                                                   | ✅ automático            |
| T08 | Abrir chamado de outra área por ID       | Automático (404 + registro em `auditoria_acessos`)                                                                                 | ✅ automático            |
| T09 | Código desconhecido → Triagem            | Automático (Triagem + aviso à Gestão)                                                                                              | ✅ automático            |
| T10 | Ação em chamado de outra área            | Automático (negado, nada publicado na botoeira, auditoria)                                                                         | ✅ automático            |
| T11 | Dois agentes tocam "A caminho" juntos    | Automático (um 200, outro 409 "Em atendimento por…")                                                                               | ✅ automático            |
| T12 | Usuário desativado / logout              | Automático (token e refresh recusados, push removido; WebSocket derrubado pelo servidor)                                           | ✅ automático            |
| T13 | Botoeira assina a resposta de outra sala | **Manual** com o broker privado (`--profile broker`): `mosquitto_sub -u sala-03 -P ... -t 'RAIZ/sala-04/resposta'` deve ser negado | ⏳ piloto                |
| T14 | Várias botoeiras ao mesmo tempo          | Automático (12 salas, cada mensagem 2x, sem perda nem duplicação)                                                                  | ✅ automático            |

## Ciclo de vida do chamado (Fase 2, [ADR-0002](adr/0002-ciclo-de-vida-do-chamado.md))

O sistema nunca encerra um chamado sozinho: marca, avisa e deixa uma pessoa decidir.

| ID   | Cenário                                                | Como é verificado                                                                                                                                                                                                         | Situação      |
| ---- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| T15  | A botoeira reinicia e volta `ocioso` (retido ou não)   | Automático: o chamado continua aberto e marcado "botoeira não acompanha mais", a Gestão é avisada (emergência também por push) e "A caminho" não publica na botoeira                                                      | ✅ automático |
| T15b | A botoeira retoma o chamado (reenvio com o mesmo id)   | Automático: a marcação sai, não duplica, e ela volta a receber a resposta                                                                                                                                                 | ✅ automático |
| T16  | Sala `aguardando` sem chamado no sistema               | Automático: aviso único à Gestão (WebSocket e push) depois de `SALA_SEM_CHAMADO_MINUTOS`, e um novo aviso a cada episódio                                                                                                 | ✅ automático |
| T17  | Pedido novo com outro aberto                           | Automático: os dois valem, o anterior fica marcado e só o novo recebe a resposta                                                                                                                                          | ✅ automático |
| T18  | Transferir uma emergência                              | Automático: a Gestão continua no chamado (também quando quem transfere é agente da Gestão), e só o destino recebe o push                                                                                                  | ✅ automático |
| T19  | A botoeira não soube do fim (resposta perdida)         | Automático: o reenvio de um chamado concluído, mesmo horas depois, não abre outro e a botoeira recebe `concluido`; o de um cancelado não abre outro; a botoeira em `a_caminho` com o chamado concluído recebe `concluido` | ✅ automático |
| T20  | "A caminho" ao mesmo tempo que um chamado novo da sala | Automático: a ação espera a trava da sala, e a botoeira não recebe a resposta do chamado anterior                                                                                                                         | ✅ automático |
| —    | Ordem das mensagens de uma sala                        | Automático: `ocioso` + `cancelamento` e `ocioso` + chamado novo são tratados na ordem publicada (os dois falham sem a fila por sala)                                                                                      | ✅ automático |
| —    | Reinício real da botoeira                              | **Manual no Wokwi** (firmware da `dev`): pedir limpeza, reiniciar com CIMA+BAIXO por 5 s e conferir que a tela volta em "Aguardando" e o chamado não duplica                                                              | ⏳ firmware   |

## Roteiro manual (secao 12, "Como validar o isolamento")

1. `pnpm --filter @botoeira/api seed:demo` cria um agente por área e um gestor (senha `Demo@2026`).
2. Envie um chamado de cada tipo: `pnpm --filter @botoeira/api simular:chamado ar_ligar`, `apoio`, `manut_luz`, `limpeza`, `ti`, `emergencia`, `item_novo`.
3. Entre com cada usuário (um aparelho ou navegador por usuário) e confira lista, push e tempo real. Cada um vê só a própria área, e o gestor vê todas.
4. Com o token de um agente, tente abrir ou agir em chamado de outra área: tudo responde 404 e aparece em `auditoria_acessos`.
5. Registre o resultado no relatório de aceite.

### Roteiro manual da Fase 2 (sem a botoeira)

1. Com o backend rodando, `pnpm --filter @botoeira/api simular:chamado limpeza` e abra o chamado no app.
2. Publique `ocioso` no estado da sala (`mosquitto_pub -t 'RAIZ/sala-03/estado' -m ocioso -r`): o cartão ganha o selo "Botoeira não acompanha mais", o detalhe explica o que fazer e a linha do tempo mostra "(a botoeira voltou à tela inicial ...)".
3. Publique de novo o mesmo JSON do chamado com `"tentativa": 4`: o selo sai e a linha do tempo mostra "Botoeira voltou a acompanhar".
