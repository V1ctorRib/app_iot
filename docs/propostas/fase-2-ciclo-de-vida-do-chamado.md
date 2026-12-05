# Fase 2 — Ciclo de vida do chamado

**Objetivo:** nenhum chamado se perde, e nenhum é encerrado sem que alguém decida.
**Esforço:** 3 a 5 dias no backend, mais 1 a 2 dias no firmware.
**Depende de:** decisões D2 a D6, para revisar com o autor da botoeira.

Esta é a fase mais importante para o piloto. Ela trata de quatro situações que a especificação não
previu por completo, e em que a botoeira e o backend passam a discordar sobre o chamado.

## O princípio

> **Na dúvida, o sistema não encerra um chamado sozinho. Ele avisa e deixa uma pessoa decidir.**

Se a botoeira "esquece" um chamado (porque reiniciou ou porque a sala fez outro pedido), isso não
quer dizer que o problema da sala foi resolvido. O chamado continua valendo. O backend registra
que a botoeira não acompanha mais aquele chamado, e o app mostra isso para quem atende.

## Um mecanismo para três situações: a marcação "botoeira desvinculada"

Em vez de um status novo, a proposta é uma **marcação** no chamado:

- uma coluna nova `botoeira_desvinculada_em`;
- um evento `botoeira_desvinculada` no histórico, com o motivo: `reinicio` ou `pedido_novo`.

**Por que marcação, e não status novo:**

- **O status diz em que pé está o atendimento** (aguardando, a caminho, atendido, cancelado). Saber
  se a botoeira ainda acompanha o chamado é outra informação. Um chamado pode estar "a caminho"
  _e_ com a botoeira desvinculada. Com um status novo, a informação "alguém já está indo" se
  perderia.
- **Um status novo mexeria em muitos lugares:** a restrição da tabela, o índice que evita chamado
  duplicado, a lista de status abertos, as abas do app e os relatórios. A marcação é uma coluna e
  um selo na tela.

**O que a marcação faz:**

- O cartão e o detalhe do chamado mostram um selo: _"A botoeira da sala não acompanha mais este
  pedido. Ele continua valendo, mas a tela da sala não vai atualizar."_
- A Gestão recebe um aviso no app. Se for emergência, também recebe push.
- O backend **não manda resposta para a botoeira** sobre um chamado desvinculado, porque a botoeira
  aplicaria a resposta a outro pedido.
- O agente atende normalmente e conclui pelo app.
- Se a botoeira voltar a enviar o mesmo chamado (o mesmo id), a marcação sai: a botoeira voltou a
  acompanhar o pedido.
- **Se o backend marcar por engano, o único efeito é um selo a mais na tela.** Nenhum chamado se
  perde.

---

## 2.0 Pré-requisito: processar em ordem as mensagens de cada sala

**Problema:** o backend começa a tratar cada mensagem MQTT assim que ela chega, sem esperar a
anterior terminar ([cliente.ts:67](../../backend/src/integracoes/mqtt/cliente.ts)). Os chamados
passam por uma fila (`emSerie`), mas as mensagens de `estado` e `status` não passam.

Quando a sala cancela, a botoeira publica o `cancelamento` e logo em seguida o estado `ocioso`. Sem
ordem garantida, o backend pode tratar o `ocioso` primeiro, ver o chamado ainda aberto e marcá-lo
como desvinculado por engano.

**Proposta:** uma fila por sala no backend. Todas as mensagens da mesma sala (chamado,
cancelamento, status e estado) são tratadas na ordem em que chegaram. Salas diferentes continuam
sendo tratadas em paralelo.

---

## 2.1 A botoeira reinicia e o chamado fica aberto para sempre

**Cenário:**

1. A Sala 03 pede limpeza. O chamado aparece na fila como "Aguardando".
2. A botoeira perde energia e reinicia. Ao voltar, ela não lembra do pedido: começa ociosa e
   publica `estado = ocioso`.
3. O backend continua mostrando o chamado aberto. Se alguém toca "A caminho", a botoeira ignora a
   resposta, porque está ociosa.

**Por que acontece hoje:**

