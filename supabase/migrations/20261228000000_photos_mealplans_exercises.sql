-- Fotos de progresso (bucket próprio, igual ao 'shoes'), meal plans do utilizador
-- e exercícios guardados da biblioteca wger.

-- bucket para as fotos de progresso (público de leitura; path = <user_id>/<ficheiro>)
insert into storage.buckets (id, name, public, allowed_mime_types)
values ('progress-photos', 'progress-photos', true, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

drop policy if exists "progress-photos upload" on storage.objects;
create policy "progress-photos upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "progress-photos delete" on storage.objects;
create policy "progress-photos delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "progress-photos read" on storage.objects;
create policy "progress-photos read" on storage.objects
  for select to authenticated
  using (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- Meal plans: modelos de refeição reutilizáveis (itens + totais em JSON)
create table if not exists public.meal_plans (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  items jsonb not null default '[]'::jsonb,
  totals jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.meal_plans enable row level security;

drop policy if exists "read meal_plans" on public.meal_plans;
create policy "read meal_plans" on public.meal_plans
  for select to authenticated using (true);

drop policy if exists "insert meal_plans" on public.meal_plans;
create policy "insert meal_plans" on public.meal_plans
  for insert to authenticated with check (true);

drop policy if exists "delete meal_plans" on public.meal_plans;
create policy "delete meal_plans" on public.meal_plans
  for delete to authenticated using (true);

-- Exercícios guardados pelo utilizador a partir da biblioteca wger
create table if not exists public.exercises_custom (
  id uuid primary key default gen_random_uuid(),
  wger_id int,
  name text not null,
  category text,
  muscles text,
  equipment text,
  description text,
  image_url text,
  created_at timestamptz not null default now()
);

alter table public.exercises_custom enable row level security;

drop policy if exists "read exercises_custom" on public.exercises_custom;
create policy "read exercises_custom" on public.exercises_custom
  for select to authenticated using (true);

drop policy if exists "insert exercises_custom" on public.exercises_custom;
create policy "insert exercises_custom" on public.exercises_custom
  for insert to authenticated with check (true);

drop policy if exists "delete exercises_custom" on public.exercises_custom;
create policy "delete exercises_custom" on public.exercises_custom
  for delete to authenticated using (true);
