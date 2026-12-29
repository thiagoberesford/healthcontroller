// Edge Function: parser de refeições com LLM (Mistral) + lookup local + Open Food Facts.
// O site chama via supabase.functions.invoke (JWT do utilizador — as consultas
// ao Supabase respeitam o RLS; NUNCA service key).
// Requer o secret MISTRAL_API_KEY (dashboard: Edge Functions -> Secrets).
// Deploy (dashboard): Edge Functions -> "parse-meal" -> colar este ficheiro.

const MISTRAL_URL = "https://api.mistral.ai/v1/chat/completions";
const MODEL = "mistral-small-latest";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const OFF_UA = "HealthController/1.0 (uso pessoal; github.com/thiagoberesford/healthcontroller)";
const OFF_TIMEOUT_MS = 3000;
const MAX_OFF_CALLS = 3;

/* ---------- FatSecret (OAuth 1.0a HMAC-SHA1; CONSUMER_KEY/SECRET em secrets) ---------- */
const FS_CLIENT_ID =
  Deno.env.get("FATSECRET_CONSUMER_KEY") ?? Deno.env.get("FATSECRET_CLIENT_ID") ?? "";
const FS_CLIENT_SECRET =
  Deno.env.get("FATSECRET_CONSUMER_SECRET") ?? Deno.env.get("FATSECRET_CLIENT_SECRET") ?? "";
const fsDebug: string[] = [];
const offDebug: string[] = [];

/* percent-encoding RFC 3986 (encodeURIComponent deixa !'()* por codificar) */
const enc3986 = (s: string) =>
  encodeURIComponent(String(s)).replace(
    /[!'()*]/g,
    (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase(),
  );

async function hmacSha1Base64(key: string, msg: string): Promise<string> {
  const k = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(key),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(msg));
  let bin = "";
  for (const b of new Uint8Array(sig)) bin += String.fromCharCode(b);
  return btoa(bin);
}

/* chamada assinada à REST API (OAuth 1.0a "signed request") */
async function fsCall(params: Record<string, string | number>): Promise<Record<string, unknown> | null> {
  if (!FS_CLIENT_ID || !FS_CLIENT_SECRET) {
    fsDebug.push("sem FATSECRET_CONSUMER_KEY/SECRET nos secrets");
    return null;
  }
  const url = "https://platform.fatsecret.com/rest/server.api";
  const p: Record<string, string> = {
    oauth_consumer_key: FS_CLIENT_ID,
    oauth_nonce: crypto.randomUUID().replace(/-/g, ""),
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: String(Math.floor(Date.now() / 1000)),
    oauth_version: "1.0",
    format: "json",
  };
  for (const [k, v] of Object.entries(params)) p[k] = String(v);
  const paramString = Object.keys(p).sort()
    .map((k) => `${enc3986(k)}=${enc3986(p[k])}`)
    .join("&");
  const baseStr = `POST&${enc3986(url)}&${enc3986(paramString)}`;
  const sig = await hmacSha1Base64(`${FS_CLIENT_SECRET}&`, baseStr);
  const body = new URLSearchParams({ ...p, oauth_signature: sig }).toString();
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), OFF_TIMEOUT_MS);
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: ctrl.signal,
    });
    clearTimeout(t);
    if (!r.ok) {
      fsDebug.push(`HTTP ${r.status}`);
      return null;
    }
    const doc = await r.json();
    if (doc?.error) {
      fsDebug.push(`API error: ${JSON.stringify(doc.error).slice(0, 80)}`);
      return null;
    }
    return doc;
  } catch (e) {
    clearTimeout(t);
    fsDebug.push(`erro: ${String(e).slice(0, 60)}`);
    return null;
  }
}

interface FsResult {
  kcal: number; protein: number; carbs: number; fat: number;
  brand: string; name: string; brandMatch: boolean;
}