- O backend só reage ao `ocioso` quando a mensagem chega com a marca de **mensagem retida**
  ([cliente.ts:103](../../backend/src/integracoes/mqtt/cliente.ts)).
- O broker só põe essa marca quando quem assina acabou de conectar. Se o backend já estava
  conectado quando a botoeira reiniciou, a mensagem chega sem a marca e é ignorada. Na prática, a
  reconciliação só roda quando quem reinicia é o backend.
- E quando roda, ela **cancela** o chamado
  ([chamados/servico.ts:234](../../backend/src/modulos/chamados/servico.ts)). Pelo princípio acima,
  isso também está errado: a queda de energia não resolve o problema da sala, e pode até
  acontecer durante uma emergência.

**Proposta — backend:**

- Se chegar `estado = ocioso` e a sala tiver chamado aberto, **marcar como desvinculado (motivo
  `reinicio`), com ou sem a marca de retida. Nunca cancelar.**
- Esse tratamento substitui a reconciliação de hoje. O teste "reconciliação: estado retido ocioso
  encerra chamado aberto da sala" ([aceite.test.ts:233](../../backend/tests/integration/aceite.test.ts))
  muda de expectativa: o chamado continua aberto e marcado.

**Por que é seguro:** pelo código do firmware, a botoeira só publica `ocioso` depois de um
cancelamento ([ChamadoService.cpp:84](../../botoeira_wokwi/src/aplicacao/ChamadoService.cpp)) ou
8 segundos depois de "Atendido" ([ChamadoService.cpp:102](../../botoeira_wokwi/src/aplicacao/ChamadoService.cpp)).
Nos dois casos o chamado já está fechado no backend. Com a fila por sala (2.0), não há marcação por
engano. **O autor precisa confirmar que não existe outro caminho que leve a `ocioso`.**

**Proposta — firmware (decisão D2): a botoeira guarda o chamado ativo na memória flash.**

Esta é a correção definitiva, porque a botoeira deixa de esquecer o pedido.

- Uma interface nova, `IPersistencia`, com a implementação usando `Preferences` (a biblioteca padrão
  do ESP32 para gravar na flash, também chamada de NVS).
- O `ChamadoService` grava o código do pedido, o id, as tentativas e o estado quando o chamado
  começa ou muda de estado, e apaga quando volta a `ocioso`.
- Ao ligar, a botoeira lê o que estiver gravado, volta para "Aguardando" ou "A caminho" e reenvia o
  chamado **com o mesmo id** assim que conecta no broker. O backend já trata reenvio sem duplicar.
- **O contador de chamados também fica gravado.** Hoje o id é `sala-contador-segundos desde que
ligou` ([ChamadoService.cpp:60](../../botoeira_wokwi/src/aplicacao/ChamadoService.cpp)), e os
  dois números recomeçam quando a botoeira reinicia. Um id novo pode repetir o de um chamado antigo
  ainda aberto, e o backend juntaria os dois como se fossem um reenvio.
- Com essa mudança, a botoeira volta publicando `aguardando`, e não `ocioso`, e a marcação do
  backend quase nunca é usada. As duas correções se completam: o firmware resolve na origem, e o
  backend protege se algo falhar.

**Como testar sem o hardware:**

1. **Testes nativos** (`pio test -e native`), a forma principal. Como a gravação fica atrás de uma
   interface, os testes usam uma memória falsa e simulam o reinício: criam o serviço, iniciam um
   chamado, criam outro serviço com a mesma memória e conferem que ele retomou o chamado.
2. **No Wokwi.** A biblioteca `Preferences` funciona no simulador. Pelo que sabemos, a flash é
   zerada quando a simulação recomeça, então é preciso um gatilho de depuração para reiniciar por
   software, por exemplo segurar CIMA e BAIXO por 5 segundos para chamar `ESP.restart()`. **A
   confirmar logo no começo, em uns 15 minutos.**
3. **No hardware,** quando chegar, o teste só confirma o comportamento da `Preferences`, que é uma
   biblioteca padrão.

**Esforço no firmware:** cerca de 1 dia, com os testes.

**Testes de aceite novos:**

- **T15:** a botoeira reinicia com chamado aberto. O chamado continua na fila, marcado, e a Gestão
  é avisada.
