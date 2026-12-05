# Fase 4 — Escala (só depois do piloto)

**Objetivo:** registrar o que muda quando o sistema crescer, para não fazer isso antes da hora.
Nada desta fase é necessário para o piloto com uma sala.

A base atual aguenta essas mudanças sem ser reescrita: cada uma mexe em uma parte isolada do código.

| Quando | O que muda | Por quê |
|---|---|---|
| **Definida a hospedagem** (servidor do Hub ou nuvem, decisão D10) | Deploy pelo CI, migrations rodando antes da API nova subir, verificação de saúde depois do deploy e infraestrutura descrita em código | Hoje o deploy é manual. É o modelo que já funciona no smart-soccer-hub (deploy na `main`, com credencial temporária e sem chave guardada). |
| **Mais de uma instância do backend** | A fila por sala (Fase 2) passa a usar uma trava do Postgres por sala (`pg_advisory_xact_lock`). O WebSocket passa a distribuir os eventos entre as instâncias via `LISTEN/NOTIFY` do Postgres. | Hoje a fila, as conexões e o limite de tentativas de login por IP ficam na memória de um processo só. Com várias instâncias, o limite por IP passa para o banco (uma tabela de tentativas, como a cota do chat do smart-soccer-hub). |
| **Vários prédios ou clientes** | Um `cliente_id` nas tabelas e no token, e uma raiz MQTT por cliente | A separação por área já existe; falta a separação por cliente. |
| **Outros tipos de dispositivo** | Generalizar a integração MQTT numa camada de "dispositivos" | A integração já está isolada em `integracoes/mqtt`. |
| **Medir o requisito de rapidez** | Medir o tempo entre o chamado chegar e o push sair, com métricas e alertas | A especificação pede até 3 segundos do botão ao celular, e hoje isso não é medido. |
| **Mais gente no projeto** | `CONTRIBUTING.md`, modelo de PR, branch `dev` separada da `main` e índice de ADRs com regra de substituição | Padrão do smart-soccer-hub. Com uma ou duas pessoas, o CI e o `CLAUDE.md` da Fase 0 bastam. |
