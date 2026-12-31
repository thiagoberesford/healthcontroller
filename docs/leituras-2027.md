# Leituras 2027

Secção nova dentro da app existente (separador **Leituras 2027**), sem tocar no resto:
parser, storage JSON, Garmin, Suunto, Supabase — tudo igual.

## O que existe

- **Visão geral**: 4 KPI (livros lidos em 2027 / meta anual de 52; livros na semana ISO /
  meta semanal de 1; artigos nos últimos 3 dias / meta de ritmo 1 a cada 3 dias; prazos em
  14 dias com nº de atrasados), gráfico de barras mensal de 2027 (livros planejados vs
  prazos de artigos), pie do estado dos livros com legenda própria, "A ler agora"
  (barras de progresso) e "Próximos prazos" (até 5 artigos, chip de dias e botão
  "Marcar como lido").
- **Leituras → Livros**: pesquisa + filtros de estado, grelha de BookCards (capa em
  gradiente pelo hash do título, chips de estado/origem Kobo|Papel|Outro/ano/mês
  planejado, estrelas, progresso de páginas, ações Começar / Marcar como lido /
  Reabrir, editar/apagar), "Novo livro" e "Adicionar vários" (um por linha:
  `Título | Autor | Ano | Kobo/Papel`; só o título é obrigatório).
- **Leituras → Artigos**: painel colapsável de sincronização Zotero no topo (só os
  botões "Testar ligação" e "Sincronizar agora" + mensagem de estado — **sem campo de
  API key no UI**) e a lista por prazo (pesquisa, filtros, chip de prioridade, chip de
  dias, select inline de estado, chip "Zotero" / "Zotero (pendente)", editar/apagar),
  "Novo artigo" e "Adicionar vários" (`Título | Autores | Fonte | Prazo AAAA-MM-DD |
  Prioridade`; prazo vazio = hoje + 3 dias).
- **Metas**: 4 automáticas (livros esta semana ISO, total de livros no ano, artigos
  lidos no total, ritmo 1 artigo a cada 3 dias — últimos 30 dias) + personalizadas com
  progresso manual (seed: "Ler 1 livro por semana" e "Ler 1 artigo a cada 3 dias").
- **Cronograma 2027**: 12 cartões de meses (livros planejados + prazos de artigos) e
  linha do tempo vertical com os prazos de artigos pendentes e marcos personalizados
  (criar/editar/apagar).
- Rodapé da secção: "Exportar dados (JSON)" e "Repor dados de exemplo".

Regra visual da secção: **fundos claros (branco/slate-100) com texto escuro**, também
nos gráficos (eixos, grelha, tooltips e legendas com cores explícitas escuras sobre
claro) — não usa os tokens de tema da app (que no tema escuro dariam texto claro).

## Dados

- Estado em `localStorage` na chave **`leituras-2027-v1`**, com seed de exemplo
  (~11 livros com anos reais e origem papel/kobo, ~7 artigos com prazos entre janeiro e
  maio de 2027, 2 metas, 3 eventos) e migração que adiciona campos novos a dados antigos.
- Se `VITE_API_BASE` estiver definido e o backend responder, o mesmo estado
  sincroniza com `GET/PUT /api/leituras` (storage JSON `backend/data/db.json`, chave
  `leituras`) — o mesmo padrão dual dos dados de saúde; o badge da secção mostra
  "sincronizado" vs "local".
- Tipos: `Book {id,title,author,year|null,source,status,pages,pagesRead,plannedMonth,rating,finishedAt,notes}`,
  `Article {id,title,authors,source,link,deadline,priority,status,finishedAt,notes,zotero?}`,
  `Goal {id,kind,title,target,current}`, `TimelineEvent {id,title,date,kind}`.
- Todas as datas são calculadas em **Europe/Lisbon** (hoje, semana ISO, dias até ao prazo).

## Backend

Novos routers (os existentes não mudaram):

- `GET/PUT /api/leituras` — estado das leituras no storage JSON (`app/routers/leituras.py`).
- `/api/zotero` (`app/routers/zotero.py` + `app/services/zotero_service.py`):
  - `GET /api/zotero/test` — valida key + acesso à biblioteca;
  - `GET /api/zotero/items` — paginação `start`/`limit=100` até 3000 itens
    (`itemType` journalArticle|book|bookSection|conferencePaper|report|thesis;
    attachment/note excluídos; com `ZOTERO_COLLECTION_KEY` só essa collection);
    devolve `key/version/itemType/title/authors/source/link/tags/extra`;
  - `PATCH /api/zotero/items/{key}/read` com `{read: bool}` — GET ao item, adiciona/
    remove a etiqueta `lido` e faz PATCH com `{version, tags}`; trata **403** (sem
    escrita), **412** (conflito de versão) e **429** (rate limit).
  - Cliente `httpx` assíncrono com headers `Zotero-API-Key` e `Zotero-API-Version: 3`.
  - **A key nunca vai para logs** (nos erros registamos só o status HTTP) nem para o
    frontend: o Vite só expõe variáveis `VITE_`, por isso nenhuma key existe no
    bundle — a única variável exposta continua a ser `VITE_API_BASE`.

