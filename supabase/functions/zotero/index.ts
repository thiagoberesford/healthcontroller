// Edge Function: proxy do Zotero (API v3) — os segredos vivem só aqui (Supabase secrets:
//   supabase secrets set ZOTERO_API_KEY=... ZOTERO_USER_ID=... [ZOTERO_LIBRARY_TYPE=users]
//   [ZOTERO_COLLECTION_KEY=...]   — nunca no frontend).
// POST { action: "test" } | { action: "items" } | { action: "read", key, read }.
// A key NUNCA vai para logs (nos erros registamos só o status/tipo).
// CORS restrito às origins de ALLOWED_ORIGINS (env), como a function parse-meal.

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

const ZOTERO_API_KEY = Deno.env.get("ZOTERO_API_KEY") ?? "";
const ZOTERO_USER_ID = Deno.env.get("ZOTERO_USER_ID") ?? "";
const ZOTERO_LIBRARY_TYPE = Deno.env.get("ZOTERO_LIBRARY_TYPE") ?? "users"; // users | groups
const ZOTERO_COLLECTION_KEY = Deno.env.get("ZOTERO_COLLECTION_KEY") ?? ""; // opcional
const ZOTERO_BASE = "https://api.zotero.org";

const READ_TAG = "lido";
const ALLOWED_ITEM_TYPES = new Set([
  "journalArticle",
  "book",
  "bookSection",
  "conferencePaper",
  "report",
  "thesis",
]);
const PAGE_SIZE = 100;
const MAX_ITEMS = 3000;

const ALLOWED_ORIGINS = (
  Deno.env.get("ALLOWED_ORIGINS") ??
  "http://localhost:5173,https://thiagoberesford.github.io"
)
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

class HttpError extends Error {
  status: number;
  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
  }
}

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") ?? "";
  if (!ALLOWED_ORIGINS.includes(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

function json(body: unknown, req: Request, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders(req) },
  });
}

async function verifyUser(req: Request): Promise<{ id: string } | null> {
  const token = req.headers.get("Authorization")?.replace(/^Bearer /i, "") ?? "";
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !token) return null;
  try {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY },
    });
    if (!r.ok) return null;
    const u = await r.json();
    return u?.id ? (u as { id: string }) : null;
  } catch {
    return null;
  }
}

function libBase(): string {
  if (!ZOTERO_API_KEY || !ZOTERO_USER_ID) {
    throw new HttpError(503, "Zotero não configurado (faltam secrets ZOTERO_API_KEY/ZOTERO_USER_ID).");
  }
  const kind = ZOTERO_LIBRARY_TYPE === "groups" ? "groups" : "users";
  return `${ZOTERO_BASE}/${kind}/${ZOTERO_USER_ID}`;
}

function zheaders(): Record<string, string> {
  return { "Zotero-API-Key": ZOTERO_API_KEY, "Zotero-API-Version": "3", "Content-Type": "application/json" };
}

