-- Rotas por sala: excecoes a tabela geral. Quando uma rota da sala casa com o pedido, ela vence a
-- geral para aquela sala (ex.: o "ti" do laboratorio vai para o suporte do proprio laboratorio).
CREATE TABLE rotas_sala (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sala_id           uuid NOT NULL REFERENCES salas(id) ON DELETE CASCADE,
  padrao            text NOT NULL,
  area_id           uuid NOT NULL REFERENCES areas(id) ON DELETE CASCADE,
  prioridade_minima text CHECK (prioridade_minima IN ('normal', 'alta')),
  criado_em         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sala_id, padrao, area_id)
);
CREATE INDEX rotas_sala_sala ON rotas_sala (sala_id);
