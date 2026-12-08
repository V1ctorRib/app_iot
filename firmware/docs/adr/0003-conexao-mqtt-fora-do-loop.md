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
- Um **mutex recursivo** protege o cliente MQTT. O loop principal só processa mensagens
  (`mqtt_.loop()`) e só publica quando consegue a trava **sem esperar**; se a tarefa está com ela, o
  broker caiu e o envio fica na fila da aplicação, como já acontecia sem rede.
- **Todos os eventos para a aplicação saem no loop principal**: a tarefa só marca que conectou, e o
  `atualizar()` avisa `aoBrokerConectado`. As respostas da segurança chegam no `mqtt_.loop()`, que
  também roda no loop principal. Assim o `ChamadoService`, o `MenuController` e a tela nunca rodam
  em duas tarefas ao mesmo tempo.
- `conectado()` só vira verdadeiro junto com o `aoBrokerConectado`. Assim a fila continua saindo na
  ordem combinada (cancelamento, estado, chamado) antes de qualquer outro envio.
- A espera do CONNACK cai de 15 s para 5 s (`setSocketTimeout(5)`), para a tarefa segurar a trava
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

- O loop principal não espera mais pela rede: a tela e o joystick respondem com o broker fora.
- Há uma tarefa a mais (6 KB de pilha) e uma trava. Quem mexer no `Rede` precisa publicar sempre
  pelo `publicar()`, que usa a trava, e nunca avisar a aplicação de dentro da tarefa.
- A lógica de concorrência está no adaptador e não tem teste nativo. Os testes nativos cobrem o que
  a aplicação faz quando um envio falha. O comportamento com o broker fora se confere no Wokwi (ver o
  README).
