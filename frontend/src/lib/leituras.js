/* Leituras 2027 — estado em localStorage (chave "leituras-2027-v1"), sincronizado
   com o backend (GET/PUT /api/leituras) quando VITE_API_BASE está disponível —
   o mesmo padrão dual que os dados de saúde (api.js): backend primeiro, local
   como fallback. Sync Zotero passa sempre pelo backend (/api/zotero): nenhuma
   key existe no frontend (o Vite só expõe VITE_*).

   Timezone Europe/Lisbon em todas as datas ("hoje", semana ISO, dias até ao prazo).

   Tipos:
   Book    {id, title, author, year|null, source kobo|papel|outro, status todo|reading|done,
            pages, pagesRead, plannedMonth 1-12|null, rating 0-5, finishedAt|null, notes}
   Article {id, title, authors, source, link, deadline AAAA-MM-DD, priority alta|media|baixa,
            status todo|reading|done, finishedAt|null, notes, zotero? {lib, key, version, tags, pushed}}
   Goal    {id, kind books_week|books_year|articles|articles_pace|custom, title, target, current}
   TimelineEvent {id, title, date AAAA-MM-DD, kind prazo|meta|evento}
*/
import { api, backendFetch, sbReady } from "./api.js";

export const LS_KEY = "leituras-2027-v1";
export const TZ = "Europe/Lisbon";

