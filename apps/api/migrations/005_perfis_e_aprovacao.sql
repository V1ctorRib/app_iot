-- Plataforma nova (ADR-0005): perfis líder e painel, e aprovação do autocadastro.
-- As permissões de cada perfil ficam no código (src/modulos/permissoes/catalogo.ts), não no banco.

ALTER TABLE usuarios DROP CONSTRAINT usuarios_perfil_check;
ALTER TABLE usuarios ADD CONSTRAINT usuarios_perfil_check
  CHECK (perfil IN ('agente', 'lider', 'gestor', 'administrador', 'painel'));

-- Quem se cadastra sozinho espera um líder ou o administrador aprovar.
ALTER TABLE usuarios ADD COLUMN aprovacao text NOT NULL DEFAULT 'aprovado'
  CHECK (aprovacao IN ('pendente', 'aprovado', 'recusado'));
ALTER TABLE usuarios ADD COLUMN area_solicitada_id uuid REFERENCES areas(id);
ALTER TABLE usuarios ADD COLUMN aprovacao_decidida_por uuid REFERENCES usuarios(id);
ALTER TABLE usuarios ADD COLUMN aprovacao_decidida_em timestamptz;
ALTER TABLE usuarios ADD COLUMN desativado_em timestamptz;

CREATE INDEX usuarios_pendentes ON usuarios (area_solicitada_id) WHERE aprovacao = 'pendente';

UPDATE usuarios SET desativado_em = now() WHERE NOT ativo;

-- Agente que se cadastrou e ainda não escolheu a área: vira pendente (escolhe e espera aprovação).
UPDATE usuarios u SET aprovacao = 'pendente'
 WHERE u.perfil = 'agente'
   AND NOT EXISTS (SELECT 1 FROM usuario_areas ua WHERE ua.usuario_id = u.id);
