-- Insight diário gerado por LLM (edge function daily-insight, chamada pelo cliente
-- com o JWT do utilizador; RLS aplica-se). Uma linha por dia.
create table if not exists public.insights (
  date date primary key,
  text text not null,
  created_at timestamptz not null default now()
);

alter table public.insights enable row level security;
drop policy if exists "rw insights" on public.insights;
create policy "rw insights" on public.insights
  as permissive for all to authenticated using (true) with check (true);
