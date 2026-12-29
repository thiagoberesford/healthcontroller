-- Meteorologia histórica por atividade (Open-Meteo Archive, via weather_sync.py):
-- temp_c, humidity_pct, wind_kmh, wind_dir_deg, precip_mm, cloud_pct no início da atividade.
alter table public.activities add column if not exists weather jsonb;
create index if not exists activities_weather_missing_idx on public.activities (start)
  where weather is null;
