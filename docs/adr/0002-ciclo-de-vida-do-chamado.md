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
6. **A botoeira que não soube do fim recebe o fim de novo** (revisão dos PRs). As respostas não
   ficam guardadas no broker: se a botoeira está fora da rede quando o agente conclui, ela fica em
   "Aguardando" ou "A caminho" e, com o reenvio sem limite, reenviaria o chamado para sempre.
   - Reenvio (`tentativa > 1`) de um chamado encerrado **nunca abre chamado novo**, sem janela de
     tempo (antes eram 10 minutos a partir do recebimento). Se o chamado foi concluído, a botoeira
     recebe `concluido`. Se foi cancelado, nada é respondido.
   - `tentativa = 1` com o id de um chamado encerrado continua abrindo chamado: é o primeiro envio
     de um firmware antigo, que zerava o contador ao reiniciar.
   - A botoeira que publica `estado = a_caminho` (ao conectar ou ao religar) quando o chamado mais
     recente da sala já foi concluído recebe `concluido`.
7. **Trava por sala nas ações do app:** "A caminho", "Concluir" e "Transferir" tomam a mesma trava
   do Postgres por sala (`pg_advisory_xact_lock`) que o processamento das mensagens da botoeira.
   Sem ela, um "A caminho" no chamado A ao mesmo tempo que um chamado novo B da mesma sala podia
   mandar à botoeira um `a_caminho` que ela entenderia como sendo do B. A trava é sempre tomada
   antes de qualquer linha de chamado, então não gera deadlock.
8. **Dados antigos:** a migration `004` marca, em cada sala, os chamados abertos de antes da `003`,
   menos o mais recente, para valer o invariante do item 1.

## Consequências

- O teste de reconciliação (cancelar ao receber `ocioso` retido) foi substituído pelo T15.
- Testes novos: T15, T15b, T16, T17, T18 e os de ordem, em
  [aceite.test.ts](../../apps/api/tests/integration/aceite.test.ts).
- O app mostra o selo "Botoeira não acompanha mais" no cartão e no detalhe, com a explicação e o
  motivo na linha do tempo.
- O id repetido depois de um reinício (o contador do firmware recomeça) só é resolvido no firmware,
  com o contador gravado na flash (D2). Por isso a tentativa 1 com id conhecido ainda abre chamado.
- A fila por sala ordena as mensagens dentro de um processo. Com mais de uma instância do backend,
  a ordem passa a depender da trava do Postgres por sala, que já existe (Fase 4).
