# ADR-0003: Conexão com o broker fora do loop principal

- **Status:** aceito
- **Data:** 2026-12-07

## Contexto

O `Rede::atualizar()` chamava `mqtt_.connect()` dentro do `loop()`. Com o broker fora do ar, ou
sem DNS, essa chamada bloqueia por alguns segundos (resolução do nome, TCP e a espera do CONNACK,
que no PubSubClient era de 15 s), e repete a cada 5 s. Nesse tempo a tela não atualizava e o
joystick não respondia: para a sala, a botoeira parecia travada justamente quando o servidor
estava com problema, que é quando o chamado mais precisa de retorno na tela. A revisão do PR do
joystick ([ADR-0002](0002-entrada-por-joystick.md)) apontou o problema.

## Decisão

- A **conexão** com o broker roda numa **tarefa do FreeRTOS** no núcleo 0 (o do Wi-Fi). Com Wi-Fi e
  sem broker, ela tenta a cada `TEMPO_TENTATIVA_MQTT_MS` (5 s). Só ela espera dentro do `connect`.
- A tarefa tem a **prioridade da tarefa ociosa** (`tskIDLE_PRIORITY`). O `connect` do PubSubClient
  espera o CONNACK num laço ocupado. Com prioridade maior, a tarefa ociosa do núcleo 0 não rodaria,
  e o watchdog (5 s, com pânico, no sdkconfig do framework) reiniciaria a placa. Na mesma prioridade,
  as duas dividem o processador.
- Um **mutex recursivo** protege o cliente MQTT. O loop principal só processa mensagens
  (`mqtt_.loop()`) e só publica quando consegue a trava **sem esperar**; se a tarefa está com ela, o
  broker caiu e o envio fica na fila da aplicação, como já acontecia sem rede.
- **Todos os eventos para a aplicação saem no loop principal**: a tarefa só marca que conectou, e o
  `atualizar()` avisa `aoBrokerConectado`. As respostas da segurança chegam no `mqtt_.loop()`, que
  também roda no loop principal. Assim o `ChamadoService`, o `MenuController` e a tela nunca rodam
  em duas tarefas ao mesmo tempo.
- O estado da conexão é **um só valor atômico**, sem estados intermediários entre as tarefas:
  `DESCONECTADO → CONECTOU` (só a tarefa, depois do CONNECT e da assinatura das respostas),
  `CONECTOU → CONECTADO` (só o loop, junto com o `aoBrokerConectado`) e `CONECTADO → DESCONECTADO`
  (só o loop). Com o broker conectado, a tarefa nunca pega a trava.
- `conectado()` só vira verdadeiro junto com o `aoBrokerConectado`, e o aviso sai **antes** de
  processar qualquer mensagem recebida. Assim a fila sai na ordem combinada (cancelamento, estado,
  chamado) antes de qualquer outro envio, inclusive o estado novo de uma resposta da segurança.
- Se um envio **falha com o broker conectado**, nada mais sai até o loop derrubar a conexão (assim o
  estado "ocioso" não passa na frente de um cancelamento que falhou). A reconexão manda a fila de
  novo, na ordem, em vez de o envio ficar parado até a próxima queda.
- Se a assinatura do tópico de respostas falha, a tarefa desconecta e tenta de novo: conectada sem
  assinatura, a botoeira não receberia as respostas.
- A espera do CONNACK cai de 15 s para 3 s (`setSocketTimeout(3)`), para a tarefa segurar a trava
  menos tempo.
- `IMensageria::publicarCancelamento` passa a devolver se o cancelamento saiu. Se não saiu, ele
  continua pendente na flash e sai primeiro quando o broker voltar. Antes ele era dado como entregue
  mesmo quando a publicação falhava.

O **contrato MQTT não muda**: os mesmos tópicos, o mesmo JSON, o mesmo Last Will e o mesmo
"online" retido.

## Alternativas consideradas

1. **Só reduzir os tempos** (timeout do socket, IP do broker em cache). Menos código, mas ainda
   trava o loop por até alguns segundos a cada tentativa. *Rejeitada.*
2. **Uma tarefa dona de todo o MQTT**, com filas de envio e de eventos. Isola mais, mas muda a
   semântica de "entregue ao broker" (vira "colocado na fila") e exige mais código de sincronização.
   *Adiável*, se a rede crescer.

## Consequências

- O loop principal não espera mais pela **conexão**: a tela e o joystick respondem com o broker
  fora. Um `publish` ou `mqtt_.loop()` num socket que morreu no meio ainda pode esperar alguns
  segundos (é o tempo limite do `WiFiClient`). Isso já acontecia antes e é raro.
- Há uma tarefa a mais (6 KB de pilha) e uma trava. Quem mexer no `Rede` precisa publicar sempre
  pelo `publicar()`, que usa a trava, e nunca avisar a aplicação de dentro da tarefa.
- A lógica de concorrência está no adaptador e não tem teste nativo. Os testes nativos cobrem o que
  a aplicação faz quando um envio falha. O comportamento com o broker fora se confere no Wokwi (ver o
  README).
