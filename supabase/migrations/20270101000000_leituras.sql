-- Leituras 2027: estado por utilizador (jsonb), RLS owner-only via is_allowed()
-- (mesmo padrão do hardening de 2026-12-25). A edge function "leituras" lê/escreve
-- aqui com o JWT do utilizador; o cliente chama via supabase.functions.invoke.
create table if not exists public.leituras_state (
  uid uuid primary key references auth.users (id) on delete cascade,
  state jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.leituras_state enable row level security;
revoke all on public.leituras_state from anon, authenticated;

drop policy if exists "read leituras_state" on public.leituras_state;
create policy "read leituras_state" on public.leituras_state
  for select to authenticated using (public.is_allowed() and uid = auth.uid());

drop policy if exists "insert leituras_state" on public.leituras_state;
create policy "insert leituras_state" on public.leituras_state
  for insert to authenticated with check (public.is_allowed() and uid = auth.uid());

drop policy if exists "update leituras_state" on public.leituras_state;
create policy "update leituras_state" on public.leituras_state
  for update to authenticated using (public.is_allowed() and uid = auth.uid()) with check (public.is_allowed() and uid = auth.uid());

drop policy if exists "delete leituras_state" on public.leituras_state;
create policy "delete leituras_state" on public.leituras_state
  for delete to authenticated using (public.is_allowed() and uid = auth.uid());