const makeId = () =>
  `l27-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
export { makeId };

// ---------- datas (Europe/Lisbon) ----------

/** partes Y-M-D do instante atual em Europe/Lisbon */
export function lisbonParts(d = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (t) => Number(parts.find((p) => p.type === t)?.value);
  return { y: get("year"), m: get("month"), d: get("day") };
}

export const pad2 = (n) => String(n).padStart(2, "0");

export function todayIso() {
  const { y, m, d } = lisbonParts();
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

export function isoOf(y, m, d) {
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

/** AAAA-MM-DD -> Date UTC (meia-noite) — diffs de dias sem efeitos de DST */
function parseIso(iso) {
  const [y, m, d] = String(iso || "").split("-").map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

export function daysUntil(iso) {
  return Math.round((parseIso(iso) - parseIso(todayIso())) / 86400000);
}

export function addDaysIso(iso, n) {
  const t = parseIso(iso) + n * 86400000;
  const d = new Date(t);
  return isoOf(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/** número da semana ISO (segunda-feira = início) da data AAAA-MM-DD */
export function isoWeekOf(iso) {
  const [y, m, d] = String(iso).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = (dt.getUTCDay() + 6) % 7; // segunda=0 … domingo=6
  dt.setUTCDate(dt.getUTCDate() - dayNum + 3); // quinta-feira desta semana
  const firstThursday = new Date(Date.UTC(dt.getUTCFullYear(), 0, 4));
  const fd = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - fd + 3);
  return 1 + Math.round((dt - firstThursday) / (7 * 86400000));
}

export function fmtDatePt(iso) {
  if (!iso) return "—";
  const [y, m, d] = String(iso).split("-").map(Number);
  return new Intl.DateTimeFormat("pt-PT", {
    timeZone: TZ,
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

export const MESES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

// ---------- seed ----------

export function seedLeituras() {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    books: [
      { id: makeId(), title: "Sapiens — Uma Breve História da Humanidade", author: "Yuval Noah Harari", year: 2011, source: "papel", status: "done", pages: 464, pagesRead: 464, plannedMonth: null, rating: 5, finishedAt: "2026-09-14", notes: "Releitura rápida; capítulos sobre a revolución agrícola." },
      { id: makeId(), title: "Homo Deus — Uma Breve História do Amanhã", author: "Yuval Noah Harari", year: 2015, source: "kobo", status: "done", pages: 512, pagesRead: 512, plannedMonth: null, rating: 4, finishedAt: "2026-10-30", notes: "" },
      { id: makeId(), title: "21 Lições para o Século XXI", author: "Yuval Noah Harari", year: 2018, source: "kobo", status: "reading", pages: 432, pagesRead: 210, plannedMonth: 1, rating: 0, finishedAt: null, notes: "A meio da parte sobre tecnologia." },
      { id: makeId(), title: "O Gene — Uma História Íntima", author: "Siddhartha Mukherjee", year: 2016, source: "papel", status: "done", pages: 592, pagesRead: 592, plannedMonth: null, rating: 5, finishedAt: "2026-08-02", notes: "" },
      { id: makeId(), title: "O Imperador de Todos os Males — Biografia do Cancro", author: "Siddhartha Mukherjee", year: 2010, source: "papel", status: "reading", pages: 624, pagesRead: 180, plannedMonth: 2, rating: 0, finishedAt: null, notes: "" },
      { id: makeId(), title: "Factfulness", author: "Hans Rosling", year: 2018, source: "kobo", status: "done", pages: 352, pagesRead: 352, plannedMonth: null, rating: 4, finishedAt: "2026-11-21", notes: "" },
      { id: makeId(), title: "Mindset — A Nova Psicologia do Sucesso", author: "Carol S. Dweck", year: 2006, source: "papel", status: "todo", pages: 288, pagesRead: 0, plannedMonth: 1, rating: 0, finishedAt: null, notes: "" },
      { id: makeId(), title: "Hábitos Atómicos", author: "James Clear", year: 2018, source: "kobo", status: "reading", pages: 368, pagesRead: 120, plannedMonth: 3, rating: 0, finishedAt: null, notes: "A aplicar ao próprio plano de leitura." },
      { id: makeId(), title: "O Poder do Hábito", author: "Charles Duhigg", year: 2012, source: "papel", status: "todo", pages: 400, pagesRead: 0, plannedMonth: 5, rating: 0, finishedAt: null, notes: "" },
      { id: makeId(), title: "Deep Work — Regras para o Sucesso numa Era de Distração", author: "Cal Newport", year: 2016, source: "kobo", status: "todo", pages: 304, pagesRead: 0, plannedMonth: 4, rating: 0, finishedAt: null, notes: "" },
      { id: makeId(), title: "Ensaio sobre a Cegueira", author: "José Saramago", year: 1995, source: "papel", status: "todo", pages: 368, pagesRead: 0, plannedMonth: 7, rating: 0, finishedAt: null, notes: "" },
    ],
    articles: [
      { id: makeId(), title: "The Quantified Self is dead, long live the quantified self", authors: "R. Swan", source: "Nature Biomedical Engineering", link: "https://doi.org/10.1038/example1", deadline: "2027-01-12", priority: "alta", status: "todo", finishedAt: null, notes: "", zotero: { lib: "users/12345", key: "ZQXWVUTS", version: 12, tags: [], pushed: true } },
      { id: makeId(), title: "Sleep regularity and mortality risk: a prospective cohort study", authors: "A. K. M. et al.", source: "Sleep Medicine", link: "https://doi.org/10.1016/example2", deadline: "2027-01-25", priority: "alta", status: "reading", finishedAt: null, notes: "", zotero: { lib: "users/12345", key: "ABC12DEF", version: 31, tags: [], pushed: true } },
      { id: makeId(), title: "Zone 2 training: what the evidence actually says", authors: "I. San Millán; G. Brooks", source: "Sports Medicine", link: "https://doi.org/10.1007/example3", deadline: "2027-02-08", priority: "media", status: "todo", finishedAt: null, notes: "", zotero: null },
      { id: makeId(), title: "HRV-guided training in amateur athletes: systematic review", authors: "M. Plews et al.", source: "Journal of Sports Sciences", link: "https://doi.org/10.1080/example4", deadline: "2027-02-20", priority: "media", status: "todo", finishedAt: null, notes: "", zotero: { lib: "users/12345", key: "GHI78JKL", version: 5, tags: ["lido"], pushed: true } },
      { id: makeId(), title: "Protein timing and muscle protein synthesis: an umbrella review", authors: "Schoenfeld BJ; Aragon AA", source: "Journal of the International Society of Sports Nutrition", link: "https://doi.org/10.1186/example5", deadline: "2027-03-15", priority: "baixa", status: "todo", finishedAt: null, notes: "", zotero: null },
      { id: makeId(), title: "Micronutrients and cognitive performance under sleep restriction", authors: "Killgore WD et al.", source: "Nutritional Neuroscience", link: "https://doi.org/10.1080/example6", deadline: "2027-04-10", priority: "media", status: "done", finishedAt: "2026-12-20", notes: "", zotero: { lib: "users/12345", key: "MNO34PQR", version: 9, tags: ["lido"], pushed: true } },
      { id: makeId(), title: "Ultra-processed food and cardiometabolic health: a review of reviews", authors: "Lane MM et al.", source: "BMJ", link: "https://doi.org/10.1136/example7", deadline: "2027-05-05", priority: "baixa", status: "todo", finishedAt: null, notes: "", zotero: null },
    ],
    goals: [
      { id: makeId(), kind: "custom", title: "Ler 1 livro por semana", target: 1, current: 0 },
      { id: makeId(), kind: "custom", title: "Ler 1 artigo a cada 3 dias", target: 1, current: 0 },
    ],
    timeline: [
      { id: makeId(), title: "Feira do Livro de Lisboa 2027", date: "2027-05-28", kind: "evento" },
      { id: makeId(), title: "Rever plano de leitura do meio do ano", date: "2027-06-30", kind: "meta" },
      { id: makeId(), title: "Entregar artigo pendente mais antigo", date: "2027-01-12", kind: "prazo" },
    ],
  };
}

// ---------- migração (adiciona campos novos a dados antigos) ----------

export function migrateLeituras(raw) {
  const base = { version: 1, updatedAt: "", books: [], articles: [], goals: [], timeline: [] };
  const s = { ...base, ...(raw || {}) };
  s.books = (s.books || []).map((b) => ({
    author: "",
    year: null,
    source: "outro",
    status: "todo",
    pages: 0,
    pagesRead: 0,
    plannedMonth: null,
    rating: 0,
    finishedAt: null,
    notes: "",
    ...b,
  }));
  s.articles = (s.articles || []).map((a) => ({
    authors: "",
    source: "",
    link: "",
    deadline: "",
    priority: "media",
    status: "todo",
    finishedAt: null,
    notes: "",
    zotero: null,
    ...a,
  }));
  s.goals = (s.goals || []).map((g) => ({ kind: "custom", current: 0, ...g }));
  s.timeline = (s.timeline || []).map((e) => ({ kind: "evento", ...e }));
  if (!s.version) s.version = 1;
  return s;
}

// ---------- localStorage + sync backend ----------

function saveLocal(state) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(state));
  } catch (e) {}
}

export function loadLocalLeituras() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) return migrateLeituras(JSON.parse(raw));
  } catch (e) {}
  const seed = migrateLeituras(seedLeituras());
  saveLocal(seed);
  return seed;
}

/* ---- camada remota: Supabase (Edge Functions, produção/Pages) > backend local (dev) ----
   Com sessão Supabase usamos functions.invoke("leituras"/"zotero"); sem sessão,
   cai no backend local via VITE_API_BASE (proxy /api em dev). A CSP já permite
   https://*.supabase.co, por isso não há URLs novas no frontend. */

async function sbInvoke(fn, body) {
  const sb = await sbReady();
  if (!sb) return null;
  try {
    const { data, error } = await sb.functions.invoke(fn, { body });
    if (error) {
      const status = error?.context?.status ?? 0;
      return { ok: false, status, detail: data?.detail || error.message || `erro ${status}` };
    }
    return { ok: true, status: 200, data };
  } catch (e) {
    return { ok: false, status: 0, detail: String(e?.message || e) };
  }
}

async function remoteGetLeituras() {
  const r = await sbInvoke("leituras", { action: "get" });
  if (r) return r.ok && r.data ? migrateLeituras(r.data) : null;
  if (api.mode === "backend") {
    try {
      const resp = await backendFetch("/api/leituras", { signal: AbortSignal.timeout(15000) });
      if (resp?.ok) return migrateLeituras(await resp.json());
    } catch (e) {}
  }
  return null;
}

async function remotePutLeituras(state) {
  const r = await sbInvoke("leituras", { action: "put", state });
  if (r) return; // Supabase tratou (ok ou erro) — não há backend local em produção
  if (api.mode === "backend") {
    try {
      await backendFetch("/api/leituras", {
        method: "PUT",
        signal: AbortSignal.timeout(15000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(state),
      });
    } catch (e) {}
  }
}

/** Carrega o estado: remoto (Supabase/backend, se tiver updatedAt mais recente) ou local. */
export async function fetchLeituras() {
  let state = loadLocalLeituras();
  const remote = await remoteGetLeituras();
  if (remote && (remote.updatedAt || "") > (state.updatedAt || "")) state = remote;
  saveLocal(state);
  return state;
}

/** Persiste nos dois lados: localStorage sempre, remoto (Supabase ou backend local) quando disponível. */
export async function persistLeituras(state) {
  state.updatedAt = new Date().toISOString();
  saveLocal(state);
  await remotePutLeituras(state);
  return state;
}

export function resetLeiturasSeed() {
  const seed = migrateLeituras(seedLeituras());
  saveLocal(seed);
  return seed;
}

// ---------- Zotero (tudo passa pelo backend; nenhuma key no frontend) ----------

export async function zoteroTest() {
  const r = await sbInvoke("zotero", { action: "test" });
  if (r) {
    if (r.ok && r.data?.ok) return { ok: true, msg: `ligação OK (biblioteca ${r.data.library_type}/${r.data.user_id})` };
    return { ok: false, msg: r.data?.detail || r.detail || `falhou (${r.status})` };
  }
  try {
    const resp = await backendFetch("/api/zotero/test", { signal: AbortSignal.timeout(15000) });
    if (!resp) return { ok: false, msg: "backend indisponível" };
    const body = await resp.json().catch(() => ({}));
    if (resp.ok && body.ok) return { ok: true, msg: `ligação OK (biblioteca ${body.library_type}/${body.user_id})` };
    return { ok: false, msg: body.detail || `falhou (${resp.status})` };
  } catch (e) {
    return { ok: false, msg: "falhou a contactar o backend" };
  }
}

const normTitle = (t) =>
  String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();

/**
 * Pull do Zotero: match por zotero.key e depois por título (minúsculas) —
 * cria/atualiza sem duplicados. Item com etiqueta "lido" fica "done"; sem a
 * etiqueta (e tendo sido marcado pelo app) volta a "todo".
 * Devolve {state, msg} com o estado novo.
 */
/* vai buscar os itens ao Zotero (Supabase function ou backend local) */
async function zoteroItems() {
  const r = await sbInvoke("zotero", { action: "items" });
  if (r) {
    if (!r.ok) return { error: r.data?.detail || r.detail || `falhou (${r.status})` };
    return { items: r.data?.items || [], lib: r.data?.lib || "zotero" };
  }
  const resp = await backendFetch("/api/zotero/items", { signal: AbortSignal.timeout(30000) });
  if (!resp) return { error: "backend indisponível" };
  if (!resp.ok) {
    const body = await resp.json().catch(() => ({}));
    return { error: body.detail || `falhou (${resp.status})` };
  }
  return await resp.json();
}

export async function zoteroPull(state) {
  const res = await zoteroItems();
  if (res.error) return { state, msg: res.error, ok: false };
  const { items, lib } = res;
  const articles = [...state.articles];
  let criados = 0;
  let atualizados = 0;
  for (const it of items || []) {
    if (!it.key || !it.title) continue;
    const lido = (it.tags || []).includes("lido");
    let art = articles.find((a) => a.zotero?.key === it.key);
    if (!art) art = articles.find((a) => !a.zotero?.key && normTitle(a.title) === normTitle(it.title));
    const zref = {
      lib: lib || "zotero",
      key: it.key,
      version: it.version || 0,
      tags: it.tags || [],
      pushed: true,
    };
    if (art) {
      art.title = art.title || it.title;
      art.authors = it.authors || art.authors;
      art.source = it.source || art.source;
      art.link = it.link || art.link;
      art.zotero = { ...(art.zotero || {}), ...zref };
      if (lido) {
        if (art.status !== "done") art.status = "done";
        if (!art.finishedAt) art.finishedAt = todayIso();
      } else if (art.zotero?.pushed && art.status === "done") {
        // o app marcou como lido e o Zotero já não tem a etiqueta → volta a "todo"
        art.status = "todo";
        art.finishedAt = null;
      }
      atualizados += 1;
    } else {
      articles.push({
        id: makeId(),
        title: it.title,
        authors: it.authors || "",
        source: it.source || "",
        link: it.link || "",
        deadline: addDaysIso(todayIso(), 3),
        priority: "media",
        status: lido ? "done" : "todo",
        finishedAt: lido ? todayIso() : null,
        notes: it.extra || "",
        zotero: zref,
      });
      criados += 1;
    }
  }
  return {
    state: { ...state, articles },
    ok: true,
    msg: `sincronizado: ${criados} novo(s), ${atualizados} atualizado(s) de ${items?.length || 0} itens`,
  };
}

/**
 * Push para o Zotero quando o estado muda no frontend (select, modal ou
 * "Marcar como lido"): PATCH /api/zotero/items/{key}/read. Se falhar, o artigo
 * fica com zotero.pushed = false (chip "Zotero (pendente)") e a mudança local
 * mantém-se.
 */
export async function zoteroPushRead(article, read) {
  if (!article.zotero?.key) return { ok: true, skipped: true };
  const r = await sbInvoke("zotero", { action: "read", key: article.zotero.key, read });
  if (r) return r.ok ? { ok: true, version: r.data?.version } : { ok: false, status: r.status };
  try {
    const resp = await backendFetch(`/api/zotero/items/${encodeURIComponent(article.zotero.key)}/read`, {
      method: "PATCH",
      signal: AbortSignal.timeout(15000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ read }),
    });
    if (resp?.ok) {
      const body = await resp.json().catch(() => ({}));
      return { ok: true, version: body.version, article };
    }
    return { ok: false, status: resp?.status };
  } catch (e) {
    return { ok: false };
  }
}
