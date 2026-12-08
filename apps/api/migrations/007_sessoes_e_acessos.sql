-- Sessoes por aparelho, tentativas de login e tokens de uso unico (convite, redefinicao, painel).

-- Uma "familia" e a sessao de um aparelho, estavel atraves das rotacoes do token de renovacao.
-- O JWT leva o familia_id (sid): encerrar a sessao derruba o token de acesso na hora.
ALTER TABLE sessoes ADD COLUMN familia_id uuid;
UPDATE sessoes SET familia_id = id;
ALTER TABLE sessoes ALTER COLUMN familia_id SET NOT NULL;
ALTER TABLE sessoes ADD COLUMN iniciada_em timestamptz;
UPDATE sessoes SET iniciada_em = criado_em;
ALTER TABLE sessoes ALTER COLUMN iniciada_em SET NOT NULL;
ALTER TABLE sessoes ALTER COLUMN iniciada_em SET DEFAULT now();
ALTER TABLE sessoes ADD COLUMN plataforma text
  CHECK (plataforma IN ('android', 'ios', 'web', 'painel'));
ALTER TABLE sessoes ADD COLUMN rotulo text;
ALTER TABLE sessoes ADD COLUMN versao_app text;
ALTER TABLE sessoes ADD COLUMN ip inet;
ALTER TABLE sessoes ADD COLUMN agente_usuario text;
ALTER TABLE sessoes ADD COLUMN motivo_revogacao text CHECK (motivo_revogacao IN (
  'rotacao', 'logout', 'encerrada_pelo_usuario', 'encerrada_pelo_admin', 'desativacao',
  'senha_alterada'));
ALTER TABLE sessoes ADD COLUMN revogada_por uuid REFERENCES usuarios(id);
CREATE INDEX sessoes_abertas_familia ON sessoes (familia_id) WHERE revogada_em IS NULL;
CREATE INDEX sessoes_abertas_usuario ON sessoes (usuario_id) WHERE revogada_em IS NULL;

ALTER TABLE usuarios ADD COLUMN ultimo_acesso_em timestamptz;
-- O convidado ainda nao tem senha: define no aceite do convite.
ALTER TABLE usuarios ALTER COLUMN senha_hash DROP NOT NULL;

CREATE TABLE tentativas_login (
  id         bigserial PRIMARY KEY,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  email      text,
  usuario_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  ip         inet,
  resultado  text NOT NULL
    CHECK (resultado IN ('senha_errada', 'email_desconhecido', 'bloqueado', 'inativo', 'limite_ip'))
);
CREATE INDEX tentativas_login_criado ON tentativas_login (criado_em DESC);
CREATE INDEX tentativas_login_usuario ON tentativas_login (usuario_id, criado_em);
CREATE INDEX tentativas_login_ip ON tentativas_login (ip, criado_em);

ALTER TABLE auditoria_acessos ADD COLUMN ip inet;
CREATE INDEX auditoria_acessos_criado ON auditoria_acessos (criado_em DESC);
CREATE INDEX auditoria_acessos_usuario ON auditoria_acessos (usuario_id, criado_em);

CREATE TABLE tokens_uso_unico (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  tipo       text NOT NULL CHECK (tipo IN ('convite', 'redefinicao', 'painel')),
  token_hash text NOT NULL UNIQUE,
  expira_em  timestamptz NOT NULL,
  usado_em   timestamptz,
  criado_por uuid REFERENCES usuarios(id),
  criado_em  timestamptz NOT NULL DEFAULT now()
);
-- So um token valido por usuario e tipo: gerar outro invalida o anterior (o servico marca o antigo).
CREATE UNIQUE INDEX tokens_uso_unico_valido ON tokens_uso_unico (usuario_id, tipo) WHERE usado_em IS NULL;
