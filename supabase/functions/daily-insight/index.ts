// Edge Function: insight diário automático (1 chamada ao Mistral, sem streaming).
// O site chama POST /functions/v1/daily-insight com o JWT do utilizador —
// TODAS as consultas a dados usam esse JWT (RLS aplica-se; nunca service key).
// Escreve 1 linha em public.insights (upsert por date) e devolve { date, text }.
// Requer o secret MISTRAL_API_KEY. Deploy (dashboard): Edge Functions -> New
// function -> "daily-insight" -> colar este ficheiro.

const MISTRAL_URL = "https://api.mistral.ai/v1/chat/completions";
const MODEL = "mistral-small-latest";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const TZ = "Europe/Lisbon";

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

function today(): string {
  return new Date().toLocaleDateString("sv-SE", { timeZone: TZ }); // YYYY-MM-DD
}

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

/* consulta PostgREST com o JWT do utilizador (RLS do dono aplica-se) */
async function pg(auth: string, path: string): Promise<unknown> {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: {
      Authorization: `Bearer ${auth}`,
      apikey: SUPABASE_ANON_KEY,
      Accept: "application/json",
    },
  });
  if (!r.ok) return null;
  return r.json();
}

async function pgWrite(auth: string, table: string, body: unknown): Promise<boolean> {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${table}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${auth}`,
      apikey: SUPABASE_ANON_KEY,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify(body),
  });
  return r.ok;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const r1 = (x: number | null) => (x == null ? null : Math.round(x * 10) / 10);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders(req) });
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json", ...corsHeaders(req) },
    });
  }

  const auth = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const user = await verifyUser(auth);
  if (!user) {
    return new Response(JSON.stringify({ error: "unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json", ...corsHeaders(req) },
    });
  }

  const key = Deno.env.get("MISTRAL_API_KEY") ?? "";
  if (!key) {
    return new Response(JSON.stringify({ error: "sem MISTRAL_API_KEY" }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders(req) },
    });
  }

  const t = today();
  const d7 = new Date(Date.now() - 6 * 86400000).toLocaleDateString("sv-SE", { timeZone: TZ });
  const d28 = new Date(Date.now() - 27 * 86400000).toLocaleDateString("sv-SE", { timeZone: TZ });

  // agregados com o JWT do utilizador
  const daily = (await pg(auth, `daily?select=date,sleep_hours,hrv,resting_hr,steps,active_kcal&date=gte.${d7}&date=lte.${t}&order=date`)) as Record<string, number | string>[] | null;
  const load = (await pg(auth, `training_load?select=date,tss,ctl,atl,tsb&date=gte.${d28}&date=lte.${t}&order=date`)) as Record<string, number | string>[] | null;
  const acts = (await pg(auth, `activities?select=start,distance_km,duration_s,type,tss&start=gte.${d7}T00:00:00&start=lte.${t}T23:59:59`)) as Record<string, unknown>[] | null;
  const planned = (await pg(auth, `planned_workouts?select=id,date,name,data&date=eq.${t}`)) as Record<string, unknown>[] | null;
  // planned_done é chaveado por id do workout (não tem coluna date)
  const plannedDone = (await pg(auth, `planned_done?select=id`)) as { id: string }[] | null;
  // race_targets tem race_date (não date)
  const race = (await pg(auth, `race_targets?select=name,race_date,distance_km&race_date=gte.${t}&order=race_date&limit=1`)) as Record<string, unknown>[] | null;
  const todayDaily = (daily ?? []).find((d) => String(d.date) === t) ?? null;
  const todayLoad = (load ?? []).find((d) => String(d.date) === t) ?? null;

  const week = (daily ?? []).slice(-7);
  const runs = (acts ?? []).filter((a) => String(a.type).includes("running"));
  const ctx = {
    hoje: t,
    hoje_daily: todayDaily,
    hoje_load: todayLoad,
    media_7d: {
      sono_h: r1(avg(week.map((d) => Number(d.sleep_hours)).filter((x) => isFinite(x)))),
      hrv_ms: r1(avg(week.map((d) => Number(d.hrv)).filter((x) => isFinite(x)))),
      fc_repouso: r1(avg(week.map((d) => Number(d.resting_hr)).filter((x) => isFinite(x)))),
      tss: r1(avg(week.map((d) => Number((load ?? []).find((l) => l.date === d.date)?.tss ?? 0)).filter((x) => isFinite(x)))),
    },
    ultimos_7d: {
      treinos: (acts ?? []).length,
      corridas: runs.length,
      km: r1(runs.reduce((a, x) => a + Number(x.distance_km || 0), 0)),
    },
    ctl_atl_tsb_hoje: todayLoad
      ? { ctl: r1(Number(todayLoad.ctl)), atl: r1(Number(todayLoad.atl)), tsb: r1(Number(todayLoad.tsb)) }
      : null,
    plano_hoje: (planned ?? []).map((p) => ({
      nome: p.name,
      feito: (plannedDone ?? []).some((d) => d.id === p.id),
    })),
    proxima_prova: (race ?? [])[0] ?? null,
  };

  const system =
    `És o treinador do Health Controller. HOJE É ${t} (${TZ}). Responde em português de Portugal, ` +
    `1-2 frases curtas e diretas, com os números reais do contexto. Sem emojis, sem listes, sem "Aqui está". ` +
    `Foca no que hoje pede atenção: carga de treino (CTL/ATL/TSB), sono/HRV vs média da semana, ` +
    `treino planeado para hoje e próxima prova. Se os dados estiverem vazios, diz isso em uma frase.`;

  let text = "";
  try {
    const r = await fetch(MISTRAL_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0.4,
        max_tokens: 220,
        messages: [
          { role: "system", content: system },
          { role: "user", content: `Contexto de hoje:\n${JSON.stringify(ctx, null, 1)}\n\nInsight de hoje:` },
        ],
      }),
    });
    if (r.ok) {
      const doc = await r.json();
      text = String(doc?.choices?.[0]?.message?.content ?? "").trim();
    }
  } catch {
    // segue sem texto
  }

  if (!text) {
    return new Response(JSON.stringify({ error: "mistral sem resposta" }), {
      status: 502,
      headers: { "Content-Type": "application/json", ...corsHeaders(req) },
    });
  }

  // guarda (upsert por date) — RLS deixa porque o JWT é do dono
  await pgWrite(auth, "insights", { date: t, text });

  return new Response(JSON.stringify({ date: t, text }), {
    status: 200,
    headers: { "Content-Type": "application/json", ...corsHeaders(req) },
  });
});
