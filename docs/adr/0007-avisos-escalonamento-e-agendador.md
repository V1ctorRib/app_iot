# ADR-0007: Avisos persistidos, escalonamento e agendador

- Status: aceito
- Data: 2026-12-05
- Desenho completo: [propostas/plataforma-nova-backend.md](../propostas/plataforma-nova-backend.md), seções 1, 3 e 4

## Contexto

Hoje os avisos (`aviso.*`) são só eventos de WebSocket: quem não estava com a tela aberta não vê, e
ninguém sabe se alguém resolveu. O monitor de botoeiras é um `setInterval` em `main.ts`, que rodaria
em dobro com duas instâncias e não deixa rastro. Não existe escalonamento: um chamado esquecido fica
esquecido.

## Decisão

1. **Avisos são linhas** na tabela `avisos`, com chave única enquanto abertos. Repetir a condição
   soma `ocorrencias` em vez de criar outro aviso. Fecham por uma pessoa (com nota) ou sozinhos
   quando a condição volta ao normal (`condicao_normalizada`). Seguem o escopo por área
   (ADR-0005); aviso sem área vai só para quem vê todas.
2. **Escalonamento** por etapas configuráveis por área (`multiploMeta` ou `aposMin`). Cada etapa
   vencida grava o evento `escalonado` **uma vez só** (índice único), abre um aviso e manda push.
   **Nunca muda o status nem as áreas do chamado** (regra 4 do projeto). Fora do expediente, só a
   prioridade alta escalona.
3. **Agendador** (`src/agendador`): cada tarefa pega `pg_try_advisory_lock`, grava em
   `agendador_execucoes`, registra o erro em `eventos_sistema` e não derruba o processo. O relógio é
   injetado, e os testes chamam `agendador.executar(nome, agora)`.

| Tarefa              | Quando          |
| ------------------- | --------------- |
| `monitor.botoeiras` | 60 s            |
| `escalonamento`     | 60 s            |
| `turnos.expirar`    | 15 min          |
| `achados.hora`      | de hora em hora |
| `achados.completo`  | às 3h           |
| `retencao`          | às 4h           |

4. Os limites (`BOTOEIRA_OFFLINE_MINUTOS`, `SALA_SEM_CHAMADO_MINUTOS`) passam para a tabela
   `configuracoes`. Entram `FUSO_HORARIO` e `PAINEL_RENOVACAO_DIAS` no ambiente.

## Alternativas

- **Fila externa (BullMQ, Redis):** mais uma peça para operar no servidor do Hub, sem necessidade
  no volume do piloto.
- **`pg_cron`:** amarra a lógica ao banco e complica os testes com relógio falso.

## Consequências

- A Central de avisos do console mostra o que está aberto, o que foi resolvido e por quem.
- Testes T31 (escalonamento), T32 (avisos) e T39 (agendador) usam relógio falso.
- Duas instâncias da API não executam a mesma tarefa ao mesmo tempo.
