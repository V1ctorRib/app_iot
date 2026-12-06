-- Tutorial guiado (ADR-0010): quem já viu, ou pulou, cada tutorial e em qual versão. Fica no
-- servidor, e não no aparelho, para quem viu no APK não ver de novo no navegador.
CREATE TABLE tutoriais_vistos (
  usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  tutorial   text NOT NULL CHECK (tutorial IN ('app', 'console')),
  versao     integer NOT NULL CHECK (versao >= 1),
  pulado     boolean NOT NULL DEFAULT false,
  visto_em   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_id, tutorial)
);
