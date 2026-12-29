-- Rotas recorrentes detetadas pelo routes_sync (agrupamento determinístico:
-- grelha do ponto de partida + bucket de distância). Esforços por rota em
-- activity_routes (liga atividade -> rota).
create table if not exists public.routes (
  id bigint generated always as identity primary key,
  label text not null default '',
  start_lat double precision not null,
  start_lng double precision not null,
  dist_bucket_km real not null,
  count int not null default 0,
  best_s real,
  last_date date,
  polyline jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.activity_routes (
  source text not null,
  source_key text not null,
  route_id bigint not null references public.routes(id) on delete cascade,
  primary key (source, source_key)
);

create index if not exists routes_count_idx on public.routes (count desc);
create index if not exists activity_routes_route_idx on public.activity_routes (route_id);

alter table public.routes enable row level security;
drop policy if exists "read routes" on public.routes;
create policy "read routes" on public.routes for select to authenticated using (true);

alter table public.activity_routes enable row level security;
drop policy if exists "read activity_routes" on public.activity_routes;
create policy "read activity_routes" on public.activity_routes for select to authenticated using (true);
