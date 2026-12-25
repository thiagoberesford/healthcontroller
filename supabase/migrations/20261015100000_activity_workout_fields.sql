-- Treinos: campos de detalhe do Suunto (map_workout em suunto_sync.py).
-- Velocidades em m/s (mesma unidade do SML e do fmtPace do frontend);
-- cadências em spm; potência em W; altitudes/desníveis em m.
alter table public.activities
  add column if not exists max_hr int,
  add column if not exists min_hr int,
  add column if not exists avg_speed real,
  add column if not exists max_speed real,
  add column if not exists ascent real,
  add column if not exists descent real,
  add column if not exists max_altitude real,
  add column if not exists avg_cadence real,
  add column if not exists max_cadence real,
  add column if not exists avg_power real,
  add column if not exists max_power real,
  add column if not exists steps int,
  add column if not exists notes text;

-- sem novas políticas: activities já tem "read activities" para authenticated
-- e a escrita continua a ser só dos scripts (source='suunto'); o arquivo
-- Garmin permanece congelado.
