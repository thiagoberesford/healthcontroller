-- HARDENING (2026-12-25): todas as políticas eram "using (true) to authenticated",
-- ou seja, qualquer conta registada no projeto lia/escrevia TODOS os dados de
-- saúde. Passam a exigir que o JWT seja o dono (auth.uid() em allowed_users).
--
-- allowed_users tem RLS ativa e nenhuma policy: só o service role (postgres)
-- a consegue ler/escrever. A bootstrap mete lá o primeiro user registado
-- (o dono); se houver contas estranhas, apaga-as:
--   delete from public.allowed_users where uid <> '<uid do dono>';

create table if not exists public.allowed_users (
  uid uuid primary key
);

alter table public.allowed_users enable row level security;
revoke all on public.allowed_users from anon, authenticated;

-- o primeiro utilizador registado é o dono da app (single-user)
insert into public.allowed_users (uid)
  select id from auth.users order by created_at asc limit 1
on conflict (uid) do nothing;

-- security definer (owner = postgres): lê allowed_users ignorando o RLS dela,
-- para poder ser usado dentro das policies sem recursão
create or replace function public.is_allowed() returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (select 1 from public.allowed_users where uid = auth.uid())
$$;

revoke execute on function public.is_allowed() from public;
grant execute on function public.is_allowed() to authenticated;

-- reescreve todas as policies das tabelas public com using/with check = is_allowed()
do $$
declare
  spec record;
begin
  for spec in
    select * from (values
      -- (tabela, nome da policy, operação, using, with check)
      ('activities',          'read activities',          'select', null, null),
      ('activities',          'insert manual activities', 'insert', null, 'public.is_allowed() and source = ''manual'''),
      ('activities',          'delete manual activities', 'delete', 'public.is_allowed() and source = ''manual''', null),
      ('activities',          'update manual activities', 'update', 'public.is_allowed() and source = ''manual''', 'public.is_allowed() and source = ''manual'''),
      ('activity_details',    'read activity_details',    'select', null, null),
      ('activity_notes',      'rw activity_notes',        'all',    null, null),
      ('body_metrics',        'body_metrics all',         'all',    null, null),
      ('checkins',            'read checkins',            'select', null, null),
      ('checkins',            'insert checkins',          'insert', null, null),
      ('checkins',            'update checkins',          'update', null, null),
      ('checkins',            'delete checkins',          'delete', null, null),
      ('daily',               'read daily',               'select', null, null),
      ('exercises_custom',    'read exercises_custom',    'select', null, null),
      ('exercises_custom',    'insert exercises_custom',  'insert', null, null),
      ('exercises_custom',    'delete exercises_custom',  'delete', null, null),
      ('foods',               'read foods',               'select', null, null),
      ('foods',               'insert foods',             'insert', null, null),
      ('foods',               'update foods',             'update', null, null),
      ('garmin_activities',   'read garmin_activities',   'select', null, null),
      ('garmin_daily',        'read garmin_daily',        'select', null, null),
      ('guide_push_queue',    'read guide_push_queue',    'select', null, null),
      ('guide_push_queue',    'insert guide_push_queue',  'insert', null, null),
      ('hydration',           'rw hydration',             'all',    null, null),
      ('meal_plans',          'read meal_plans',          'select', null, null),
      ('meal_plans',          'insert meal_plans',        'insert', null, null),
      ('meal_plans',          'delete meal_plans',        'delete', null, null),
      ('meals',               'meals all',                'all',    null, null),
      ('monthly_goal',        'rw monthly_goal',          'all',    null, null),
      ('nutrition_goals',     'read nutrition_goals',     'select', null, null),
      ('nutrition_goals',     'insert nutrition_goals',   'insert', null, null),
      ('nutrition_goals',     'update nutrition_goals',   'update', null, null),
      ('nutrition_goals',     'delete nutrition_goals',   'delete', null, null),
      ('personal_records',    'read personal_records',    'select', null, null),
      ('planned_done',        'read planned_done',        'select', null, null),
      ('planned_done',        'insert planned_done',      'insert', null, null),
      ('planned_done',        'update planned_done',      'update', null, null),
      ('planned_done',        'delete planned_done',      'delete', null, null),
      ('planned_overrides',   'read planned_overrides',   'select', null, null),
      ('planned_overrides',   'insert planned_overrides', 'insert', null, null),
      ('planned_overrides',   'update planned_overrides', 'update', null, null),
      ('planned_overrides',   'delete planned_overrides', 'delete', null, null),
      ('planned_workouts',    'read planned_workouts',    'select', null, null),
      ('race_targets',        'read race_targets',        'select', null, null),
      ('race_targets',        'insert race_targets',      'insert', null, null),
      ('race_targets',        'update race_targets',      'update', null, null),
      ('race_targets',        'delete race_targets',      'delete', null, null),
      ('shoe_assignments',    'rw shoe_assignments',      'all',    null, null),
      ('shoes',               'rw shoes',                 'all',    null, null),
      ('strength_sets',       'rw strength_sets',         'all',    null, null),
      ('training_load',       'read training_load',       'select', null, null)
    ) as v(tbl, name, op, using_expr, check_expr)
  loop
    execute format('drop policy if exists %I on public.%I', spec.name, spec.tbl);
    execute format(
      'create policy %I on public.%I for %s to authenticated%s%s',
      spec.name, spec.tbl, spec.op,
      -- USING não se aplica a INSERT
      case when spec.op = 'insert' then ''
           else ' using (' || coalesce(spec.using_expr, 'public.is_allowed()') || ')' end,
      case when coalesce(spec.check_expr,
             case when spec.op in ('insert', 'update', 'all') then 'public.is_allowed()' else null end) is not null
        then ' with check (' || coalesce(spec.check_expr,
             case when spec.op in ('insert', 'update', 'all') then 'public.is_allowed()' else null end) || ')'
        else '' end
    );
  end loop;
end $$;

-- Storage: buckets de fotos passam a PRIVADOS (eram public=true: qualquer pessoa
-- com o URL lia as fotos sem autenticação). progress-photos já tinha policies
-- por pasta do uid; shoes não tinha read (usava o bucket público) — ganha uma.
update storage.buckets set public = false where id in ('shoes', 'progress-photos');

drop policy if exists "shoes read" on storage.objects;
create policy "shoes read" on storage.objects
  for select to authenticated
  using (bucket_id = 'shoes' and public.is_allowed());

drop policy if exists "shoes upload" on storage.objects;
create policy "shoes upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'shoes' and public.is_allowed());

drop policy if exists "shoes delete" on storage.objects;
create policy "shoes delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'shoes' and public.is_allowed());
