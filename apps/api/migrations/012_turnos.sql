-- Turnos (ADR-0007): quem esta em servico recebe o push dos chamados (com a regra de quem recebe
-- quando ninguem esta). O turno guarda o retrato das areas do inicio; trocar de area fecha e abre
-- outro. `periodo` serve para a analise (pessoas por hora, chamados sem ninguem em servico).
CREATE TABLE turnos (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id    uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  inicio        timestamptz NOT NULL DEFAULT now(),
  fim           timestamptz,
  encerrado_por text CHECK (encerrado_por IN ('proprio', 'logout', 'sessoes_encerradas', 'desativacao',
                  'areas_alteradas', 'expirado')),
  periodo       tstzrange GENERATED ALWAYS AS (tstzrange(inicio, fim, '[)')) STORED,
  CHECK ((fim IS NULL) = (encerrado_por IS NULL)),
  CHECK (fim IS NULL OR fim >= inicio)
);
CREATE UNIQUE INDEX turnos_um_aberto ON turnos (usuario_id) WHERE fim IS NULL;
CREATE INDEX turnos_periodo ON turnos USING gist (periodo);

CREATE TABLE turno_areas (
  turno_id uuid NOT NULL REFERENCES turnos (id) ON DELETE CASCADE,
  area_id  uuid NOT NULL REFERENCES areas (id) ON DELETE CASCADE,
  PRIMARY KEY (turno_id, area_id)
);
CREATE INDEX turno_areas_area ON turno_areas (area_id);
