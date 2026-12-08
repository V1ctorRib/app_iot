-- Quem conclui pode deixar uma observacao e etiquetas (ex.: "faltou material"), que alimentam o
-- historico da sala e a analise. Filtros salvos: cada pessoa guarda os seus, por tela.
ALTER TABLE chamados
  ADD COLUMN observacao text CHECK (char_length(observacao) <= 500),
  ADD COLUMN etiquetas  text[] NOT NULL DEFAULT '{}' CHECK (cardinality(etiquetas) <= 5);

CREATE INDEX chamados_assumido_por ON chamados (assumido_por, recebido_em DESC) WHERE assumido_por IS NOT NULL;

CREATE TABLE filtros_salvos (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  tela       text NOT NULL CHECK (tela IN ('historico', 'analise', 'auditoria')),
  nome       text NOT NULL CHECK (char_length(nome) BETWEEN 1 AND 60),
  filtros    jsonb NOT NULL,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (usuario_id, tela, nome)
);
