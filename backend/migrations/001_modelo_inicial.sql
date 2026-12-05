-- Modelo de dados (secao 9 da especificacao).

CREATE TABLE areas (
  id     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL UNIQUE,
  nome   text NOT NULL,
  ativa  boolean NOT NULL DEFAULT true
);

CREATE TABLE usuarios (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome              text NOT NULL,
  email             text NOT NULL UNIQUE,
  senha_hash        text NOT NULL,
  perfil            text NOT NULL CHECK (perfil IN ('agente', 'gestor', 'administrador')),
  ativo             boolean NOT NULL DEFAULT true,
  tentativas_falhas integer NOT NULL DEFAULT 0,
  bloqueado_ate     timestamptz,
  criado_em         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE usuario_areas (
  usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  area_id    uuid NOT NULL REFERENCES areas(id) ON DELETE CASCADE,
  PRIMARY KEY (usuario_id, area_id)
);

-- Tokens de renovacao (guardados so como hash; revogaveis)
CREATE TABLE sessoes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id  uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  token_hash  text NOT NULL UNIQUE,
  expira_em   timestamptz NOT NULL,
  revogada_em timestamptz,
  criado_em   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessoes_usuario ON sessoes(usuario_id);

CREATE TABLE salas (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo    text NOT NULL UNIQUE,          -- igual ao SALA_ID do firmware
  nome      text NOT NULL,
  ativa     boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE botoeiras (
  sala_id         uuid PRIMARY KEY REFERENCES salas(id) ON DELETE CASCADE,
  status          text NOT NULL DEFAULT 'desconhecido',  -- online | offline | desconhecido
  estado          text,                                   -- ocioso | aguardando | a_caminho | atendido
  ultimo_sinal_em timestamptz,
  offline_avisado boolean NOT NULL DEFAULT false
);

-- padrao: codigo exato (ex.: limpeza) ou prefixo terminado em * (ex.: ar_*)
CREATE TABLE rotas (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  padrao            text NOT NULL,
  area_id           uuid NOT NULL REFERENCES areas(id) ON DELETE CASCADE,
  prioridade_minima text CHECK (prioridade_minima IN ('normal', 'alta')),
  UNIQUE (padrao, area_id)
);

CREATE TABLE chamados (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  origem_id         text NOT NULL,                 -- "id" enviado pela botoeira
  sala_id           uuid NOT NULL REFERENCES salas(id),
  pedido            text NOT NULL,
  descricao         text NOT NULL,
  prioridade        text NOT NULL CHECK (prioridade IN ('normal', 'alta')),
  area_principal_id uuid REFERENCES areas(id),
  status            text NOT NULL CHECK (status IN ('aguardando', 'a_caminho', 'atendido', 'cancelado')),
  tentativas        integer NOT NULL DEFAULT 1,
  hora_botoeira     text,                          -- so informativo: a verdade e recebido_em
  sem_rota          boolean NOT NULL DEFAULT false,
  recebido_em       timestamptz NOT NULL DEFAULT now(),
  atualizado_em     timestamptz NOT NULL DEFAULT now(),
  assumido_por      uuid REFERENCES usuarios(id),
  assumido_em       timestamptz,
  concluido_em      timestamptz,
  cancelado_em      timestamptz
);
-- Idempotencia dos reenvios: um unico chamado ABERTO por sala + origem_id
CREATE UNIQUE INDEX chamados_aberto_por_origem ON chamados(sala_id, origem_id)
  WHERE status IN ('aguardando', 'a_caminho');
CREATE INDEX chamados_status_recebido ON chamados(status, recebido_em DESC);
CREATE INDEX chamados_sala_recebido ON chamados(sala_id, recebido_em DESC);

-- Um chamado pode ir para varias areas (ex.: emergencia -> Seguranca e Gestao)
CREATE TABLE chamado_areas (
  chamado_id uuid NOT NULL REFERENCES chamados(id) ON DELETE CASCADE,
  area_id    uuid NOT NULL REFERENCES areas(id),
  PRIMARY KEY (chamado_id, area_id)
);
CREATE INDEX chamado_areas_area ON chamado_areas(area_id);

-- Trilha de auditoria de tudo o que acontece com o chamado
CREATE TABLE chamado_eventos (
  id         bigserial PRIMARY KEY,
  chamado_id uuid NOT NULL REFERENCES chamados(id) ON DELETE CASCADE,
  tipo       text NOT NULL,   -- criado, reenviado, a_caminho, concluido, cancelado, transferido, ...
  usuario_id uuid REFERENCES usuarios(id),
  area_id    uuid REFERENCES areas(id),
  detalhe    jsonb,
  criado_em  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chamado_eventos_chamado ON chamado_eventos(chamado_id, criado_em);

-- Acessos negados por area (para o gestor investigar)
CREATE TABLE auditoria_acessos (
  id         bigserial PRIMARY KEY,
  usuario_id uuid REFERENCES usuarios(id),
  acao       text NOT NULL,
  recurso    text NOT NULL,
  recurso_id text,
  criado_em  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE dispositivos_push (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  token      text NOT NULL UNIQUE,
  plataforma text NOT NULL,
  ultimo_uso timestamptz NOT NULL DEFAULT now()
);