- **T15b** (com o firmware): a botoeira reinicia e retoma o chamado com o mesmo id, sem duplicar e
  sem marcação.

---

## 2.2 O backend fica fora do ar e o chamado se perde

**Cenário:**

1. O backend fica fora por alguns minutos: reinício, notebook suspenso ou queda da conexão com o
   broker.
2. Nesse intervalo, a sala pede ajuda. A botoeira envia o chamado, reenvia duas vezes (uma a cada
   30 segundos) e para.
3. O backend volta e recebe só o estado retido `aguardando` da sala, mas nenhum chamado.
4. A tela da sala diz "Aguardando equipe" para sempre, e ninguém foi avisado.

**Por que acontece:**

- A botoeira publica com QoS 0 (a biblioteca PubSubClient não faz QoS 1), e o backend conecta sem
  sessão persistente. O broker não guarda nada para quem estava desconectado.
- As 3 tentativas ([Config.h:37-38](../../botoeira_wokwi/src/config/Config.h)) cobrem só cerca de
  1 minuto.
- Isso fere a regra _"nenhum chamado pode se perder"_ da especificação. O teste T07 cobre só o
  chamado que já estava aberto antes de o backend cair.

**Proposta — backend:** usar o monitor que já roda a cada minuto
([main.ts:52](../../backend/src/main.ts)). Se uma sala estiver em `aguardando` **há mais de 2
minutos sem nenhum chamado aberto**, a Gestão recebe um aviso no app e um push, uma única vez:
_"Sala 03 está aguardando atendimento, mas o pedido não chegou ao sistema."_ Não dá para saber o que
foi pedido, mas alguém vai até a sala.

- Precisa de uma coluna `estado_desde` na tabela de botoeiras.
- **Por que esperar 2 minutos:** a botoeira publica `aguardando` _antes_ de enviar o chamado
  ([ChamadoService.cpp:67-68](../../botoeira_wokwi/src/aplicacao/ChamadoService.cpp)). Uma checagem
  imediata daria alarme falso em todo chamado normal.

**Proposta — firmware (decisão D3): continuar reenviando depois da 3ª tentativa.**

- Enquanto estiver em "Aguardando" sem resposta, a botoeira continua reenviando o mesmo chamado,
  com intervalo maior (por exemplo, a cada 2 minutos).
- O backend já trata reenvio sem duplicar, e quando o backend volta o chamado chega completo.
- **Não muda o contrato:** é o mesmo JSON, só o número da `tentativa` cresce.
- Ajuste no backend junto: hoje `tentativa` acima de 100 vira 1
  ([contrato.ts:22](../../backend/src/integracoes/mqtt/contrato.ts)). O limite precisa subir, ou o
  firmware para de contar em 99.

**Alternativa que não recomendamos:** publicar o chamado ativo num tópico retido
(`<raiz>/<sala>/chamado_atual`). Funciona, mas muda o contrato e a ACL, e o reenvio resolve o mesmo
problema com menos mudança.

**Teste de aceite novo:**

- **T16:** sala em `aguardando` por mais de 2 minutos sem chamado gera um aviso para a Gestão, uma
  única vez.

---

## 2.3 A sala faz um pedido novo e o anterior fica órfão

**Cenário:**

1. A sala pede limpeza, e ninguém atende ainda.
2. Cinco minutos depois, aperta emergência.
3. A botoeira cria um id novo, passa a acompanhar só a emergência e não envia nenhum cancelamento da
   limpeza.
4. O backend fica com dois chamados abertos da mesma sala, e a botoeira só conhece um deles.

**Por que acontece (confirmado no código do firmware):**

- Com um chamado ativo, o menu principal mostra "Ver chamado" no topo e continua mostrando todos os
  pedidos ([Navegacao.cpp](../../botoeira_wokwi/src/dominio/Navegacao.cpp), `itemEm`).
- Escolher um pedido chama `iniciar()`, que só barra repetir **o mesmo** pedido
  ([ChamadoService.cpp:50](../../botoeira_wokwi/src/aplicacao/ChamadoService.cpp)). A emergência
  passa por cima de tudo.
