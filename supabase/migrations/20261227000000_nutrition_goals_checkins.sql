-- Metas de nutrição editáveis pelo utilizador (uma única linha, id fixo 'target')
-- e check-in diário (disposição 1-5 + nota livre).
create table if not exists public.nutrition_goals (
  id text primary key default 'target',
  kcal int not null,
  protein_g real not null,
  carbs_g real not null,
  fat_g real not null,
  updated_at timestamptz not null default now(),
  constraint nutrition_goals_single check (id = 'target')
);

alter table public.nutrition_goals enable row level security;

drop policy if exists "read nutrition_goals" on public.nutrition_goals;
create policy "read nutrition_goals" on public.nutrition_goals
  for select to authenticated using (true);

drop policy if exists "insert nutrition_goals" on public.nutrition_goals;
create policy "insert nutrition_goals" on public.nutrition_goals
  for insert to authenticated with check (true);

drop policy if exists "update nutrition_goals" on public.nutrition_goals;
create policy "update nutrition_goals" on public.nutrition_goals
  for update to authenticated using (true) with check (true);

drop policy if exists "delete nutrition_goals" on public.nutrition_goals;
create policy "delete nutrition_goals" on public.nutrition_goals
  for delete to authenticated using (true);

-- Check-in diário: uma linha por dia (pk = date), disposição 1-5 + nota opcional.
create table if not exists public.checkins (
  date date primary key,
  mood int not null check (mood between 1 and 5),
  note text,
  updated_at timestamptz not null default now()
);

alter table public.checkins enable row level security;

drop policy if exists "read checkins" on public.checkins;
create policy "read checkins" on public.checkins
  for select to authenticated using (true);

drop policy if exists "insert checkins" on public.checkins;
create policy "insert checkins" on public.checkins
  for insert to authenticated with check (true);

drop policy if exists "update checkins" on public.checkins;
create policy "update checkins" on public.checkins
  for update to authenticated using (true) with check (true);

drop policy if exists "delete checkins" on public.checkins;
create policy "delete checkins" on public.checkins
  for delete to authenticated using (true);
