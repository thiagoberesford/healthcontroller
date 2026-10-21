-- Marcação manual de treinos planeados como feitos (ou não feitos).
-- O campo data.done vem do Treinus; este override permite ao utilizador
-- decidir (ex.: treino feito fora do plano, ou planeado não executado).
create table if not exists public.planned_done (
  id text primary key,           -- = planned_workouts.id
  done boolean not null,
  updated_at timestamptz not null default now()
);

alter table public.planned_done enable row level security;

drop policy if exists "read planned_done" on public.planned_done;
create policy "read planned_done" on public.planned_done
  for select to authenticated using (true);

drop policy if exists "insert planned_done" on public.planned_done;
create policy "insert planned_done" on public.planned_done
  for insert to authenticated with check (true);

drop policy if exists "update planned_done" on public.planned_done;
create policy "update planned_done" on public.planned_done
  for update to authenticated using (true) with check (true);

drop policy if exists "delete planned_done" on public.planned_done;
create policy "delete planned_done" on public.planned_done
  for delete to authenticated using (true);
