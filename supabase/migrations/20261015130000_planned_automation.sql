-- Automações do sync sobre o plano (sem tocar no fluxo de push para o relógio).
--
-- 1) planned_done.auto: distingue "cumprido" detetado pelo sync de "marcado à
--    mão" pelo utilizador. A automação NUNCA altera linhas existentes (um
--    done=false manual fica como está); só insere onde não há linha.
alter table public.planned_done add column if not exists auto boolean not null default false;

-- 2) planned_overrides: além de remarcar, passa a poder carregar uma SUGESTÃO
--    de troca por treino fácil (readiness baixa). Numa sugestão o new_date é a
--    própria data do treino (a coluna é NOT NULL); suggested põe-na à parte.
alter table public.planned_overrides add column if not exists suggested boolean not null default false;
alter table public.planned_overrides add column if not exists reason text;

create index if not exists planned_overrides_suggested_idx
  on public.planned_overrides (suggested);

-- políticas inalteradas: planned_done e planned_overrides já têm
-- select/insert/update/delete para authenticated.
