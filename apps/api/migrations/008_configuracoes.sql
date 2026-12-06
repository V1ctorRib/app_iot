-- Configuracoes da operacao (Console -> Configuracoes). O valor e validado pelo schema do contrato.
-- area_id nulo: o valor global. Uma linha por area vale no lugar do global para aquela area.
CREATE TABLE configuracoes (
  id             bigserial PRIMARY KEY,
  chave          text NOT NULL,
  area_id        uuid REFERENCES areas(id) ON DELETE CASCADE,
  valor          jsonb NOT NULL,
  atualizado_em  timestamptz NOT NULL DEFAULT now(),
  atualizado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  UNIQUE NULLS NOT DISTINCT (chave, area_id)
);

-- Metas iniciais (decisao P6): 5 minutos para a Seguranca e 10 para as demais.
-- Os outros padroes ficam no contrato e so viram linha na primeira alteracao.
CREATE FUNCTION semear_configuracoes() RETURNS void AS $$
  INSERT INTO configuracoes (chave, area_id, valor)
  VALUES ('metas', NULL, '{"respostaMin": 10, "atendimentoMin": null}')
  ON CONFLICT (chave, area_id) DO NOTHING;
  INSERT INTO configuracoes (chave, area_id, valor)
  SELECT 'metas', id, '{"respostaMin": 5, "atendimentoMin": null}' FROM areas WHERE codigo = 'seguranca'
  ON CONFLICT (chave, area_id) DO NOTHING;
$$ LANGUAGE sql;

SELECT semear_configuracoes();
