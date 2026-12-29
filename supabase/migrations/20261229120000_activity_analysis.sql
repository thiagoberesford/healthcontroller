-- Análise por atividade (calculada pelo analysis_sync): zonas por FC máx do
-- utilizador, GAP, HR drift e best efforts por atividade. Tabela separada porque
-- o activity_details guarda jsonb grande (séries/polyline) e reescrevê-lo todo
-- por cada campo de análise era caro.
create table if not exists public.activity_analysis (
  source text not null,
  source_key text not null,
  zones jsonb,             -- [{label, seconds}]
  gap jsonb,               -- {pace_s, delta_s}  (s/km ajustado à inclinação)
  hr_drift_bpm real,
  best_efforts jsonb,      -- {seconds: dist_m}
  updated_at timestamptz not null default now(),
  primary key (source, source_key)
);

alter table public.activity_analysis enable row level security;
drop policy if exists "rw activity_analysis" on public.activity_analysis;
create policy "rw activity_analysis" on public.activity_analysis
  as permissive for all to authenticated using (true) with check (true);
