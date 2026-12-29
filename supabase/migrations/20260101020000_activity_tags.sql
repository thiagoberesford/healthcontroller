-- Tags por atividade (item 19: etiquetas + pesquisa). Uma linha por (atividade, tag).
create table if not exists public.activity_tags (
  source text not null,
  source_key text not null,
  tag text not null,
  created_at timestamptz not null default now(),
  primary key (source, source_key, tag)
);

create index if not exists activity_tags_tag_idx on public.activity_tags (tag);
alter table public.activity_tags enable row level security;
drop policy if exists "rw activity_tags" on public.activity_tags;
create policy "rw activity_tags" on public.activity_tags
  as permissive for all to authenticated using (true) with check (true);
