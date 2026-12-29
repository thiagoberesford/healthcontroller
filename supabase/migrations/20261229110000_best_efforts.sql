-- Best efforts (curva tempo -> melhor distância), recorde por duração:
-- o analysis_sync só grava quando bate o recorde (running max), pelo que
-- a tabela também é a evolução temporal dos melhores efforts.
create table if not exists public.best_efforts (
  seconds int primary key,          -- 30, 60, 120, 300, 600, 1200, 1800, 3600, 7200
  dist_m real not null,
  source text not null,
  source_key text not null,
  date date not null,
  updated_at timestamptz not null default now()
);

create index if not exists best_efforts_date_idx on public.best_efforts (date);

alter table public.best_efforts enable row level security;
drop policy if exists "read best_efforts" on public.best_efforts;
create policy "read best_efforts" on public.best_efforts
  for select to authenticated using (true);
