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
| T16  | Sala `aguardando` sem chamado no sistema               | Automático: aviso único à Gestão (WebSocket e push) depois do tempo de "Sala sem chamado" (Configurações, padrão 2 min), e um novo aviso a cada episódio                                                                  | ✅ automático |
| T17  | Pedido novo com outro aberto                           | Automático: os dois valem, o anterior fica marcado e só o novo recebe a resposta                                                                                                                                          | ✅ automático |
| T18  | Transferir uma emergência                              | Automático: a Gestão continua no chamado (também quando quem transfere é agente da Gestão), e só o destino recebe o push                                                                                                  | ✅ automático |
| T19  | A botoeira não soube do fim (resposta perdida)         | Automático: o reenvio de um chamado concluído, mesmo horas depois, não abre outro e a botoeira recebe `concluido`; o de um cancelado não abre outro; a botoeira em `a_caminho` com o chamado concluído recebe `concluido` | ✅ automático |
| T20  | "A caminho" ao mesmo tempo que um chamado novo da sala | Automático: a ação espera a trava da sala, e a botoeira não recebe a resposta do chamado anterior                                                                                                                         | ✅ automático |
| —    | Ordem das mensagens de uma sala                        | Automático: `ocioso` + `cancelamento` e `ocioso` + chamado novo são tratados na ordem publicada (os dois falham sem a fila por sala)                                                                                      | ✅ automático |
| —    | Reinício real da botoeira                              | **Manual no Wokwi** (firmware da `dev`): pedir limpeza, reiniciar apertando o clique do joystick e segurando a alavanca para baixo por 5 s e conferir que a tela volta em "Aguardando" e o chamado não duplica            | ⏳ firmware   |

## Plataforma nova (permissões, console, avisos e análise)

Desenho em [plataforma-nova-backend.md](propostas/plataforma-nova-backend.md) e nas ADRs
[0005](adr/0005-permissoes-por-capacidade.md), [0007](adr/0007-avisos-escalonamento-e-agendador.md) e
[0008](adr/0008-achados-por-regras.md). Todos em `apps/api/tests/integration/`; o tempo é controlado
por um relógio falso, e o agendador roda as tarefas sob demanda.

| ID        | Cenário                        | Como é verificado                                                                                                                     | Arquivo                                                  |
| --------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| T21       | Permissão de cada endpoint     | Para todo endpoint do registro do contrato: sem token 401, sem a permissão 403                                                        | `permissoes.test.ts`                                     |
| T22       | Isolamento nas rotas novas     | Líder e agente fora da área recebem 404 e o acesso vai para `auditoria_acessos`; listas, análise, achados, WebSocket e push no escopo | `operacao.test.ts`, `analise.test.ts`, `achados.test.ts` |
| T23       | Painel de parede               | Entra por código de uso único, nunca recebe um nome, e recebe 403 fora do `/painel`                                                   | `operacao.test.ts`                                       |
| T24       | Sessões                        | Lista dos aparelhos, encerrar uma ou todas as outras derruba o token na hora; senhas erradas bloqueiam e o desbloqueio é auditado     | `sessoes.test.ts`                                        |
| T25       | Aprovação do cadastro          | O questionário pede a área; o líder dela aprova ou recusa (recusar encerra as sessões); com a política automática a área vale na hora | `cadastro.test.ts`                                       |
| T26       | Pessoas                        | Convite, redefinição de senha, desbloqueio, desativação e ações em lote, cada uma com o seu registro                                  | `pessoas.test.ts`                                        |
| T27       | Auditoria na mesma transação   | Toda mudança administrativa grava o antes e o depois; sem registro, a mudança não acontece; ninguém edita nem apaga a auditoria       | `auditoria.test.ts`                                      |
| T28       | Configurações e desfazer       | O valor é validado pelo contrato; desfazer cria uma entrada nova e recusa o que já foi desfeito ou mudou depois (409)                 | `configuracoes.test.ts`                                  |
| T29       | Turnos e destinatários do push | O push vai para quem está em serviço na área; sem ninguém em serviço, para todos da área                                              | `turnos.test.ts`                                         |
| T30       | Fora do expediente             | Só a emergência avisa fora do horário configurado                                                                                     | `turnos.test.ts`                                         |
| T31       | Metas e escalonamento          | A meta é gravada no chamado; cada etapa avisa uma vez, e o escalonamento nunca muda status nem áreas                                  | `escalonamento.test.ts`                                  |
| T32       | Avisos                         | Persistidos, um por chave enquanto aberto (soma ocorrências), resolvidos por pessoa ou quando a condição volta ao normal              | `avisos.test.ts`                                         |
| T33       | Botoeira e salas               | Eventos da botoeira (online, offline, reinício), cadastro de sala com andar e bloco                                                   | `botoeiras.test.ts`                                      |
| T34       | Rotas por sala e simulador     | A exceção da sala vence a rota geral, e o simulador usa a mesma função da produção                                                    | `rotas.test.ts`                                          |
| T35 a T37 | Análise                        | Números exatos sobre um histórico fixo: visão geral, quando e capacidade, onde e por quê                                              | `analise.test.ts`                                        |
| T38a a g  | Achados                        | Uma regra por teste: limite mínimo, frase exata, atualiza o mesmo achado e fecha quando o caso some                                   | `achados.test.ts`                                        |
| T39       | Agendador                      | Trava entre instâncias (`pg_try_advisory_lock`), registro de cada execução, e um erro não derruba o processo                          | `agendador.test.ts`                                      |
| T40       | Retenção                       | Apaga em lotes o que passou do prazo; a auditoria só sai se a configuração mandar                                                     | `retencao.test.ts`                                       |
| T41       | Saúde                          | Broker, banco, tempo real, push e botoeiras, com os incidentes                                                                        | `saude.test.ts`                                          |
| T42       | Chamados                       | Observação e etiquetas ao concluir, motivo ao transferir, meus chamados, mesma sala, histórico, exportação e filtros salvos           | `chamados.test.ts`                                       |
| T43       | Tutorial guiado                | O servidor lembra, por pessoa, quem viu ou pulou cada tutorial e em qual versão; só aceita os tutoriais que existem                   | `tutoriais.test.ts`                                      |

