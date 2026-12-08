-- Auditoria administrativa (ADR-0005): quem mudou o que, quando, de onde, com o antes e o depois.
-- Gravada na mesma transacao da mudanca. So aceita insercao: corrigir e desfazer criam entradas novas.

CREATE TABLE auditoria_admin (
  id             bigserial PRIMARY KEY,
  criado_em      timestamptz NOT NULL DEFAULT now(),
  ator_id        uuid REFERENCES usuarios(id),          -- nulo: o proprio sistema
  ator_nome      text NOT NULL,
  ator_perfil    text,
  acao           text NOT NULL,                         -- ex.: usuario.alterar, rota.excluir
  recurso        text NOT NULL,
  recurso_id     text,
  antes          jsonb,
  depois         jsonb,
  motivo         text,
  ip             inet,
  agente_usuario text,
  lote_id        uuid,
  desfaz_id      bigint REFERENCES auditoria_admin(id),
  CHECK (antes IS NOT NULL OR depois IS NOT NULL)
);

CREATE INDEX auditoria_admin_criado ON auditoria_admin (criado_em DESC);
CREATE INDEX auditoria_admin_recurso ON auditoria_admin (recurso, recurso_id, criado_em);
CREATE INDEX auditoria_admin_ator ON auditoria_admin (ator_id, criado_em);
-- Uma entrada so pode ser desfeita uma vez
CREATE UNIQUE INDEX auditoria_admin_desfeita ON auditoria_admin (desfaz_id) WHERE desfaz_id IS NOT NULL;

CREATE FUNCTION auditoria_admin_imutavel() RETURNS trigger AS $$
BEGIN
  -- A retencao (apaga o que passou do prazo) liga a chave so dentro da propria transacao.
  IF TG_OP = 'DELETE' AND current_setting('botoeira.retencao', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'auditoria_admin so aceita insercao (%)', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER auditoria_admin_imutavel BEFORE UPDATE OR DELETE ON auditoria_admin
  FOR EACH ROW EXECUTE FUNCTION auditoria_admin_imutavel();