- O backend responde à botoeira só sobre o chamado mais recente da sala
  ([chamados/servico.ts:415](../../backend/src/modulos/chamados/servico.ts)), como manda a
  especificação. O anterior fica sem ligação com a botoeira: concluí-lo não muda nada na tela da
  sala, e o app não mostra isso.

**Opções (decisão D4):**

| Opção                                                                                  | O que acontece                                                                                                            | Onde muda                                |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| **A) Os dois continuam valendo; o anterior é marcado como desvinculado** (recomendada) | O chamado antigo continua na fila, com o selo "a botoeira não acompanha mais" (motivo `pedido_novo`). Quem atende decide. | Só backend                               |
| B) O novo substitui o anterior                                                         | O antigo é cancelado automaticamente                                                                                      | Só backend                               |
| C) A botoeira acompanha vários chamados                                                | A tela mostra e atualiza todos                                                                                            | Firmware (grande) + resposta com id (F4) |

**Por que recomendamos a opção A:** é o princípio desta fase. A sala pode precisar das duas coisas
(a limpeza continua necessária depois da emergência). Cancelar sozinho arrisca deixar alguém sem
atendimento.

**Complemento opcional no firmware (decisão D5):** ao escolher um pedido diferente com outro ativo,
a botoeira pergunta _"Já existe um pedido em andamento. Cancelar e pedir este?"_.

- Se a pessoa confirma, a botoeira publica o cancelamento do anterior antes do novo, e o backend
  fica sabendo a intenção da sala.
- A emergência continua sem pergunta, e o backend marca o anterior como na opção A.

**Teste de aceite novo:**

- **T17:** a sala faz um pedido novo com outro aberto. Os dois ficam na fila, o antigo marcado, e
  "A caminho" no antigo não publica nada para a botoeira.

---

## 2.4 Transferir uma emergência tira também a Gestão

**Cenário:**

1. A emergência vai para Segurança e Gestão.
2. Um agente da Segurança percebe que o problema é da Manutenção e transfere.
3. O backend apaga **todas** as áreas do chamado e deixa só a Manutenção
   ([chamados/servico.ts:360](../../backend/src/modulos/chamados/servico.ts)).

**Impacto real (menor do que parece):**

- Usuários com perfil **gestor** continuam vendo o chamado, porque gestor vê todas as áreas.
- Quem perde são os **agentes cadastrados na área Gestão**: o chamado some da fila deles, e eles
  deixam de receber push.
- No relatório por área, a emergência deixa de contar para a Gestão.

**Por que acontece:** a regra 7 da especificação diz que o chamado _"some da fila de origem"_, mas
não diz qual é a origem quando o chamado está em duas áreas.

**Opções (decisão D6):**

- **A) Trocar só a área de quem transferiu** (recomendada). A Segurança vira Manutenção, e a Gestão
  continua no chamado. Se quem transfere é gestor ou administrador, trocam-se todas as áreas,
  menos a Gestão.
- **B) Emergência não pode ser transferida.**
- **C) Deixar como está** e substituir todas as áreas.

**Teste de aceite novo:**

- **T18:** transferir uma emergência da Segurança para a Manutenção mantém a Gestão no chamado.

---

## Resumo da fase

| Item                            | Backend                               | Firmware                                      | Decisão |
| ------------------------------- | ------------------------------------- | --------------------------------------------- | ------- |
| 2.0 Ordem por sala              | Fila por sala para todas as mensagens | —                                             | —       |
| 2.1 Botoeira reinicia           | Marcação `reinicio`, nunca cancela    | Guarda o chamado e o contador na flash        | D2      |
| 2.2 Backend fora                | Aviso de sala aguardando sem chamado  | Reenvio sem limite, com intervalo maior       | D3      |
| 2.3 Pedido novo                 | Marcação `pedido_novo`                | Pergunta antes de trocar de pedido (opcional) | D4, D5  |
| 2.4 Transferência de emergência | Troca só a área de quem transferiu    | —                                             | D6      |

## Pronto quando

- T15 a T18 passam no CI.
- O teste de reconciliação foi atualizado para a nova regra.
- As mudanças do firmware estão num PR separado, revisado pelo autor, com os testes nativos
  passando.
- As regras decididas estão registradas num ADR (`docs/adr/0002-...`).
