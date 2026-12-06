-- Avisos da operacao (ADR-0007): o que antes era so um evento no WebSocket vira uma linha, que fica
-- aberta ate alguem resolver ou ate a condicao voltar ao normal. Enquanto aberto, a mesma `chave`
-- (ex.: botoeira_offline:<sala>) soma ocorrencias no mesmo aviso, em vez de abrir outro.
CREATE TABLE avisos (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo          text NOT NULL CHECK (tipo IN ('sem_rota', 'botoeira_offline', 'sala_sem_chamado',
                  'botoeira_desvinculada', 'broker', 'cadastro_pendente', 'escalonamento', 'botoeira_nova')),
  chave         text NOT NULL,
  severidade    text NOT NULL CHECK (severidade IN ('info', 'atencao', 'critico')),
  -- vazio: aviso da operacao toda, so para quem ve todas as areas
  area_ids      uuid[] NOT NULL DEFAULT '{}',
  sala_id       uuid REFERENCES salas (id) ON DELETE SET NULL,
  chamado_id    uuid REFERENCES chamados (id) ON DELETE SET NULL,
  usuario_id    uuid REFERENCES usuarios (id) ON DELETE SET NULL,
  titulo        text NOT NULL,
  texto         text NOT NULL,
  dados         jsonb NOT NULL DEFAULT '{}',
  ocorrencias   integer NOT NULL DEFAULT 1,
  criado_em     timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  resolvido_em  timestamptz,
  resolvido_por uuid REFERENCES usuarios (id) ON DELETE SET NULL,
  resolucao     text CHECK (resolucao IN ('pessoa', 'condicao_normalizada')),
  nota          text CHECK (char_length(nota) <= 500),
  CHECK ((resolvido_em IS NULL) = (resolucao IS NULL))
);
CREATE UNIQUE INDEX avisos_chave_aberta ON avisos (chave) WHERE resolvido_em IS NULL;
CREATE INDEX avisos_abertos ON avisos (atualizado_em DESC) WHERE resolvido_em IS NULL;
CREATE INDEX avisos_resolvidos ON avisos (resolvido_em DESC) WHERE resolvido_em IS NOT NULL;
CREATE INDEX avisos_areas ON avisos USING gin (area_ids);
CREATE INDEX avisos_chamado ON avisos (chamado_id) WHERE chamado_id IS NOT NULL;
