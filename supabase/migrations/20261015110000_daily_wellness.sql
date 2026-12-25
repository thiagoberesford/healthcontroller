-- Diário: expansão de wellness do Suunto (map_daily em suunto_sync.py).
-- Minutos de sono por estágio; score/eficiência derivados; SpO2 e FC mínima
-- quando o relógio os regista; body_resources = equilíbrio de recuperação.
alter table public.daily
  add column if not exists spo2_avg real,
  add column if not exists hr_min int,
  add column if not exists sleep_score real,
  add column if not exists sleep_efficiency real,
  add column if not exists deep_min int,
  add column if not exists light_min int,
  add column if not exists rem_min int,
  add column if not exists awake_min int,
  add column if not exists sleep_onset_min int,
  add column if not exists body_resources real;

-- sem novas políticas: daily já tem "read daily" para authenticated; a
-- escrita é dos scripts (source='suunto'); o merge garmin/suunto é no cliente.