/* pedido ao Zotero com mapeamento de erros (403/404/412/429 → mesma status; rede → 502) */
async function zreq(method: string, path: string, context: string, body?: unknown): Promise<unknown> {
  let r: Response;
  try {
    r = await fetch(`${libBase()}${path}`, {
      method,
      headers: zheaders(),
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    console.warn(`zotero ${context}: erro de transporte (${(e as Error)?.name ?? "erro"})`);
    throw new HttpError(502, "Falha de rede a contactar o Zotero — tenta de novo.");
  }
  if (r.status === 403) throw new HttpError(403, `${context}: a key não tem acesso a esta biblioteca (ou falta escrita).`);
  if (r.status === 404) throw new HttpError(404, `${context}: não encontrado no Zotero.`);
  if (r.status === 412) throw new HttpError(412, `${context}: conflito de versão (412) — sincroniza primeiro.`);
  if (r.status === 429) throw new HttpError(429, `${context}: limite de pedidos do Zotero (429) — tenta mais tarde.`);
  if (!r.ok) {
    console.warn(`zotero ${context}: status ${r.status}`);
    throw new HttpError(502, `Zotero devolveu ${r.status} em ${context}.`);
  }
  if (r.status === 204) return null;
  try {
    return await r.json();
  } catch {
    console.warn(`zotero ${context}: resposta não-JSON`);
    throw new HttpError(502, `Resposta inesperada do Zotero em ${context}.`);
  }
}

function authorsOf(data: Record<string, unknown>): string {
  const out: string[] = [];
  for (const c of (data.creators as Array<Record<string, unknown>>) ?? []) {
    if (c?.lastName) out.push(c.lastName + (c.firstName ? `, ${c.firstName}` : ""));
    else if (c?.name) out.push(String(c.name));
  }
  return out.join("; ");
}

function mapItem(it: Record<string, unknown>, collections: Record<string, string>) {
  const d = (it.data ?? {}) as Record<string, unknown>;
  const tags = (((d.tags as Array<Record<string, unknown>>) ?? [])
    .map((t) => t?.tag)
    .filter(Boolean) as string[]);
  // pastas (collections) do item → nomes, para subdivisão no dashboard
  const cols = ((d.collections as string[]) ?? [])
    .filter(Boolean)
    .map((k) => collections[k] ?? k);
  return {
    key: it.key ?? "",
    version: it.version ?? 0,
    itemType: d.itemType ?? "",
    title: d.title ?? "",
    authors: authorsOf(d),
    source:
      d.publicationTitle ?? d.university ?? d.publisher ?? d.websiteTitle ?? d.repository ?? "",
    link: d.url ?? "",
    tags,
    collections: cols,
    extra: d.extra ?? "",
  };
}

/* key -> nome de todas as collections (pastas), paginado */
async function collectionsMap(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  let start = 0;
  while (start < MAX_ITEMS) {
    const page = (await zreq(
      "GET",
      `/collections?start=${start}&limit=${PAGE_SIZE}`,
      "collections",
    )) as Array<Record<string, unknown>>;
    if (!Array.isArray(page)) break;
    for (const c of page) out[String(c.key ?? "")] = String((c.data as Record<string, unknown>)?.name ?? "");
    if (page.length < PAGE_SIZE) break;
    start += PAGE_SIZE;
  }
  return out;
}

async function zoteroTest() {
  await zreq("GET", "/items?limit=1", "test");
  return {
    ok: true,
    library_type: ZOTERO_LIBRARY_TYPE,
    user_id: ZOTERO_USER_ID,
    collection: ZOTERO_COLLECTION_KEY || null,
  };
}

async function zoteroItems() {
  const path = ZOTERO_COLLECTION_KEY ? `/collections/${ZOTERO_COLLECTION_KEY}/items` : "/items";
  const cmap = await collectionsMap();
  const items: unknown[] = [];
  let start = 0;
  while (start < MAX_ITEMS) {
    const page = (await zreq("GET", `${path}?start=${start}&limit=${PAGE_SIZE}`, "items")) as Array<Record<string, unknown>>;
    if (!Array.isArray(page)) break;
    for (const it of page) {
      if (ALLOWED_ITEM_TYPES.has(String((it.data as Record<string, unknown>)?.itemType ?? ""))) {
        items.push(mapItem(it, cmap));
      }
    }
    if (page.length < PAGE_SIZE) break;
    start += PAGE_SIZE;
  }
  const kind = ZOTERO_LIBRARY_TYPE === "groups" ? "groups" : "users";
  return { lib: `${kind}/${ZOTERO_USER_ID}`, items };
}

async function zoteroRead(key: string, read: boolean) {
  const item = (await zreq("GET", `/items/${encodeURIComponent(key)}`, `items/${key}`)) as Record<string, unknown>;
  const data = (item.data ?? {}) as Record<string, unknown>;
  const tags = (((data.tags as Array<Record<string, unknown>>) ?? [])
    .map((t) => t?.tag)
    .filter(Boolean) as string[]);
  const next = read ? [...new Set([...tags, READ_TAG])] : tags.filter((t) => t !== READ_TAG);
  const payload = { version: item.version ?? 0, tags: next.map((tag) => ({ tag })) };
  await zreq("PATCH", `/items/${encodeURIComponent(key)}`, `items/${key} (patch)`, payload);
  return { ok: true, key, read, version: payload.version };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  try {
    const user = await verifyUser(req);
    if (!user) return json({ detail: "não autorizado" }, req, 401);
    const body = await req.json().catch(() => ({} as Record<string, unknown>));
    if (body.action === "test") return json(await zoteroTest(), req);
    if (body.action === "items") return json(await zoteroItems(), req);
    if (body.action === "read") {
      const key = String(body.key ?? "");
      if (!key) return json({ detail: "key em falta" }, req, 422);
      return json(await zoteroRead(key, !!body.read), req);
    }
    return json({ detail: "action desconhecida (usa test|items|read)" }, req, 422);
  } catch (e) {
    if (e instanceof HttpError) return json({ detail: e.message }, req, e.status);
    console.warn(`zotero: erro interno (${(e as Error)?.name ?? "erro"})`);
    return json({ detail: String((e as Error)?.message ?? e) }, req, 500);
  }
});