## De ponta a ponta (Playwright, `e2e/`)

O teste faz o papel da botoeira: publica no broker o JSON do firmware e confere as respostas que o
backend manda de volta. O app e o console são os builds web servidos pela própria API.

```bash
pnpm e2e:broker        # Mosquitto só do teste, na porta 18830 (e2e/compose.yaml)
pnpm test:e2e          # build de tudo, banco botoeira_e2e_teste recriado, API na porta 3100
# Postgres em outra porta: E2E_DATABASE_URL=postgres://botoeira:botoeira@localhost:5432/botoeira_e2e_teste
```

| Fluxo                                                                                                                                     | Spec                       |
| ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| A botoeira chama, a Limpeza vê na hora (WebSocket), vai, conclui com etiqueta e observação, e a botoeira recebe `a_caminho` e `concluido` | `agente.spec.ts`           |
| Outra área não vê o chamado: nem na fila, nem pelo endereço (tela "Chamado não encontrado"), nem pela API (404)                           | `agente.spec.ts`           |
| Transferir com motivo: a Limpeza perde o acesso na hora e a Manutenção passa a ver                                                        | `agente.spec.ts`           |
| Emergência: o alarme abre sozinho na Segurança, e "Estou indo" assume e responde à botoeira                                               | `emergencia.spec.ts`       |
| Autocadastro no app, aprovação pela líder da área no console, e a pessoa chega na fila                                                    | `cadastro.spec.ts`         |
| O Agora do console mostra o chamado na hora                                                                                               | `console.spec.ts`          |
| Mudar a meta da Limpeza e desfazer pela auditoria, com o motivo                                                                           | `console.spec.ts`          |
| Painel de parede pareado por código, sem nenhum nome na tela                                                                              | `console.spec.ts`          |
| Pedido sem rota vira aviso, resolvido pelo console                                                                                        | `console.spec.ts`          |
| Achados do histórico na análise e exportação CSV do histórico                                                                             | `console.spec.ts`          |
| `/`, `/app` e `/console` servidos pela API; fontes e cores dos tokens da Base Nuvem                                                       | `web.spec.ts`              |
| Tutorial do app: abre no primeiro acesso, Pular fica lembrado, Rever no Perfil; o agente não vê os passos da gestão                       | `agente-tutorial.spec.ts`  |
| Tutorial do console: Esc pula e fica lembrado, Rever no menu, o ? explica só a tela; o líder não vê a administração                       | `console-tutorial.spec.ts` |

O alarme com o celular bloqueado e o push continuam manuais (T05), porque só existem no APK.

## Roteiro manual (secao 12, "Como validar o isolamento")

1. `pnpm --filter @botoeira/api seed:demo` cria um agente por área, líderes, gestor, administrador e o painel (senha `Demo@2026`), com 4 semanas de histórico.
2. Envie um chamado de cada tipo: `pnpm --filter @botoeira/api simular:chamado ar_ligar`, `apoio`, `manut_luz`, `limpeza`, `ti`, `emergencia`, `item_novo`.
3. Entre com cada usuário (um aparelho ou navegador por usuário) e confira lista, push e tempo real. Cada um vê só a própria área, e o gestor vê todas.
4. Com o token de um agente, tente abrir ou agir em chamado de outra área: tudo responde 404 e aparece em `auditoria_acessos`.
5. Registre o resultado no relatório de aceite.

### Roteiro manual da Fase 2 (sem a botoeira)

1. Com o backend rodando, `pnpm --filter @botoeira/api simular:chamado limpeza` e abra o chamado no app.
2. Publique `ocioso` no estado da sala (`mosquitto_pub -t 'RAIZ/sala-03/estado' -m ocioso -r`): o cartão ganha o selo "Botoeira não acompanha mais", o detalhe explica o que fazer e a linha do tempo mostra "(a botoeira voltou à tela inicial ...)".
3. Publique de novo o mesmo JSON do chamado com `"tentativa": 4`: o selo sai e a linha do tempo mostra "Botoeira voltou a acompanhar".
