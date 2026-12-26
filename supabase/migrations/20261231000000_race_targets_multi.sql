-- Provas-alvo múltiplas (2026-12-26): a tabela passa de "uma linha, id fixo
-- 'target'" para várias linhas com id uuid. RLS continua owner-only (is_allowed).
alter table public.race_targets drop constraint if exists race_targets_single;
alter table public.race_targets alter column id drop default;
alter table public.race_targets alter column id set default gen_random_uuid()::text;

drop policy if exists "read race_targets" on public.race_targets;
create policy "read race_targets" on public.race_targets
  for select to authenticated using (public.is_allowed());

drop policy if exists "insert race_targets" on public.race_targets;
create policy "insert race_targets" on public.race_targets
  for insert to authenticated with check (public.is_allowed());

drop policy if exists "update race_targets" on public.race_targets;
create policy "update race_targets" on public.race_targets
  for update to authenticated using (public.is_allowed()) with check (public.is_allowed());

drop policy if exists "delete race_targets" on public.race_targets;
create policy "delete race_targets" on public.race_targets
  for delete to authenticated using (public.is_allowed());
