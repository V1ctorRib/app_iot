-- Achados automaticos (ADR-0008): frases calculadas por regras em SQL, sem IA. Cada caso tem uma
-- chave; enquanto aberto, rodar a regra de novo atualiza o mesmo achado. Quando o caso some, fecha.
CREATE TABLE achados (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo          text NOT NULL CHECK (tipo IN ('capacidade', 'reincidencia', 'rota_faltando',
                  'transferencia', 'desistencia', 'ninguem_em_servico', 'botoeira_instavel')),
  chave         text NOT NULL,
  area_ids      uuid[] NOT NULL DEFAULT '{}',
  sala_id       uuid REFERENCES salas (id) ON DELETE CASCADE,
  dados         jsonb NOT NULL,
  texto         text NOT NULL,
  sugestao      text,
  chamado_ids   uuid[] NOT NULL DEFAULT '{}',
  relevancia    numeric NOT NULL DEFAULT 0,
  criado_em     timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  -- a ultima vez que a regra encontrou o caso
  confirmado_em timestamptz NOT NULL DEFAULT now(),
  fechado_em    timestamptz
);
CREATE UNIQUE INDEX achados_chave_aberto ON achados (chave) WHERE fechado_em IS NULL;
CREATE INDEX achados_areas ON achados USING gin (area_ids);
CREATE INDEX achados_tipo_aberto ON achados (tipo) WHERE fechado_em IS NULL;
