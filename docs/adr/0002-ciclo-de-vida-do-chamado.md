# ADR-0002: Ciclo de vida do chamado

- Status: aceito
- Data: 2026-12-05
- Proposta e discussão: [propostas/fase-2-ciclo-de-vida-do-chamado.md](../propostas/fase-2-ciclo-de-vida-do-chamado.md),
  [revisão do autor](../propostas/revisao-das-propostas.md) e [decisões D2 a D6](../propostas/decisoes-pendentes.md)

## Contexto

A especificação não previa três situações em que a botoeira e o sistema discordam sobre um chamado:

1. **A botoeira reinicia** (queda de energia) e volta ociosa, esquecendo o pedido. O backend só
   reagia ao `ocioso` com a marca de mensagem retida, o que na prática só acontecia quando quem
   reiniciava era o backend. E, quando reagia, **cancelava** o chamado.
2. **O backend fica fora do ar** quando a sala faz o pedido. A botoeira tentava 3 vezes (cerca de 1
   minuto) e desistia, e o chamado se perdia.
3. **A sala faz um pedido novo** com outro ainda aberto. A botoeira passa a acompanhar só o novo, e o
   anterior fica sem ninguém saber.

Também a transferência de uma emergência tirava todas as áreas, inclusive a Gestão.

## Decisão

**Princípio: o sistema nunca encerra um chamado sozinho.** Diante de uma situação ambígua, ele
marca, avisa e deixa uma pessoa decidir. Ir até uma sala à toa custa uma caminhada; deixar de ir
quando alguém precisa custa o objetivo do sistema.

1. **Marcação "botoeira desvinculada"** (`chamados.botoeira_desvinculada_em`), e não um status novo.
   O chamado continua `aguardando` ou `a_caminho`, na fila, e pode ser atendido normalmente.
   - Motivo `reinicio`: chegou `estado = ocioso` da sala, **com ou sem a marca de retida**.
   - Motivo `pedido_novo`: a sala abriu outro chamado (decisão D4: os dois valem).
   - A Gestão recebe `aviso.botoeira_desvinculada` no app. Numa emergência, as áreas do chamado e a
     Gestão também recebem push.
   - Um chamado desvinculado **nunca recebe resposta** na botoeira: a tela dela mostraria "A
     caminho" para outro pedido, ou para nenhum.
   - Se a botoeira reenviar o mesmo id (ela retomou o chamado da flash, decisão D2), a marcação sai
     (`botoeira_revinculada`), e os outros abertos da sala ficam marcados. Invariante: em cada sala,
     no máximo um chamado aberto sem marcação, que é o que a botoeira acompanha.
   - Substitui a antiga reconciliação, que cancelava o chamado.
2. **Fila por sala** no tratamento das mensagens MQTT: as mensagens de uma sala são tratadas na
   ordem em que a botoeira publicou; salas diferentes, em paralelo. Sem ela, um `ocioso` seguido de
   um chamado novo podia marcar o chamado novo por engano.
3. **Sala aguardando sem chamado:** se a botoeira fica em `aguardando` por mais de
   `SALA_SEM_CHAMADO_MINUTOS` (padrão 2) e o sistema não tem nenhum chamado da sala que ela
   acompanhe, a Gestão é avisada uma vez (`aviso.sala_sem_chamado` e push). É a rede de proteção
   para o chamado que se perdeu no caminho. O firmware passa a reenviar sem limite (D3).
4. **Transferência mantém a Gestão** (D6): o agente tira só as áreas dele; gestor e administrador
   tiram todas, menos a Gestão. Só a área de destino recebe o push de chamado novo.
5. **Contrato:** `tentativa` aceita até 1000, por causa do reenvio sem limite. O formato do JSON e
   os tópicos não mudam.

## Consequências

- O teste de reconciliação (cancelar ao receber `ocioso` retido) foi substituído pelo T15.
- Testes novos: T15, T15b, T16, T17, T18 e os de ordem, em
  [aceite.test.ts](../../backend/tests/integration/aceite.test.ts).
- O app mostra o selo "Botoeira não acompanha mais" no cartão e no detalhe, com a explicação e o
  motivo na linha do tempo.
- O id repetido depois de um reinício (o contador do firmware recomeça) só é resolvido no firmware,
  com o contador gravado na flash (D2). O backend não consegue distinguir esse caso de um reenvio.
- Com mais de uma instância do backend, a fila por sala passa a ser uma trava do Postgres por sala
  (Fase 4).
