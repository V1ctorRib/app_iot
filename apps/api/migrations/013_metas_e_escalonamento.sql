-- Metas (ADR-0007): o chamado guarda a meta vigente quando chegou. Mudar a meta depois nao muda o
-- passado, e a analise compara cada chamado com a meta que ele tinha.
ALTER TABLE chamados
  ADD COLUMN meta_resposta_seg    integer CHECK (meta_resposta_seg > 0),
  ADD COLUMN meta_atendimento_seg integer CHECK (meta_atendimento_seg > 0);

-- os chamados que ja existem recebem a meta de hoje (da area principal, senao a global, senao 10 min)
UPDATE chamados c SET
  meta_resposta_seg = 60 * COALESCE(
    (SELECT (valor->>'respostaMin')::int FROM configuracoes WHERE chave = 'metas' AND area_id = c.area_principal_id),
    (SELECT (valor->>'respostaMin')::int FROM configuracoes WHERE chave = 'metas' AND area_id IS NULL),
    10),
  meta_atendimento_seg = 60 * COALESCE(
    (SELECT (valor->>'atendimentoMin')::int FROM configuracoes WHERE chave = 'metas' AND area_id = c.area_principal_id),
    (SELECT (valor->>'atendimentoMin')::int FROM configuracoes WHERE chave = 'metas' AND area_id IS NULL));

CREATE INDEX IF NOT EXISTS chamados_recebido ON chamados (recebido_em);

-- Escalonamento: cada etapa vencida vira um evento `escalonado`, uma unica vez por chamado.
CREATE UNIQUE INDEX chamado_eventos_escalonado
  ON chamado_eventos (chamado_id, ((detalhe->>'etapa')::int)) WHERE tipo = 'escalonado';

-- Situacao de um tempo contra a meta (resposta: recebido -> assumido; atendimento: assumido ->
-- concluido). Aberto: no_prazo, perto (80% da meta) ou estourada. Fechado: dentro ou fora.
CREATE FUNCTION situacao_meta(inicio timestamptz, fim timestamptz, meta_seg integer, agora timestamptz)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN meta_seg IS NULL OR inicio IS NULL THEN 'sem_meta'
    WHEN fim IS NOT NULL THEN
      CASE WHEN extract(epoch FROM fim - inicio) <= meta_seg THEN 'dentro' ELSE 'fora' END
    WHEN extract(epoch FROM agora - inicio) > meta_seg THEN 'estourada'
    WHEN extract(epoch FROM agora - inicio) >= meta_seg * 0.8 THEN 'perto'
    ELSE 'no_prazo'
  END
$$;
