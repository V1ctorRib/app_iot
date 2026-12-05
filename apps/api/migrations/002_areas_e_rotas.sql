-- Areas e tabela de rotas iniciais (secao 3). Editaveis depois pelo administrador.
-- Decisao confirmada: ar-condicionado fica com a Seguranca.

INSERT INTO areas (codigo, nome) VALUES
  ('seguranca',  'Segurança'),
  ('manutencao', 'Manutenção'),
  ('limpeza',    'Limpeza'),
  ('ti',         'TI'),
  ('gestao',     'Gestão'),
  ('triagem',    'Triagem');

INSERT INTO rotas (padrao, area_id)
SELECT r.padrao, a.id
FROM (VALUES
  ('ar_*',       'seguranca'),
  ('apoio',      'seguranca'),
  ('manut_*',    'manutencao'),
  ('limpeza',    'limpeza'),
  ('ti',         'ti'),
  ('emergencia', 'seguranca'),
  ('emergencia', 'gestao')
) AS r(padrao, area)
JOIN areas a ON a.codigo = r.area;

-- Sala da PoC (mesmo SALA_ID do firmware)
INSERT INTO salas (codigo, nome) VALUES ('sala-03', 'Sala 03');
INSERT INTO botoeiras (sala_id) SELECT id FROM salas WHERE codigo = 'sala-03';
