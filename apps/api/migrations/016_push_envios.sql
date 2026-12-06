-- Cada disparo de push fica registrado (tela de Saude e analise de confiabilidade): por que foi,
-- para quantos aparelhos, quantos falharam ou estavam invalidos, e quanto demorou desde o chamado.
CREATE TABLE push_envios (
  id          bigserial PRIMARY KEY,
  criado_em   timestamptz NOT NULL DEFAULT now(),
  motivo      text NOT NULL
    CHECK (motivo IN ('chamado', 'emergencia', 'transferencia', 'aviso', 'escalonamento', 'aprovacao')),
  chamado_id  uuid REFERENCES chamados(id) ON DELETE SET NULL,
  aviso_id    uuid REFERENCES avisos(id) ON DELETE SET NULL,
  tokens      integer NOT NULL,
  falhas      integer NOT NULL DEFAULT 0,
  invalidos   integer NOT NULL DEFAULT 0,
  latencia_ms integer,
  erro        text
);
CREATE INDEX push_envios_criado ON push_envios (criado_em DESC);
CREATE INDEX push_envios_chamado ON push_envios (chamado_id) WHERE chamado_id IS NOT NULL;
