-- Agendador (ADR-0007): a ultima execucao de cada tarefa, e os eventos do sistema (o backend
-- subiu, o broker caiu, uma tarefa falhou), para a tela de Saude.
CREATE TABLE agendador_execucoes (
  tarefa       text PRIMARY KEY,
  iniciada_em  timestamptz NOT NULL,
  terminada_em timestamptz,
  ok           boolean,
  erro         text,
  duracao_ms   integer,
  resultado    jsonb
);

CREATE TABLE eventos_sistema (
  id        bigserial PRIMARY KEY,
  criado_em timestamptz NOT NULL DEFAULT now(),
  tipo      text NOT NULL
    CHECK (tipo IN ('backend_iniciado', 'broker_conectado', 'broker_desconectado', 'tarefa_falhou')),
  dados     jsonb
);
CREATE INDEX eventos_sistema_criado ON eventos_sistema (criado_em DESC);