async function fsSearch(term: string, brand: string | null): Promise<FsResult | null> {
  if (!FS_CLIENT_ID || !FS_CLIENT_SECRET) return null;
  const doc = await fsCall({
    method: "foods.search",
    search_expression: term,
    max_results: 20,
    region: "PT",
  });
  if (!doc) return null;
  const foods = (doc?.foods?.food ?? []) as Record<string, string>[];
  const norm = (x: unknown) =>
    String(x ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const grab = (d: string, re: RegExp[]) => {
    for (const r of re) {
      const m = (d.match(r) ?? [])[1];
      if (m) return parseFloat(m);
    }
    return 0;
  };
  const brandNorm = norm(brand);
  // relevância: o candidato tem de partilhar pelo menos uma palavra
  // significativa (>=4 chars) com o termo — a busca difusa do FatSecret
  // devolve lixo ("hamburger vegan" -> "Herbes de Provence")
  const termWords = new Set(
    norm(term).split(/\s+/).filter((w) => w.length >= 4),
  );
  const cands: FsResult[] = [];
  for (const f of foods) {
    const d = f.food_description ?? "";
    if (!/Per 100g|Por 100g/i.test(d)) continue;
    const nameNorm = norm(`${f.food_name ?? ""} ${f.brand_name ?? ""}`);
    const relevant =
      (!!brand && norm(f.brand_name).includes(brandNorm)) ||
      nameNorm.split(/\s+/).some((w) => termWords.has(w));
    if (!relevant) continue;
    const kcal = grab(d, [
      /Calories: ([\d.]+)\s*kcal/i,
      /Calorias: ([\d.]+)\s*kcal/i,
      /Calorias: ([\d.]+)\s*Cal/i,
    ]);
    if (kcal <= 0) continue;
    cands.push({
      kcal: Math.round(kcal),
      protein: grab(d, [/Protein: ([\d.]+)g/i, /Prote[ií]nas?: ([\d.]+)g/i]),
      carbs: grab(d, [/Carbs: ([\d.]+)g/i, /Carboidratos: ([\d.]+)g/i, /Hidratos?: ([\d.]+)g/i]),
      fat: grab(d, [/Fat: ([\d.]+)g/i, /Gordura[s]? ?: ([\d.]+)g/i]),
      brand: String(f.brand_name ?? "").trim(),
      name: String(f.food_name ?? "").slice(0, 60),
      brandMatch: !!brand && norm(f.brand_name).includes(brandNorm),
    });
  }
  fsDebug.push(
    `search "${term}": ${foods.length} resultados, ${cands.length} relevantes com 100g`,
  );
  const best = cands.sort((a, b) =>
    (b.brandMatch ? 1 : 0) - (a.brandMatch ? 1 : 0) ||
    (b.brand ? 1 : 0) - (a.brand ? 1 : 0),
  )[0] ?? null;
  return best;
}

const SYSTEM = `És um parser nutricional rigoroso para português europeu. Extrais os alimentos de uma refeição descrita em linguagem natural.

REGRAS DE UNIDADES (a parte mais importante — NUNCA as convertes):
- NUNCA convertes unidades: o que vem em ml fica ml, o que vem em gramas fica g, o que vem em unidades (fatias, ovos, bananas) fica "unidade".
- NÃO convertes volume em peso: "um galão de 250ml" fica quantity=250, unit="ml". "100 gramas de arroz" fica quantity=100, unit="g".
- Quantidade sem unidade: deduz pelo tipo do alimento — líquidos (leite, café, sopa, sumo, galão, chá) em ml; sólidos em g; contáveis (ovos, bananas, fatias) em "unidade".
- Para unit="unidade", também calculas os gramas totais (quantity × peso unitário): fatia de queijo 15g | fatia de pão 30g | ovo 55g | colher de sopa 15g | banana 120g | maçã 180g.
  Exemplo: "3 fatias de queijo" → quantity=3, unit="unidade", grams=45. "2 ovos" → quantity=2, unit="unidade", grams=110.
- "tosta de queijo (3 fatias de queijo e duas de pão)" são DOIS itens: queijo (3 unidade, 45g) e pão (2 unidade, 60g).
- PRATOS COMPOSTOS sem quantidades explícitas: usas as porções padrão de verdade:
  tosta/sandes de queijo = 2 fatias de pão (60g) + 2 fatias de queijo (30g); bifana = 1 pão (120g) + bife de porco (150g); hambúrguer = pão (100g) + carne (150g) + queijo fatia (20g); francesinha = prato completo ~800 kcal (estimativa única).
- "queijo" SEM qualificação dentro de tosta/sandes = queijo FATIADO tipo flamengo (NÃO queijo fresco, NÃO queijo para barrar; kcal_100g ≈ 330). "pão" sem qualificação = pão de forma/pão de mistura (kcal_100g ≈ 260).
- product_search reflete a interpretação correta: para o queijo de uma tosta usa "queijo flamengo", para o pão usa "pão de forma". Nunca pesquises pelo prato inteiro ("tosta de queijo") — decompõe.
- ALIMENTOS SIMPLES SEM MARCA (arroz, feijão, frango, ovo, pão, fruta, massa, batata...): product_search deve ser o NOME GENÉRICO CURADO em pt-PT exato, tal como numa base de alimentos — "arroz branco cozido", "feijão carioca cozido", "peito de frango grelhado", "ovo de galinha (cozido)", "pão de forma", "queijo flamengo (fatiado)", "banana", "maçã", "leite meio gordo". NUNCA o nome do prato nem descrições ("cozido em água com sal"). A base local tem estes genéricos curados; se fizeres isto certo, os valores são reais e não estimados.
- "um/uma X" contável (ovo, banana, maçã, iogurte, fatia) → quantity=1, unit="unidade", grams = peso unitário (ovo 50g, banana 120g, maçã 180g, laranja 170g, fatia de pão 30g, fatia de queijo 15g, iogurte 170g). Se não souberes o peso exato, deixa grams=0 — o servidor preenche pela portion da base.
- VERIFICAÇÃO FINAL de plausibilidade: uma tosta de queijo inteira tem ~250-400 kcal, um sandes ~250 kcal, um prato de carne 400-700 kcal. Se o total der muito abaixo disso, as porções estão erradas — corrige antes de responder.

REGRAS DE MARCA E PESQUISA:
- Se houver marca ("iogurte da Mimosa", "falafel da Sementes do Mundo do Continente"), extrais: brand="Mimosa"/"Sementes do Mundo", store_hint="Continente" quando mencionada a loja.
- product_search = o melhor termo de pesquisa em português para encontrar o produto numa base de alimentos (ex.: para "comi uns falaféis da Sementes do Mundo do Continente" → "falafel"). Sem marca, product_search pode ficar igual ao label.
- REGRA IMPORTANTE: product_search tem de conter SEMPRE o NOME DO PRODUTO (a 1ª palavra significativa do que o utilizador disse): "natilha de chocolate" → "natilha chocolate" (NUNCA só "chocolate"); "iogurte natural da Mimosa" → "iogurte natural". Se tirares o nome do produto, o sistema encontra o alimento errado.

VALORES NUTRICIONAIS (por 100 g/ml):
- kcal_100g, protein_100g, carbs_100g, fat_100g: valores por 100g segundo tabelas nutricionais (para líquidos, por 100ml — numericamente quase igual).
- ANTES de responder, verifica cada item: a unidade corresponde ao que foi escrito? as gramas correspondem à descrição?

EXEMPLOS:
- "comi um galão de 250ml e um tostas" → [{"label":"galão","quantity":250,"unit":"ml","grams":250,...}, ...]
- "uma bifa de 200 gramas e uma taça de sopa" → bife quantity=200 unit="g"; sopa quantity=300 unit="ml"
- "comi o iogurte natural da Mimosa" → [{"label":"iogurte natural","brand":"Mimosa","product_search":"iogurte natural mimosa","quantity":125,"unit":"g","grams":125,...}]

Responde APENAS com JSON válido, sem markdown:
{"items": [{"label": "…", "brand": null, "store_hint": null, "product_search": "…", "quantity": 250, "unit": "ml", "grams": 250, "kcal_100g": 43, "protein_100g": 2.4, "carbs_100g": 5, "fat_100g": 1.5}]}
Lista vazia se não houver alimentos.`;

/* segunda fase: escolher o melhor candidato por item, como numa conversa —
   o modelo vê o texto original, o histórico e a lista de candidatos e pode
   fazer uma pergunta de esclarecimento em vez de escolher às cegas */
const SELECT_SYSTEM = `És o assistente de nutrição do Health Controller. Recebes um JSON com o "texto" original do utilizador, o "histórico" da conversa até aqui, e "itens": cada item tem label, brand, store_hint, product_search, quantity/unit/grams e uma lista de "candidatos" (j = índice, name, brand, kcal por 100g, portion, source: local = base de dados pessoal, fatsecret/openfoodfacts = produto de marca remota).

TAREFA: para cada item, escolhe o candidato que corresponde MELHOR ao que o utilizador disse — atenção à marca, à loja (store_hint, ex.: "Continente" em category/source) e ao sabor/variante ("doce de leite" vs "caramelo" são produtos diferentes).
REGRA CRÍTICA: o candidato tem de conter a PALAVRA-CHAVE do produto no nome (ex.: para "natilha de chocolate" a palavra é "natilha"). Se NENHUM candidato tiver essa palavra (nem local nem remoto), devolve c = -1 nesse item — nunca escolhas um produto de categoria diferente só porque a marca bate.
Se vários candidatos forem plausíveis e não der para decidir pelo texto nem pelo histórico, devolve "question" com UMA pergunta curta em português de Portugal para desambiguar (ex.: "Querias as natilhas de doce de leite ou as de caramelo?") e deixa "picks" vazio nesse item.

Responde APENAS com JSON válido, sem markdown:
{"picks": [{"i": 0, "c": 2}], "question": null}
- picks: um por item resolvido; c é o índice em candidatos (j), ou -1 se nenhum candidato serve.
- question: string curta ou null. Nunca inventes candidatos fora da lista.`;

// heurística de líquidos para validação de unidades
const LIQUID_RE =
  /(leite|café|galão|chá|sopa|caldo|sumo|suco|água|refresco|cerveja|vinho|bebida|iogurte líquido|néctar|leite)/i;

const ALLOWED_ORIGINS = [
  "https://thiagoberesford.github.io",
  "http://localhost:5173",
];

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

/* ---------- segurança do handler ---------- */

/* valida o JWT no Auth do Supabase (equivalente a supabase.auth.getUser(token)) */
async function verifyUser(token: string): Promise<{ id: string } | null> {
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

/* rate limit em memória (por instância da function): 30 pedidos/min por user */
const RL_MAX = 30;
const RL_WINDOW_MS = 60_000;
const rlHits = new Map<string, number[]>();
function rateLimited(uid: string): boolean {
  const now = Date.now();
  const arr = (rlHits.get(uid) ?? []).filter((t) => now - t < RL_WINDOW_MS);
  if (arr.length >= RL_MAX) return true;
  arr.push(now);
  rlHits.set(uid, arr);
  return false;
}

/* ---------- lookup na base foods (PostgREST com o JWT do user; RLS aplica) ---------- */

const normFn = (x: unknown) =>
  String(x ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/* limpa o termo de caracteres que o PostgREST interpreta como wildcard/operador
   (% _ , " .) — sem isto "arroz, branco" vira dois filtros OR e devolve lixo */
export function sanitizeTerm(t: string): string {
  return String(t || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[%_",.\\!?:;()\[\]{}*+]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const TERM_STOP = new Set([
  "com", "de", "do", "da", "dos", "das", "um", "uma", "uns", "umas", "o", "a", "os", "as",
  "e", "com", "sem", "ao", "aos", "no", "na", "nos", "nas", "para", "por", "que", "bem", "mal",
]);

export function termWords(t: string): string[] {
  return sanitizeTerm(t)
    .split(" ")
    .filter((w) => w.length >= 2 && !TERM_STOP.has(w));
}

/* ---------- chunker determinista (fallback quando o LLM devolve 0 itens
   ou esquece componentes): separa a frase em componentes e pesquisa
   cada um na BD local / FatSecret / OFF ---------- */

const NUMW: Record<string, number> = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6,
  meio: 0.5, meia: 0.5,
};

const STORE_HINTS = [
  "pingo doce", "continente", "lidl", "auchan", "mercadona", "minipreco",
  "intermarche", "el corte ingles", "jumbo",
];

interface DetChunk {
  label: string; brand: string | null; storeHint: string | null;
  unit: string; quantity: number; grams: number; term: string; unitWord: string | null;
}

function detChunks(text: string): DetChunk[] {
  let t = normFn(text).replace(/^(comi|jantei|almocei|almoei|tomei|bebi)\s+/, "");
  const parts = t
    .split(/\s+e\s+|[,;]+/)
    .flatMap((p) =>
      p.split(/\s+com\s+(?=\d|\b(?:um|uma|duas|dois|tres|quatro|cinco|seis|meio|meia)\b)/)
    )
    .map((s) => s.trim())
    .filter((s) => s.length > 1);
  const out: DetChunk[] = [];
  for (const part of parts) {
    const toks = part.split(/\s+/).filter(Boolean);
    let i = 0;
    let quantity = 0;
    let unit = "g";
    let grams = 0;
    let unitWord: string | null = null;
    const t0 = toks[0] ?? "";
    const m = t0.match(/^(\d+(?:[.,]\d+)?)(g|gr|gramas?|kg|ml|l)$/);
    if (m) {
      const n = parseFloat(m[1].replace(",", "."));
      const u = m[2];
      if (u === "kg") { quantity = Math.round(n * 1000); grams = quantity; unit = "g"; }
      else if (u === "l") { quantity = Math.round(n * 1000); grams = quantity; unit = "ml"; }
      else if (u === "ml") { quantity = n; grams = n; unit = "ml"; }
      else { quantity = n; grams = n; unit = "g"; }
      i = 1;
    } else {
      let q: number | null = null;
      if (/^\d+(?:[.,]\d+)?$/.test(t0)) { q = parseFloat(t0.replace(",", ".")); i = 1; }
      else if (NUMW[t0] !== undefined) { q = NUMW[t0]; i = 1; }
      if (q !== null) {
        if (toks[i] === "de") i++;
        const uw = (toks[i] ?? "").replace(/s$/, "");
        if (uw === "g" || uw === "gr" || uw === "grama") {
          unit = "g"; quantity = q; grams = q;
        } else if (uw === "ml") {
          unit = "ml"; quantity = q; grams = q;
        } else {
          unit = "unidade"; quantity = q; grams = 0; unitWord = uw || null;
        }
        i++;
        if (toks[i] === "de") i++;
      }
    }
    let rest = toks.slice(i).join(" ").replace(/\s+/g, " ").trim();
    if (!rest) continue;
    let storeHint: string | null = null;
    let brand: string | null = null;
    for (const s of STORE_HINTS) {
      if (rest.includes(s)) {
        storeHint = s;
        brand = s;
        rest = rest.split(s).join(" ").replace(/\s+/g, " ").trim();
        break;
      }
    }
    rest = rest.replace(/^de\s+/, "");
    const term = sanitizeTerm(rest).slice(0, 60);
    if (!term) continue;
    out.push({ label: rest, brand, storeHint, unit, quantity, grams, term, unitWord });
  }
  return out;
}

/* estimativas por palavra-chave para quando não há candidato nenhum
   (local nem remoto) — marcam sempre needs_review no chamador */
const ESTIMATES: [RegExp, { kcal_100: number; protein_100: number; carbs_100: number; fat_100: number }][] = [
  [/pao/, { kcal_100: 260, protein_100: 9, carbs_100: 50, fat_100: 3 }],
  [/geleia|compota/, { kcal_100: 250, protein_100: 0.1, carbs_100: 61, fat_100: 0 }],
  [/natilha|pudim|flan/, { kcal_100: 130, protein_100: 3.6, carbs_100: 20, fat_100: 3.8 }],
  [/queijo/, { kcal_100: 330, protein_100: 24, carbs_100: 1, fat_100: 26 }],
  [/chocolate/, { kcal_100: 535, protein_100: 7.6, carbs_100: 59, fat_100: 30 }],
  [/iogurte|skyr/, { kcal_100: 61, protein_100: 3.5, carbs_100: 4.7, fat_100: 3.3 }],
  [/leite/, { kcal_100: 64, protein_100: 3.2, carbs_100: 4.8, fat_100: 3.5 }],
  [/ovo/, { kcal_100: 143, protein_100: 13, carbs_100: 1.5, fat_100: 9.5 }],
  [/banana/, { kcal_100: 89, protein_100: 1.1, carbs_100: 23, fat_100: 0.3 }],
  [/arroz/, { kcal_100: 128, protein_100: 2.5, carbs_100: 28, fat_100: 0.2 }],
  [/massa|esparguete|macarrao/, { kcal_100: 158, protein_100: 5.4, carbs_100: 31, fat_100: 0.7 }],
  [/frango/, { kcal_100: 163, protein_100: 31, carbs_100: 0, fat_100: 3.2 }],
  [/carne|bife|porco|vaca/, { kcal_100: 190, protein_100: 27, carbs_100: 0, fat_100: 9 }],
  [/batata/, { kcal_100: 77, protein_100: 0.9, carbs_100: 18.4, fat_100: 0.1 }],
  [/maca/, { kcal_100: 52, protein_100: 0.3, carbs_100: 14, fat_100: 0.2 }],
  [/laranja|pera|pessego/, { kcal_100: 47, protein_100: 0.9, carbs_100: 11.8, fat_100: 0.1 }],
];

function estimateMacros(term: string) {
  const e = ESTIMATES.find(([re]) => re.test(term));
  return e
    ? { kcal_100: e[1].kcal_100, protein_100: e[1].protein_100, carbs_100: e[1].carbs_100, fat_100: e[1].fat_100 }
    : { kcal_100: 0, protein_100: 0, carbs_100: 0, fat_100: 0 };
}

/* ranking determinístico dos candidatos:
   - com marca pedida: match de marca pesa mais que tudo
   - sem marca: curados/genéricos (source != openfoodfacts ou sem marca) ganham
     sobre produtos de marca (evita "queijo" -> "Queijo processed XYZ")
   - nome exato > prefixo > contém todas as palavras > contém a 1ª palavra */
export function rankFoodsTop(
  rows: Record<string, unknown>[],
  term: string,
  brand: string | null,
  n = 8,
): Record<string, unknown>[] {
  const words = termWords(term);
  if (!words.length) return [];
  // nome normalizado sem pontuação (o termo já vem sanitizado)
  const normName = (x: unknown) =>
    normFn(x).replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  const termNorm = normName(term);
  const brandNorm = brand ? normFn(brand) : "";
  const scored = rows.map((f) => {
    const n = normName(f.name);
    const b = normFn(f.brand);
    const brandMatch = !!brandNorm && (b === brandNorm || b.includes(brandNorm));
    const hasTermWord = words.length > 0 && n.includes(words[0]);
    const curated = f.source === "curado" || f.source === "generico" || !b || b === "meu registo";
    let s = 0;
    if (brandMatch) s += 200;
    /* marca igual mas nome sem a palavra-chave do produto: não serve (ex.: natilha -> chocolate biscoito) */
    if (brandMatch && !hasTermWord) s -= 150;
    if (n === termNorm) s += 120;
    else if (n.startsWith(termNorm)) s += 80;
    else if (words.length && words.every((w) => n.includes(w))) s += 60;
    else if (words.length && n.includes(words[0])) s += 25;
    if (!brand && curated) s += 40;      // sem marca pedida, genérico primeiro
    if (brand && brandMatch && curated) s += 10;
    if (n.split(/\s+/).length <= 2) s += 8;
    s -= Math.min(n.length / 12, 6);
    return { f, s };
  });
  scored.sort((a, b) => b.s - a.s);
  return scored.filter((x) => x.s > 0).slice(0, n).map((x) => x.f);
}

export function rankFoods(
  rows: Record<string, unknown>[],
  term: string,
  brand: string | null,
): Record<string, unknown> | null {
  return rankFoodsTop(rows, term, brand, 1)[0] ?? null;
}

async function fetchFoodRows(
  auth: string,
  nameWords: string[],
  brandWord: string | null,
  storeWord: string | null,
): Promise<Record<string, unknown>[]> {
  const q = new URLSearchParams({
    select: "id,name,brand,category,kcal,protein,carbs,fat,portion,source",
    limit: "100",
  });
  // AND de todas as palavras no nome (cada chave repetida = filtro AND no PostgREST)
  for (const w of nameWords) q.append("name", `ilike.*${w}*`);
  if (brandWord) q.append("brand", `ilike.*${brandWord}*`);
  if (storeWord) q.append("category", `ilike.*${storeWord}*`);
  const r = await fetch(`${SUPABASE_URL}/rest/v1/foods?${q}`, {
    headers: { Authorization: auth, apikey: SUPABASE_ANON_KEY },
  });
  if (!r.ok) return [] as Record<string, unknown>[];
  return (await r.json()) as Record<string, unknown>[];
}

async function localFoodCandidates(
  auth: string,
  term: string,
  brand: string | null,
  storeHint: string | null,
  n = 8,
): Promise<Record<string, unknown>[]> {
  if (!SUPABASE_URL || !term) return [];
  try {
    const words = termWords(term);
    if (!words.length) return [];
    const brandWords = brand ? termWords(brand) : null;
    const brandWord = brandWords && brandWords.length ? brandWords[0] : null;
    const storeWord = storeHint ? termWords(storeHint)[0] ?? null : null;
    // 1) todas as palavras no nome; 2) só as 2 primeiras; 3) só a 1ª
    const attempts: string[][] = [words, words.slice(0, 2), words.slice(0, 1)];
    let rows: Record<string, unknown>[] = [];
    for (const w of attempts) {
      rows = await fetchFoodRows(auth, w, null, null);
      if (rows.length) break;
    }
    // com marca: procurar também por marca + 1ª palavra do termo
    if (brand && brandWord) {
      const byBrand = await fetchFoodRows(auth, words.slice(0, 1), brandWord, null);
      if (byBrand.length) rows = [...rows, ...byBrand];
    }
    // com loja (ex.: "continente"): filtrar pela category "continente:..."
    if (storeWord) {
      const byStore = await fetchFoodRows(auth, words.slice(0, 2), brandWord, storeWord);
      if (byStore.length) rows = [...byStore, ...rows];
    }
    if (!rows.length) return [];
    // tirar duplicados por id
    const seen = new Set<string>();
    rows = rows.filter((f) => {
      const key = String(f.id ?? `${f.brand}|${f.name}`);
      return seen.has(key) ? false : (seen.add(key), true);
    });
    return rankFoodsTop(rows, term, brand, n);
  } catch {
    return [];
  }
}

async function localFoodSearch(
  auth: string,
  term: string,
  brand: string | null,
): Promise<Record<string, unknown> | null> {
  const list = await localFoodCandidates(auth, term, brand, null, 1);
  return list[0] ?? null;
}

/* ---------- validação nutricional (Atwater) e porções por omissão ---------- */

/* devolve {kcal_100, protein_100, carbs_100, fat_100, fixed, review} já saneados */
export function sanitizeMacros(m: {
  kcal_100: number; protein_100: number; carbs_100: number; fat_100: number;
}, origin: string): { macros: typeof m; fixed: boolean; review: boolean } {
  const clamp = (v: number, max: number) => Math.min(max, Math.max(0, Math.round(v * 10) / 10));
  let kcal = clamp(m.kcal_100, 900);
  let p = clamp(m.protein_100, 100);
  let c = clamp(m.carbs_100, 100);
  let f = clamp(m.fat_100, 100);
  const atwater = 4 * p + 4 * c + 9 * f;
  let fixed = false;
  let review = false;
  if (kcal > 0 && atwater > 0) {
    const diff = Math.abs(kcal - atwater);
    const tol = Math.max(25, 0.22 * Math.max(kcal, atwater));
    if (diff > tol) {
      if (origin === "estimate") {
        kcal = Math.round(atwater); // estimativa do LLM inconsistente -> usa Atwater
        fixed = true;
      } else {
        review = true; // valor de base real inconsistente -> avisa o utilizador
      }
    }
  }
  if (kcal > 0 && p === 0 && c === 0 && f === 0) review = true;
  return { macros: { kcal_100: kcal, protein_100: p, carbs_100: c, fat_100: f }, fixed, review };
}

/* peso unitário por omissão para contáveis (g) — usado quando o LLM dá
   unit="unidade" sem gramas; prefere sempre a portion da base local */
const UNIT_PORTIONS: [RegExp, number][] = [
  [/ovo/i, 50],
  [/banana/i, 120],
  [/ma[cç]a/i, 180],
  [/laranja|pera|p[êe]sssego/i, 170],
  [/iogurte|skyr/i, 170],
  [/fatia.*p[aã]o|p[aã]o.*fatia/i, 30],
  [/fatia|queijo/i, 15],
  [/pastel de nata/i, 65],
  [/bolacha|torrada/i, 25],
  [/sande|tosta|bifana|prego/i, 120],
];

export function defaultUnitGrams(label: string, localPortion: number | null): number {
  if (localPortion && localPortion > 0 && localPortion <= 1000) return localPortion;
  for (const [re, g] of UNIT_PORTIONS) if (re.test(label)) return g;
  return 100;
}

async function upsertFood(auth: string, f: Record<string, unknown>): Promise<void> {
  if (!SUPABASE_URL) return;
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/foods?on_conflict=id`, {
      method: "POST",
      headers: {
        Authorization: auth,
        apikey: SUPABASE_ANON_KEY,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates",
      },
      body: JSON.stringify(f),
    });
  } catch {
    /* nunca quebrar o parse por causa do upsert */
  }
}

/* ---------- Open Food Facts ---------- */

const offCache = new Map<string, Record<string, unknown> | null>();

interface OffProduct {
  product_name?: string;
  brands?: string;
  countries?: string;
  serving_size?: string;
  nutriments?: Record<string, number>;
}

async function offSearch(
  term: string,
  brand: string | null,
): Promise<{ kcal: number; protein: number; carbs: number; fat: number; brand: string; name: string; brandMatch: boolean } | null> {
  const key = `${term.toLowerCase().trim()}|${(brand ?? "").toLowerCase()}`;
  if (offCache.has(key)) return offCache.get(key) ?? null;

  const norm = (x: unknown) =>
    String(x ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const num = (v: unknown) => (v == null ? 0 : Number(v) || 0);
  const url = (host: string, t: string) =>
    `https://${host}/cgi/search.pl?search_terms=${encodeURIComponent(t)}` +
    `&json=1&page_size=20&fields=product_name,brands,countries,serving_size,nutriments`;

  try {
    // 1ª tentativa: produto + marca no pt.; fallback: termo no pt., depois world
    const attempts: Array<[string, string]> = brand
      ? [["pt.openfoodfacts.org", `${term} ${brand}`], ["pt.openfoodfacts.org", term], ["world.openfoodfacts.org", term]]
      : [["pt.openfoodfacts.org", term]];
    let products: OffProduct[] = [];
    for (const [host, t] of attempts) {
      if (products.length === 0 && offDebug.length > 0) {
        await new Promise((r) => setTimeout(r, 400)); // respeitar rate limit da OFF
      }
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), OFF_TIMEOUT_MS);
      let r = await fetch(url(host, t), { headers: { "User-Agent": OFF_UA }, signal: ctrl.signal });
      clearTimeout(timer);
      if (r.status === 503) {
        // 503 costuma ser transitorio: uma retry curta
        await new Promise((res) => setTimeout(res, 500));
        const ctrl2 = new AbortController();
        const timer2 = setTimeout(() => ctrl2.abort(), OFF_TIMEOUT_MS);
        r = await fetch(url(host, t), { headers: { "User-Agent": OFF_UA }, signal: ctrl2.signal });
        clearTimeout(timer2);
      }
      if (!r.ok) {
        offDebug.push(`"${t}" @${host.split(".")[0]}: HTTP ${r.status}`);
        continue;
      }
      const body = await r.json();
      products = ((body?.products ?? []) as OffProduct[]).filter(
        (p) => num(p.nutriments?.["energy-kcal_100g"]) > 0,
      );
      offDebug.push(`"${t}" @${host.split(".")[0]}: ${products.length} resultados`);
      if (products.length) break;
    }
    if (!products.length) {
      offCache.set(key, null);
      return null;
    }

    const firstTerm = norm(term).split(" ")[0] ?? "";
    const brandNorm = norm(brand);
    const best = products
      .map((p) => {
        const n = p.nutriments!;
        const pt = norm(p.countries).includes("portugal");
        const nameHit = norm(p.product_name).includes(firstTerm);
        const brandMatch = !!brand && norm(p.brands).includes(brandNorm);
        const complete =
          num(n["proteins_100g"]) > 0 && num(n["carbohydrates_100g"]) >= 0 && num(n["fat_100g"]) > 0;
        return {
          kcal: Math.round(num(n["energy-kcal_100g"])),
          protein: +num(n["proteins_100g"]).toFixed(1),
          carbs: +num(n["carbohydrates_100g"]).toFixed(1),
          fat: +num(n["fat_100g"]).toFixed(1),
          brand: String(p.brands ?? "").split(",")[0]?.trim() ?? "",
          name: String(p.product_name ?? "").slice(0, 60),
          brandMatch,
          score: (brandMatch ? 5 : 0) + (nameHit ? 2 : 0) + (pt ? 2 : 0) + (complete ? 1 : 0),
        };
      })
      .sort((a, b) => b.score - a.score)[0] ?? null;
    // com marca indicada mas sem produto dessa marca: devolver o genérico
    // com brandMatch=false (o caller marca needs_review para o user confirmar)
    offCache.set(key, best);
    return best;
  } catch {
    offCache.set(key, null);
    return null; // erros da OFF nunca quebram o parse
  }
}

function slug(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 60);
}

