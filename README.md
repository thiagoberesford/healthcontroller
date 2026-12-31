# Health Controller

App pessoal de saúde: **treinos, sono, corpo, nutrição e ténis** — 7 anos de histórico Garmin
(arquivo congelado), **Suunto** como fonte diária, plano de treinos do **Treinus** com push
aprovado para o relógio, pesagens automáticas da balança Xiaomi, parser de refeições com LLM
e **treinador conversacional** com function calling.

**https://thiagoberesford.github.io/healthcontroller/** — PWA (instalável no telemóvel, tabs
no fundo e modais como bottom sheets), login obrigatório.

## Funcionalidades

### Treinos
- **Layout v4**: sem sidebar — separadores como pills acima do título e menu de
  definições (conta, tema, export/import, atualizar) no botão de engrenagem; fundo
  animado com pista laranja e avatar a correr (tema dark cinza-preto por defeito)
- **Duas fontes unificadas**: arquivo completo do Garmin Connect (**1.437 atividades desde
  2019**, métricas diárias de 2.656 dias — **congelado em 04/10/2026: só leitura do snapshot
  local, sync e token OAuth desativados**) + **Suunto em direto** (treinos, passos, kcal
  ativas, sono — com sonecas contadas no total diário, HRV — sync a cada 30 min via
  `suuntool`); merge por campo, sem buracos
- Filtros por período: hoje / 7d / 30d / 90d / 1 ano / tudo / **intervalo personalizado**;
  stats vs. período anterior; gráfico de km por dia e **evolução VO₂máx**
- **Treino manual**: clicar num dia do calendário (ou no "+") abre o formulário de
  treino manual (tipo, duração, km, kcal, FC, notas) — grava em `activities` com
  `source='manual'` (RLS permite insert/delete só em linhas manuais; os registos
  manuais aparecem com etiqueta "manual" e podem apagar-se). Migração
  `20261229000000_manual_activities.sql` (aplicada)
