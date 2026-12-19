-- Ligas iniciales (7). fuente_id = 'fotmob:<leagueId>'. Idempotente.
insert into ligas (slug, nombre, pais, nivel, tipo, fuente_id, activa, orden) values
  ('premier-league',     'Premier League',      'Inglaterra', 1, 'liga', 'fotmob:47',  true, 1),
  ('laliga',             'LaLiga EA Sports',    'España',     1, 'liga', 'fotmob:87',  true, 2),
  ('serie-a',            'Serie A',             'Italia',     1, 'liga', 'fotmob:55',  true, 3),
  ('bundesliga',         'Bundesliga',          'Alemania',   1, 'liga', 'fotmob:54',  true, 4),
  ('ligue-1',            'Ligue 1',             'Francia',    1, 'liga', 'fotmob:53',  true, 5),
  ('championship',       'EFL Championship',    'Inglaterra', 2, 'liga', 'fotmob:48',  true, 6),
  ('laliga-hypermotion', 'LaLiga Hypermotion',  'España',     2, 'liga', 'fotmob:140', true, 7)
on conflict (slug) do update set
  nombre = excluded.nombre, pais = excluded.pais, nivel = excluded.nivel,
  tipo = excluded.tipo, fuente_id = excluded.fuente_id, orden = excluded.orden;