/* ---------- main ---------- */

Deno.serve((req) =>
  handle(req).catch((e) => {
    // nunca devolver 500 seco sem CORS (o browser reporta "failed to send")
    try {
      return json({ error: `erro interno: ${String(e).slice(0, 120)}` }, req, 500);
    } catch {
      return new Response(JSON.stringify({ error: "erro interno" }), {
        status: 500,
        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
      });
    }
  }),
);

async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(req) });
  }
  const auth = req.headers.get("Authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  const user = await verifyUser(token);
  if (!user) {
    return json({ error: "não autenticado" }, req, 401);
  }
  if (rateLimited(user.id)) {
    return json({ error: "limite de pedidos excedido" }, req, 429);
  }
  const key = Deno.env.get("MISTRAL_API_KEY");
  if (!key) {
    return json({ error: "MISTRAL_API_KEY não configurado (Edge Function secrets)" }, req, 500);
  }

  const rawBody = await req.text();
  if (rawBody.length > 100_000) {
    return json({ error: "body demasiado grande" }, req, 413);
  }
  let text = "";
  let history: { role: string; content: string }[] = [];
  try {
    const body = JSON.parse(rawBody);
    text = String(body?.text ?? "").slice(0, 500);
    /* só roles user/assistant e conteúdo string (senão injeta mensagens system) */
    history = (Array.isArray(body?.history) ? body.history : [])
      .filter(
        (m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string",
      )
      .slice(-8)
      .map((m) => ({ role: m.role as string, content: (m.content as string).slice(0, 2000) }));
  } catch {
    return json({ error: "body inválido" }, req, 400);
  }
  if (!text.trim()) return json({ error: "texto em falta" }, req, 400);

  async function askMistral(messages: { role: string; content: string }[]): Promise<string> {
    const r = await fetch(MISTRAL_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0.1,
        max_tokens: 1100,
        response_format: { type: "json_object" },
        messages,
      }),
    });
    if (!r.ok) throw new Error(`mistral ${r.status}`);
    const d = await r.json();
    return String(d?.choices?.[0]?.message?.content ?? "");
  }

  let content = "";
  try {
    content = await askMistral([
      { role: "system", content: SYSTEM },
      ...history,
      { role: "user", content: text },
    ]);
  } catch (e) {
    return json({ error: `mistral indisponível: ${e}` }, req, 502);
  }

  const parseItems = (c: string): unknown[] => {
    c = c.trim().replace(/^```(json)?/i, "").replace(/```$/, "").trim();
    try {
      const start = c.indexOf("{");
      const end = c.lastIndexOf("}");
      const doc = JSON.parse(c.slice(start, end + 1));
      return Array.isArray(doc?.items) ? doc.items : [];
    } catch {
      return [];
    }
  };

  let raw: unknown[] = parseItems(content);
  if (!raw.length) {
    // retry único: JSON invalid ou vazio — insistir no formato
    try {
      content = await askMistral([
        { role: "system", content: SYSTEM },
        ...history,
        { role: "user", content: text },
        { role: "assistant", content },
        { role: "user", content: "Isso não é JSON válido no formato pedido. Responde APENAS com o objeto JSON de items, sem texto à volta." },
      ]);
      raw = parseItems(content);
    } catch {}
  }

  const state = { offCalls: 0 };
  interface ParsedItem {
    label: string;
    brand: string | null;
    storeHint: string | null;
    unit: string;
    quantity: number;
    grams: number;
    term: string;
    unitWord?: string | null;
    macros: { kcal_100: number; protein_100: number; carbs_100: number; fat_100: number };
    candidates: { local?: Record<string, unknown>; remote?: FsResult & { source: string } }[];
  }
  const parsed: ParsedItem[] = [];

  /* recolha de candidatos de um item: base local top N + remoto
     FatSecret/OFF quando há marca/loja ou a local não tem match forte */
  async function collectFor(
    label: string,
    brand: string | null,
    storeHint: string | null,
    unit: string,
    quantity: number,
    grams: number,
    termRaw: string,
    macros: ParsedItem["macros"],
    unitWord?: string | null,
  ): Promise<ParsedItem> {
    let term = sanitizeTerm(termRaw).slice(0, 60);
    // termo de pesquisa limpo: a marca nunca entra no termo (vem à parte)
    if (brand) {
      const brandWords = new Set(normFn(brand).split(/\s+/).filter(Boolean));
      const cleaned = term.split(/\s+/).filter((w) => !brandWords.has(normFn(w))).join(" ").trim();
      if (cleaned) term = cleaned;
    }
    const candidates: ParsedItem["candidates"] = [];
    let locals = await localFoodCandidates(auth, term, brand, storeHint, 8);
    if (!locals.length && term !== sanitizeTerm(label)) {
      locals = await localFoodCandidates(auth, sanitizeTerm(label), brand, storeHint, 8);
    }
    /* se nenhum local tem a palavra-chave do produto, a local está fraca — ir ao remoto também */
    const firstWord = termWords(term)[0] ?? "";
    const strongLocal = firstWord
      ? locals.filter((l) => normFn(String(l.name)).includes(firstWord))
      : locals;
    const weakLocal = locals.filter((l) => !strongLocal.includes(l));
    const needRemote = brand || storeHint || !strongLocal.length;
    let remoteCand: { remote: FsResult & { source: string } } | null = null;
    if (needRemote && state.offCalls < MAX_OFF_CALLS) {
      state.offCalls++;
      let remote: FsResult | null = await fsSearch(term, brand);
      let remoteSource = "fatsecret";
      if (!remote) {
        const off = await offSearch(term, brand);
        if (off) {
          remote = {
            kcal: off.kcal, protein: off.protein, carbs: off.carbs, fat: off.fat,
            brand: off.brand, name: off.name, brandMatch: off.brandMatch,
          };
          remoteSource = "openfoodfacts";
        }
      }
      if (remote) remoteCand = { remote: { ...remote, source: remoteSource } };
    }
    /* ordem: locais fortes (com a palavra-chave) -> remoto -> locais fracos */
    for (const l of strongLocal) candidates.push({ local: l });
    if (remoteCand) candidates.push(remoteCand);
    for (const l of weakLocal) candidates.push({ local: l });
    if (!candidates.length) candidates.push({}); // sem candidatos: segue como estimate
    return { label, brand, storeHint, unit, quantity, grams, term, macros, candidates, unitWord };
  }

  /* fase 1: parse LLM + candidatos por item */
  for (const it of (Array.isArray(raw) ? raw : []).slice(0, 20)) {
    const p = it as Record<string, unknown>;
    const label = String(p?.label ?? "").slice(0, 80);
    const brand = p?.brand ? String(p.brand).slice(0, 40) : null;
    const storeHint = p?.store_hint ? String(p.store_hint).slice(0, 40) : null;
    let unit = ["g", "ml", "unidade"].includes(String(p?.unit)) ? String(p.unit) : "g";
    let quantity = Math.max(0, Math.round(Number(p?.quantity) || 0));
    let grams = Math.max(0, Math.round(Number(p?.grams) || 0));
    if (!label || (quantity <= 0 && grams <= 0)) continue;
    if (unit === "unidade" && grams > 0 && quantity <= 0) quantity = 1;
    if (unit !== "unidade" && quantity > 0) grams = quantity;
    const macros = {
      kcal_100: Math.max(0, Number(p?.kcal_100g) || 0),
      protein_100: Math.max(0, Number(p?.protein_100g) || 0),
      carbs_100: Math.max(0, Number(p?.carbs_100g) || 0),
      fat_100: Math.max(0, Number(p?.fat_100g) || 0),
    };
    parsed.push(
      await collectFor(
        label, brand, storeHint, unit, quantity, grams,
        String(p?.product_search || label), macros,
      ),
    );
  }

  /* fase 1b: componentes que o LLM não cobriu (ou devolveu 0 itens) — chunker
     determinista + pesquisa direta na BD local / FatSecret / OFF por item */
  for (const c of detChunks(text)) {
    const cw = termWords(c.term);
    if (!cw.length) continue;
    const covered = parsed.some((p) => {
      const s = new Set(termWords(`${p.term} ${p.label}`));
      return cw.some((w) => s.has(w));
    });
    if (covered) continue;
    parsed.push(
      await collectFor(
        c.label, c.brand, c.storeHint, c.unit, c.quantity, c.grams,
        c.term, estimateMacros(c.term), c.unitWord,
      ),
    );
  }

  /* fase 2: o Mistral escolhe o melhor candidato por item (ve texto + histórico);
     se ficar ambíguo, devolve "question" e o utilizador responde como num chat */
  let picks: Record<number, number> = {};
  let question: string | null = null;
  if (parsed.length) {
    const selPayload = {
      texto: text,
      itens: parsed.map((x, i) => ({
        i,
        label: x.label,
        brand: x.brand,
        store_hint: x.storeHint,
        product_search: x.term,
        quantity: x.quantity,
        unit: x.unit,
        grams: x.grams,
        candidatos: x.candidates.map((c, j) =>
          c.local
            ? {
                j,
                id: String(c.local.id),
                name: String(c.local.name),
                brand: (c.local.brand as string) || null,
                kcal: Number(c.local.kcal) || 0,
                portion: Number(c.local.portion) || 0,
                source: String(c.local.source ?? "local"),
              }
            : c.remote
              ? {
                  j,
                  name: c.remote.name,
                  brand: c.remote.brand,
                  kcal: c.remote.kcal,
                  source: c.remote.source,
                }
              : { j, name: "(sem candidato)", brand: null, kcal: 0, source: "nenhum" },
        ),
      })),
    };
    try {
      const selContent = await askMistral([
        { role: "system", content: SELECT_SYSTEM },
        ...history,
        { role: "user", content: JSON.stringify(selPayload) },
      ]);
      const c0 = selContent.trim().replace(/^```(json)?/i, "").replace(/```$/, "").trim();
      const doc = JSON.parse(c0.slice(c0.indexOf("{"), c0.lastIndexOf("}") + 1));
      const arr = Array.isArray(doc?.picks) ? doc.picks : [];
      for (const pk of arr) {
        const i = Number(pk?.i);
        const c = Number(pk?.c);
        if (
          Number.isInteger(i) && i >= 0 && i < parsed.length &&
          Number.isInteger(c) && (c === -1 || (c >= 0 && c < parsed[i].candidates.length))
        ) {
          picks[i] = c;
        }
      }
      if (typeof doc?.question === "string" && doc.question.trim()) {
        question = doc.question.trim().slice(0, 300);
      }
    } catch {}
  }
  // se há pergunta de esclarecimento, devolve só a pergunta (o chat continua no próximo pedido)
  if (question) {
    return json({ items: [], question }, req);
  }

  /* fase 3: construir os itens com o candidato escolhido */
  const items = [];
  for (let i = 0; i < parsed.length; i++) {
    const x = parsed[i];
    /* pick -1 = "nenhum local serve": usar o 1º remoto se houver; senão, estimate com review */
    const picked = picks[i] ?? 0;
    const cand = picked === -1
      ? (x.candidates.find((c) => c.remote) ?? {})
      : (x.candidates[picked] ?? {});
    const noCandidate = picked === -1 && !cand.remote;
    let origin = "estimate";
    let needsReview = noCandidate; // nenhum candidato local nem remoto: estimativa marcada para revisão
    let macros = x.macros;
    let foodId: string | null = null;
    let foodName = x.label;
    let local: Record<string, unknown> | null = null;

    if (cand.local) {
      local = cand.local;
      origin = "local";
      macros = {
        kcal_100: Number(local.kcal) || macros.kcal_100,
        protein_100: Number(local.protein) || 0,
        carbs_100: Number(local.carbs) || 0,
        fat_100: Number(local.fat) || 0,
      };
      foodId = String(local.id);
      foodName = local.brand ? `${local.name} (${local.brand})` : String(local.name);
    } else if (cand.remote && cand.remote.kcal > 0) {
      const remote = cand.remote;
      origin = remote.source;
      macros = { kcal_100: remote.kcal, protein_100: remote.protein, carbs_100: remote.carbs, fat_100: remote.fat };
      foodName = remote.name || x.label;
      foodId = `off-${slug(`${remote.name} ${remote.brand}`)}`;
      needsReview = !remote.brandMatch; // produto genérico no lugar da marca pedida
      // enriquecer a base: próxima vez sai local (JWT do user; nunca service key)
      await upsertFood(auth, {
        id: foodId,
        name: (remote.name || x.label).slice(0, 60),
        brand: remote.brand || x.brand || "",
        category: x.storeHint ? `continente:${x.storeHint}` : "",
        kcal: remote.kcal,
        protein: remote.protein,
        carbs: remote.carbs,
        fat: remote.fat,
        portion: 100,
        source: origin,
      });
    }

    // ---- validação de unidades pós-parse ----
    let unit = x.unit;
    if (origin !== "estimate") {
      const looksLiquid = LIQUID_RE.test(foodName) || LIQUID_RE.test(x.label);
      if (unit === "g" && looksLiquid) unit = "ml";
      else if (unit === "ml" && !looksLiquid) {
        unit = "g";
        needsReview = true;
      }
    } else if (unit === "ml" && !LIQUID_RE.test(x.label)) {
      needsReview = true; // unidade suspeita sem match para validar
    }

    // ---- porções por omissão ----
    let { quantity, grams } = x;
    const localPortion = local ? Number(local.portion) || null : null;
    let portionDefault = false;
    if (unit === "unidade" && quantity > 0 && grams <= 0) {
      grams = Math.round(quantity * defaultUnitGrams(`${foodName} ${x.unitWord ?? ""}`, localPortion));
    }
    if (unit !== "unidade" && quantity > 0 && grams <= 0) grams = quantity;
    if (quantity <= 0 && grams <= 0) {
      // "comi um iogurte" sem quantidade: 1 porção da base (ou default)
      const pg = localPortion && localPortion > 0 ? localPortion : defaultUnitGrams(`${foodName} ${x.unitWord ?? ""}`, null);
      quantity = pg;
      grams = pg;
      unit = "g";
      portionDefault = true;
    }

    // ---- validação nutricional (Atwater + clamps) em TODOS os itens ----
    const san = sanitizeMacros(macros, origin);
    macros = san.macros;
    if (san.fixed) needsReview = true;
    if (san.review) needsReview = true;

    const g = unit === "unidade" ? grams : quantity;
    const scale = (v: number) => (g > 0 ? (v * g) / 100 : 0);
    items.push({
      label: foodName,
      brand: x.brand,
      unit,
      quantity,
      grams: g,
      kcal: Math.round(scale(macros.kcal_100)),
      protein: +scale(macros.protein_100).toFixed(1),
      carbs: +scale(macros.carbs_100).toFixed(1),
      fat: +scale(macros.fat_100).toFixed(1),
      kcal_100: macros.kcal_100,
      protein_100: macros.protein_100,
      carbs_100: macros.carbs_100,
      fat_100: macros.fat_100,
      origin,
      needs_review: needsReview,
      portion_default: portionDefault,
      food_id: foodId,
    });
  }

  /* palavras significativas do texto que nenhum item cobre -> "Não reconhecido" */
  const EXTRA_STOP = new Set([
    "fatia", "fatias", "g", "gr", "kg", "ml", "l", "colher", "colheres",
    "copo", "copos", "xicara", "xicaras", "prato", "pratos", "acucar", "acucar",
  ]);
  const coveredWords = new Set(
    items.flatMap((it) => termWords(`${it.label} ${it.brand ?? ""}`)),
  );
  const unknownText = normFn(text).replace(/^(comi|jantei|almocei|almoei|tomei|bebi)\s+/, "");
  const unknown = [
    ...new Set(
      termWords(unknownText).filter(
        (w) =>
          w.length > 2 &&
          !EXTRA_STOP.has(w) &&
          !/^\d+(g|gr|kg|ml|l)$/.test(w) &&
          !coveredWords.has(w),
      ),
    ),
  ];

  return json({ items, unknown }, req);
}