- **Biblioteca de exercícios**: dentro do modal de treino manual, pesquisa na API
  pública [wger](https://wger.de) em português e "guardar" nos **meus exercícios**
  (tabela `exercises_custom`)
- **Calendário mensal** ao lado do plano: círculos por dia (laranja treino feito, teal
  planeado, verde plano cumprido), resumo do mês (dias ativos/km/horas), clique num dia
  abre os treinos; vista "Calendário" em página inteira como alternativa
- **Detalhe de cada atividade** (clicável): mapa Leaflet com o traçado, splits por km,
  zonas Z1-Z5, estrutura do treino em texto ("aquecimento + 10 intervalos de 2m + desaquecimento"),
  **RPE/feeling pós-treino** editável e **rotinas de força** (séries × reps × peso, com
  lembrete do último treino)
- **Métricas de treino ricas** (Suunto): FC máx/mín, ritmo médio e máximo (ou km/h fora de
  corrida), elevação com desnível, cadência e potência médias no cabeçalho; e os gráficos
  por série do SML — **perfil de elevação, ritmo no tempo, cadência, potência, SpO₂ e HRV**
  (~2 s de resolução, gráfico só quando o sensor grava a série)
- **Melhores marcas oficiais** (1 km, 1 milha, 5/10 km, meia, maratona) — cards clicáveis
- **Mapa de percursos** (todas as polylines num único mapa, filtros por período/tipo) e
  **Relatório anual** (km, sessões, consistência, km por sapatilha, recordes do ano)

### Camada analítica (calculada no sync, o frontend só lê)
- **TSS oficial do Suunto** por atividade; TRIMP de Banister para o arquivo Garmin
- **CTL (42d) / ATL (7d) / TSB** + rácio agudo:crónico com zona de risco — gráfico
  "Forma" na Visão Geral (14d visíveis, cálculo sobre todo o histórico)
- **Readiness diário** (sono + HRV + TSB + carga aguda) como numeral herói + sparkline
  e mensagem ("dia para treino forte" / "moderado" / "recuperação") no cartão "hoje"
- **Banda pessoal de HRV** (baseline 60d recalculada no sync) com estado colorido
- **Race predictor** (Riegel + VO₂máx): 5k/10k/meia/maratona, com evolução temporal
- Streak de dias ativos + **meta mensal de km** editável

### Plano de treinos (Treinus → site → relógio)
- **Plano autoritativo direto da API do Treinus** (reverse-engineered da app Android):
  briefing completo do treinador, tipo, duração estimada — sempre atualizado
- Card "Plano · Treinus" com os treinos futuros (nome com data: "Rodagem Alternada qui 08/10")
- **Fluxo aprovado pelo utilizador**: nada vai para o relógio sem clique no site
  ("→ relógio") → fila no Supabase → worker no Mac (LaunchAgent, 5 min) → guia SuuntoPlus
  na conta → badge "no relógio" (auto-refresh); idempotente a cliques repetidos
- Guias construídas a partir dos segmentos estruturados do Treinus (aquecimento,
  repetições N×, arrefecimento) com contagem decrescente e voltas automáticas
- Treinos executados seguem a guia no relógio; o site compara plano vs. feito
- **Automações do plano**: o sync fecha sozinho os treinos cumpridos (mesma data e tipo
  compatível — nunca sobrepõe uma marcação manual) e sugere trocar por um treino fácil
  quando a prontidão está abaixo de 50 com treino duro marcado. **Tudo manual até ao
  relógio**: a sugestão é só um badge no cartão do plano

### Ginásio (plano ABC → relógio)
- Treinos A/B/C (7 exercícios, 45s trabalho / 75s descanso, bike final) como guias
  cronometradas — mesmo fluxo aprovado do Treinus: clique "→ relógio" no site →
  fila → worker → guia "Ginásio A/B/C" no relógio; card com exercícios expandível
  e plano editável em `backend/data/gym_plan.json`

### Corpo (balança Xiaomi Mi Body Composition Scale 2)
- Leitura **Bluetooth direta no Mac** (`scale_listener.py` + LaunchAgent): pisar a balança
  → aparece no site, sem app nem export
- Peso, impedância e composição (gordura, água, músculo esquelético, massa óssea,
  visceral) com as fórmulas do openScale — **validadas contra a app Mi Fitness**
- Uma pesagem por dia; a última com composição completa ganha; re-broadcasts e pesagens
  sem impedância válida são ignorados; controlo de peso começa em 03/10/2026
- **Fotos de progresso**: upload no separador Corpo (redimensionadas para 1280px) para o
  bucket `progress-photos` do Supabase Storage (path `<user_id>/…`, RLS por pasta);
  galeria com data e remoção — migração `20261228000000_photos_mealplans_exercises.sql`

### Ténis
- Aba própria: km por sapatilha, data de início de uso, estado (ativo/reformado)
- Atribuição de ténis por treino no detalhe da atividade; corridas sem ténis atribuído
  pedem confirmação; km por sapatilha no relatório anual

### Nutrição
- Base com **~2.3k alimentos** (Open Food Facts PT + **FatSecret via OAuth1** + **126
  genéricos/pratos curados pt-PT por 100g** — `backend/scripts/foods_genericos.py`, com
  migração `supabase/migrations/20261226000000_foods_genericos.sql` para aplicar no Supabase)
  que **se enriquece sozinha**: produtos validados ficam guardados
- **Autocomplete** sobre toda a base + **alimentos personalizados** (nome e macros editáveis)
- **Linguagem natural 100% IA** (Mistral, Edge Function `parse-meal`): "comi uma tosta de
  queijo e um galão de 250ml" → itens com macros reais quando há produto na base/FatSecret,
  estimativa ≈ quando não há; quantidades editáveis inline antes de guardar
- **Precisão reforçada (2026-12-25)**: pesquisa local por palavras (AND) sem injeção de
  wildcards, ranking que prefere genéricos curados sem marca, fallback para o rótulo,
  porções por omissão da base (`portion`), validação Atwater (4P+4C+9F) em todos os itens —
  estima do LLM inconsistente é corrigida e marcada para revisão; retry de JSON; badge
  **BD** (base local) / **FS** / **OFF** / **≈** mostra a origem de cada valor
- Deploy da edge function após alterar `supabase/functions/parse-meal/index.ts`
  (dashboard → Edge Functions → parse-meal)
- **Balanço calórico diário**: ingerido − kcal ativas (que já incluem treinos; sem double
  counting), com breakdown de kcal do treino no tooltip
- **Metas**: 1.800 kcal/dia e 1,6 g proteína/kg (base científica para perda de peso) como
  padrão calculado — **editáveis e guardadas** na tabela `nutrition_goals`
  (migração `20261227000000_nutrition_goals_checkins.sql`); refeições agrupadas por dia;
  hidratação (meta 3L) no mesmo separador
- **Check-in diário** na Visão geral: disposição 1-5 + nota, com histórico de 7 dias
  (tabela `checkins`, mesma migração)
- **Planos de refeição**: "guardar como plano" nos itens pendentes guarda um modelo
  reutilizável (tabela `meal_plans`); "aplicar" repõe os itens para confirmar depressa
- **Import CSV** (botão na conta): deteta o tipo pelo cabeçalho —
  `data;peso;musculo;gordura;fonte` (corpo), `data;ml` (hidratação) ou
  `data;hora;texto;itens;kcal;proteina;carbo;gordura` (refeições); delimitador `;` ou `,`
- **Export dos dados** (botões na conta, sidebar e menu mobile): JSON completo ou CSV por
  dataset (daily, atividades, refeições, corpo, hidratação, carga, plano, check-ins)

### Treinador (coach chat)
- Chat flutuante em todas as abas com **streaming** e function calling contra o Supabase
  (JWT do utilizador — RLS aplicado): atividades, daily, corpo, refeições, hidratação,
  recordes e plano Treinus — responde com os números reais, nunca inventa

### Visão geral
- **Shell de dashboard**: sidebar de navegação em desktop (bottom tab bar em mobile),
  título de página próprio e conteúdo full-bleed — sem pílulas no topo
- **Linha herói**: anel grande de **prontidão** com glow por estado + mensagem e
  chips (ACR, TSB), anel de **sono** com estágios (profundo/leve/REM/acordado) e
  score/eficiência, e cartão **hoje** com o treino planeado + progresso do plano
  ("X de Y sessões feitas" em barra de vidro)
- **Faixa de 6 tiles** (passos, calorias ativas, HRV vs. banda, FC repouso, SpO₂,
  recursos corporais): etiqueta micro, numeral grande e sparkline em gradiente;
  clicáveis para o detalhe com período e comparação
- **Forma** (CTL/ATL/TSB + sequência + meta mensal de km) ao lado do gráfico de
  forma 14d; hidratação com barra de vidro
- **Bento "um ecrã"**: progresso do plano ("X de Y sessões planeadas feitas" + atrasos +
  badge de sugestão do sync), **contagem decrescente para a prova alvo** (timeline dos
  treinos até lá + previsões Riegel), **carga dos últimos 7 dias** em barras empilhadas por
  tipo, **carga por zona corporal** (silhueta frente/costas, estimativa a partir do tipo de
  treino e das séries de força, claramente rotulada) e mini-mapa do último percurso
- **Tabelas de dados** (atividades recentes, preditor de prova) com cabeçalho micro,
  hairline e numerais tabulares alinhados à direita
- Séries de 14 dias em gráficos grandes só onde há leitura a fazer (forma CTL/ATL/TSB,
  sono vs. FC repouso); o resto vive nas sparklines dos tiles
- **Todos os cards clicáveis** → modal com gráfico do período e **comparação de métricas**
  (eixos duplos, presets guardados)
- **Tema claro/escuro** com ícone; auto-refresh a cada 60s; mobile: bottom tab bar,
  conta colapsada num ícone, `theme-color` dinâmica
- **Look v3 (2026-12-25)**: dark azul-marinho com cartões de vidro (translúcidos +
  blur), anéis herói com glow (prontidão verde/âmbar/vermelho, sono), gráficos com
  preenchimento em gradiente, acentos vívidos como tokens; tema claro coerente —
  sistema em `DESIGN.md`

### Leituras 2027
- Separador próprio (**Leituras 2027**) dentro da mesma app: **visão geral** (4 KPIs,
  barras mensais de 2027, pie do estado dos livros, "a ler agora", próximos prazos),
  **livros** (grelha de BookCards com capas em gradiente, pesquisa/filtros, novo /
  adicionar vários), **artigos** (lista por prazo + **sync Zotero** bidirecional via
  backend — a key nunca está no frontend), **metas** (automáticas + manuais) e
  **cronograma 2027** (12 meses + linha do tempo). Detalhes em `docs/leituras-2027.md`
- Dados em `localStorage` (`leituras-2027-v1`, com seed e migração), sincronizados com
  `GET/PUT /api/leituras` quando o backend local está ligado; Zotero em
  `backend/.env` (`ZOTERO_API_KEY`, `ZOTERO_USER_ID`, …) — ver `docs/leituras-2027.md`
- Secção com regra visual própria: fundos claros e texto escuro (também nos gráficos)

## Arquitetura

```
┌─ GitHub Pages (React + Vite + Tailwind + Recharts + Leaflet, PWA)
│    └─ supabase-js (sessão Auth; RLS só para utilizadores autenticados)
│
├─ Supabase Postgres
│    activities (garmin congelado + suunto, tss) · daily (merge por campo)
│    activity_details (jsonb: polyline/HR/splits) · personal_records
│    training_load (tss/ctl/atl/tsb/acr/readiness/hrv/predições/streak)
│    activity_notes (rpe/feeling) · strength_sets · monthly_goal
│    body_metrics · meals · foods · hydration
│    shoes · shoe_assignments
│    planned_workouts (plano Treinus + push_status) · guide_push_queue
│    planned_done (feito manual/auto) · planned_overrides (remarcar/sugestão)
│    race_targets (prova alvo: countdown + previsões)
│
├─ Edge Functions (Deno)
│    parse-meal   → Mistral + FatSecret/OFF (keys em secrets)
│    coach-chat   → Mistral + function calling (7 ferramentas, RLS via JWT)
│
└─ Mac (scripts Python, backend/.env local; LaunchAgents)
     scale_listener.py       balança Xiaomi via BLE (contínuo)
     suunto_sync.py          treinos + wellness + guias (a cada 30 min)
     suunto_details.py       SML → detalhes por atividade (mapa/splits)
     training_load_sync.py   TSS/CTL/ATL/TSB/readiness/predições (após o suunto_sync)
     guide_push_worker.py    fila do site → guias no relógio (a cada 5 min)
     treinus_sync.py         plano autoritativo da API Treinus (a cada 30 min)
     treinus_guide_fix.py    reconstruir guias SuuntoPlus a partir do plano
     garmin_snapshot.py      export completo do Garmin (resumível; aposentado)
     garmin_details.py       detalhes por atividade + PRs + VO₂máx
     import_supabase.py      upsert idempotente de tudo → Supabase
     body_sync.py            import retrospetivo de pesagens (CSV/JSON)
     build_food_db.py        colheita do Open Food Facts + curadoria
```

O backend FastAPI é opcional (dev); a app funciona 100% serverless no Pages + Supabase.
O Mac é o único componente com "servidor": os LaunchAgents mantêm as fontes locais
(balança BLE, suuntool, Treinus) a alimentar o Supabase sem intervenção.

## Quickstart (dev)

```bash
# frontend
cd frontend && npm install && npm run dev   # proxy /api -> localhost:8000

# backend (opcional) — precisa de backend/.env (ver backend/.env.example):
# BACKEND_API_TOKEN, ALLOWED_ORIGINS e, para o sync Zotero, ZOTERO_API_KEY/ZOTERO_USER_ID
cd backend && pip install -e ".[dev]" && uvicorn app.main:app --reload
# testes do backend (incl. /api/leituras e /api/zotero, com respx):
cd backend && .venv/bin/python -m pytest tests/ -q

# scripts (precisam de backend/.env: credenciais Suunto/Treinus, SUPABASE_DB_URL)
cd backend && .venv/bin/python scripts/suunto_sync.py
```

## Estado das fases

- **Fase 1** (concluída): Pages + parser de refeições
- **Fase 2** (concluída): Supabase (persistência + Auth/RLS) + Garmin Connect
  (histórico completo; **arquivo congelado em 04/10/2026**)
- **Fase 3** (concluída): **Suunto** como fonte diária (treinos, wellness, detalhes SML) +
  **balança Xiaomi** + LLM na nutrição + hidratação + tema claro/escuro
- **Fase 4** (concluída): **Treinus** — plano no site com push aprovado para o relógio
- **Fase 5** (concluída): camada analítica (TSS/CTL/ATL/TSB, readiness, race predictor,
  morning report), coach chat, ténis, balanço calórico + metas, calendário, força,
  relatório anual, comparar métricas, heatmap de percursos, mobile PWA

## Segurança

- Login obrigatório (email/password Supabase Auth); todas as tabelas com RLS
  `authenticated` — chaves públicas no bundle não dão acesso a dados
- Signup público desativado; 2FA ativa no GitHub e no Supabase
- Edge Functions com CORS restrito ao domínio do Pages
- Credenciais (Suunto, Treinus, `SUPABASE_DB_URL`, `MISTRAL_API_KEY`, FatSecret,
  `ZOTERO_API_KEY`) apenas em `.env` local / secrets — nunca no repo; a key do Zotero
  nunca aparece nos logs do backend nem no bundle do frontend
- Garmin: arquivo congelado (04/10/2026) — a dependência `garminconnect` foi **removida**
  (GHSA-wjhr-76vg-2hvc: token OAuth gravado com 0644; o fix exige Python ≥3.12, indisponível
  neste ambiente) e o token apagado; `POST /api/garmin/sync` devolve 410, a leitura dos
  dados continua só a partir do snapshot/cache local, e o LaunchAgent
  `com.healthcontroller.garmin` foi desativado
- `frontend/.env.production` contém só a publishable key do Supabase (pública por design)
- CORS do backend vem de `ALLOWED_ORIGINS` no `backend/.env` (default: só localhost);
  se o repositório for renomeado e o Pages mudar de URL, atualizar essa variável, o
  `VITE_BASE_PATH` e o `VITE_APP_TITLE` no `frontend/.env.production` — ver
  `docs/leituras-2027.md` § "Renomear o repositório"