### Configurar o Zotero (`backend/.env`, nunca commitado)

```bash
ZOTERO_API_KEY=...        # criar em https://zotero.org/settings/keys/new
ZOTERO_USER_ID=...        # o teu ID numérico de utilizador (ou de grupo)
ZOTERO_LIBRARY_TYPE=users # users | groups
# ZOTERO_COLLECTION_KEY=  # opcional: restringe o sync a uma collection
```

Permissões da key: "Allow library access" (leitura); para o sync bidirecional
(marcar como lido no Zotero a partir da app) ativa também "Allow library writing".
Em produção, guardar estes segredos no gestor de segredos do alojamento, não no
ficheiro. `.env.example` tem placeholders.

### Sincronização Zotero (dois sentidos)

- **Pull** ("Sincronizar agora"): match por `zotero.key` e depois por título em
  minúsculas — cria/atualiza sem duplicados. Item com etiqueta `lido` fica `done`;
  sem a etiqueta (e tendo sido marcado pelo app) volta a `todo`.
- **Push**: quando o estado de um artigo muda no frontend (select inline, modal ou
  "Marcar como lido" na Visão geral) com `zotero.key`, chama
  `PATCH /api/zotero/items/{key}/read`; se falhar, o artigo mostra o chip
  "Zotero (pendente)" e a mudança local mantém-se.

## Testes

```bash
cd backend && .venv/bin/python -m pytest tests/ -q
```

16 testes com `httpx` mockado por `respx`: `/api/leituras` (GET/PUT, auth, validação)
e `/api/zotero` (test, paginação+filtro, etiqueta lido, 403/412/429/404 e prova de
que a key não aparece nos logs nem nas respostas).

## Renomear o repositório (sem partir nada)

Nada do nome do projeto está hardcoded no código novo:

- **CORS**: `ALLOWED_ORIGINS` (vírgulas) no `backend/.env` — default só localhost em
  dev. A origin do GitHub Pages é `scheme+host` (sem path), ex.:
  `ALLOWED_ORIGINS=http://localhost:5173,https://<user>.github.io`.
  (`BACKEND_ALLOWED_ORIGINS` continua como alias.)
- **Base do Pages**: `VITE_BASE_PATH=/<nome-do-repo>/` no `frontend/.env.production`
  (default atual do `vite.config.js`).
- **Título/branding**: `VITE_APP_TITLE` no `frontend/.env.production` (aplicado em
  `document.title` e no `apple-mobile-web-app-title`).
- O frontend usa só caminhos relativos + `VITE_API_BASE`; nenhuma URL absoluta para
  o próprio projeto no código novo.

## Correr

**Dev local** (backend FastAPI + proxy do Vite):

```bash
cd backend && .venv/bin/uvicorn app.main:app --reload   # serve /api/leituras e /api/zotero
cd frontend && npm run dev                              # proxy /api -> localhost:8000
```

**Produção (GitHub Pages) — Supabase, sem VPS**: com sessão iniciada, o frontend fala
com as Edge Functions (`supabase.functions.invoke`) e a CSP já permite `*.supabase.co`:

1. `supabase db push` — aplica `migrations/20270101000000_leituras.sql`
   (tabela `leituras_state`, RLS owner-only via `is_allowed()`);
2. secrets (dashboard → Edge Functions → Secrets, ou CLI):
   `supabase secrets set ZOTERO_API_KEY=... ZOTERO_USER_ID=6715096 [ZOTERO_LIBRARY_TYPE=users] [ZOTERO_COLLECTION_KEY=...]`;
   opcional: `ALLOWED_ORIGINS` (vírgulas) para o CORS das functions — default já inclui o Pages;
3. `supabase functions deploy leituras zotero` (`verify_jwt = true` em `config.toml`);
4. `git push origin main` → workflow publica o frontend no Pages.

- `functions/leituras`: `POST {action:"get"}` devolve o estado; `POST {action:"put", state}` faz upsert.
- `functions/zotero`: `POST {action:"test"|"items"|"read", key, read}` — mesma lógica do
  backend local (paginação 100 até 3000, filtro de itemTypes, etiqueta "lido", 403/412/429/502);
  a key nunca vai para logs.
- Sem sessão Supabase e sem `VITE_API_BASE`, a secção funciona só em localStorage (modo local).

```bash
# build de produção — depois confirmar que não há secrets do Zotero no dist:
cd frontend && npm run build && grep -r "Zotero-API-Key" dist/   # não deve dar resultados
```
