-- Prova-alvo (countdown na Visão geral): uma única linha ativa.
-- id fixo em 'target' + check: garante "one active target" sem app-level rules.
create table if not exists public.race_targets (
  id text primary key default 'target',
  name text not null,
  race_date date not null,
  distance_km real not null,
  created_at timestamptz not null default now(),
  constraint race_targets_single check (id = 'target')
);

alter table public.race_targets enable row level security;

drop policy if exists "read race_targets" on public.race_targets;
create policy "read race_targets" on public.race_targets
  for select to authenticated using (true);

drop policy if exists "insert race_targets" on public.race_targets;
create policy "insert race_targets" on public.race_targets
  for insert to authenticated with check (true);

drop policy if exists "update race_targets" on public.race_targets;
create policy "update race_targets" on public.race_targets
  for update to authenticated using (true) with check (true);

drop policy if exists "delete race_targets" on public.race_targets;
create policy "delete race_targets" on public.race_targets
  for delete to authenticated using (true);
