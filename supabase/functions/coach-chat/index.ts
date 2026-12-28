// Edge Function: treinador conversacional (function calling + streaming).
// O site chama via fetch a /functions/v1/coach-chat com o JWT do utilizador —
// TODAS as consultas a dados usam esse JWT (RLS aplica-se; nunca service key).
// Requer o secret MISTRAL_API_KEY. SÓ LEITURA: nenhuma ferramenta escreve.
// Deploy (dashboard): Edge Functions -> New function -> "coach-chat" -> colar este ficheiro.

const MISTRAL_URL = "https://api.mistral.ai/v1/chat/completions";
const MODEL = "mistral-small-latest";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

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

/* ---------- segurança do handler ---------- */

/* valida o JWT no Auth do Supabase (equivalente a supabase.auth.getUser(token)):
   sem isto, qualquer "Bearer x" falso chegava ao Mistral e gastava a chave */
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

/* rate limit em memória (por instância da function): 20 pedidos/min por user */
const RL_MAX = 20;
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

/* sanitização dos argumentos das ferramentas (quem controla estes valores é o modelo) */
const safeDate = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? String(v) : null);
const safeWord = (v: unknown) => (/^[a-z_]{1,40}$/.test(String(v ?? "")) ? String(v) : null);
/* valor entre aspas para filtros PostgREST (escapa " duplicando) */
const pgq = (v: unknown) => `"${String(v).replaceAll('"', '""')}"`;

const systemPrompt = () => `És o treinador do Health Controller. Responde em português de Portugal, com frases curtas e os números reais das ferramentas. Nunca inventas dados; se faltarem dados, dizes claramente o que falta. Podes fazer 2-3 chamadas a ferramentas antes de responder.

HOJE É ${today()} (dia exato em ${TZ}, calculado no servidor). Toda âncora temporal — "hoje", "esta semana", "últimos N dias", "ontem" — conta SEMPRE a partir desta data, incluindo hoje. O arquivo Garmin termina a 04/10/2026, mas essa NÃO é a data atual: nunca uses 04/10/2026 (nem outra data do arquivo) como âncora "agora". Para períodos relativos usa o parâmetro days das ferramentas (o servidor calcula start/end a partir de hoje) ou end_date=${today()}.

Contexto do utilizador:
- Histórico de treinos: 7 anos de Garmin (arquivo congelado até 04/10/2026), depois Suunto em direto
- As calorias ativas do daily JÁ INCLUEM a energia dos treinos
- Balanço nutricional = kcal ingeridas − calorias ativas; meta de perda de peso: 1800 kcal/dia
- Sono/HRV/FC repouso vêm do daily; peso e composição do body_metrics
- Treinos planeados (Treinus) em planned_workouts
- Ritmo de corrida: se pedirem, calcula min/km a partir de duration_s e distance_km
- Para splits/intervalos/FC por km de um treino específico, usa query_activity_detail com a data
- Se o utilizador pedir um gráfico/evolução (ex.: "monta um gráfico com os dias"), usa query_daily com days
  ou start/end: o servidor envia o gráfico automaticamente (evento chart) com a série; o teu texto
  deve apenas apresentar os números — nunca desenhes gráficos em ASCII/texto`;

const TOOLS = [
  {
    type: "function",
    function: {
      name: "query_activities",
      description:
        "Treinos feitos (corridas, caminhadas, força…). Devolve agregados (n.º, km, kcal, tempo) e a lista resumida. Usa para 'quantos km corri', 'treinos desta semana', etc.",
      parameters: {
        type: "object",
        properties: {
          start_date: { type: "string", description: "YYYY-MM-DD (opcional)" },
          end_date: { type: "string", description: "YYYY-MM-DD (opcional)" },
          type: { type: "string", description: "running | walking | strength_training | … (opcional)" },
          limit: { type: "number", description: "máx. atividades (por defeito 50)" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "query_daily",
      description:
        "Métricas diárias: sleep_hours, hrv, resting_hr, steps, active_kcal ou total_kcal. Devolve média/mín/máx e os valores do período.",
      parameters: {
        type: "object",
        properties: {
          metric: { type: "string", description: "sleep_hours | hrv | resting_hr | steps | active_kcal | total_kcal" },
          start_date: { type: "string", description: "YYYY-MM-DD (opcional; nunca depois de hoje)" },
          end_date: { type: "string", description: "YYYY-MM-DD (opcional; o servidor limita a hoje)" },
          days: { type: "number", description: "alternativa a start/end: últimos N dias incluindo hoje (o servidor calcula)" },
        },
        required: ["metric"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "query_body",
      description: "Peso e composição corporal (body_metrics). Sem datas = últimos 30 dias.",
      parameters: {
        type: "object",
        properties: {
          start_date: { type: "string" },
          end_date: { type: "string" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "query_meals",
      description:
        "Refeições e macros por dia, com o saldo nutricional (ingerido − calorias ativas do dia). Sem datas = últimos 7 dias.",
      parameters: {
        type: "object",
        properties: {
          date: { type: "string", description: "YYYY-MM-DD de um dia específico (opcional)" },
          days: { type: "number", description: "n.º de dias para trás (por defeito 7)" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "query_activity_detail",
      description:
        "Detalhes de um treino de um dia: splits por km (ritmo, FC média/máx, elevação, cadência), FC média global. Usa quando pedirem intervalos, splits, ritmo por km, FC do treino.",
      parameters: {
        type: "object",
        properties: {
          date: { type: "string", description: "YYYY-MM-DD do treino" },
        },
        required: ["date"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "query_hydration",
      description: "Água registada por dia (ml; meta 3000 ml).",
      parameters: {
        type: "object",
        properties: {
          days: { type: "number", description: "n.º de dias para trás (por defeito 7)" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_personal_records",
      description: "Melhores marcas oficiais (1 km, 1 milha, 5 km, 10 km, meia maratona, maratona).",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "get_planned_workouts",
      description: "Treinos planeados (Treinus), atuais e futuros, com briefing.",
      parameters: {
        type: "object",
        properties: {
          days: { type: "number", description: "n.º de dias à frente (por defeito 14)" },
        },
      },
    },
  },
];

/* ---------- helpers PostgREST (JWT do user; RLS aplica) ---------- */

async function pg(auth: string, path: string): Promise<Record<string, unknown>[] | null> {
  if (!SUPABASE_URL) return null;
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      headers: { Authorization: auth, apikey: SUPABASE_ANON_KEY },
    });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

/* dia exato do utilizador (Europe/Lisbon), não UTC — âncoras temporais
   ("hoje", "últimos N dias") têm de usar sempre esta data do servidor */
const TZ = "Europe/Lisbon";
const tzParts = (d: Date) => {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(d);
  const g = (t: string) => Number(p.find((x) => x.type === t)?.value);
  return { y: g("year"), m: g("month"), d: g("day") };
};
const isoTZ = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const today = () => {
  const { y, m, d } = tzParts(new Date());
  return isoTZ(y, m, d);
};
const addDays = (n: number) => {
  const { y, m, d } = tzParts(new Date());
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return isoTZ(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
};

/* janela temporal sempre ancorada ao servidor: end nunca passa de hoje;
   se vier "days", o servidor calcula start/end e ignora as datas do modelo */
const clampWindow = (a: Record<string, unknown>, defDays = 30): { start: string; end: string } => {
  const now = today();
  let end = safeDate(a.end_date) ?? now;
  if (end > now) end = now;
  let start = safeDate(a.start_date);
  const days = Number(a.days);
  if (Number.isFinite(days) && days > 0) {
    start = addDays(-(Math.min(Math.round(days), 365) - 1));
    end = now;
  }
  if (!start) start = addDays(-defDays);
  if (start > end) start = end;
  return { start, end };
};

function summarizeActivities(rows: Record<string, unknown>[]) {
  const runKm = rows
    .filter((r) => ["running", "trail_running", "treadmill_running"].includes(String(r.type)))
    .reduce((s, r) => s + (Number(r.distance_km) || 0), 0);
  return {
    count: rows.length,
    total_km: +rows.reduce((s, r) => s + (Number(r.distance_km) || 0), 0).toFixed(1),
    running_km: +runKm.toFixed(1),
    total_time_min: Math.round(rows.reduce((s, r) => s + (Number(r.duration_s) || 0), 0) / 60),
    total_kcal: Math.round(rows.reduce((s, r) => s + (Number(r.kcal) || 0), 0)),
    activities: rows.slice(0, 20).map((r) => ({
      date: String(r.start || "").slice(0, 10),
      name: r.name,
      type: r.type,
      km: Number(r.distance_km) || 0,
      min: Math.round((Number(r.duration_s) || 0) / 60),
      kcal: r.kcal ?? null,
      avg_hr: r.avg_hr ?? null,
      source: r.source,
    })),
  };
}

function summarizeMetric(metric: string, rows: Record<string, unknown>[]) {
  const vals = rows
    .map((r) => ({ date: String(r.date).slice(0, 10), v: Number(r[metric]) }))
    .filter((x) => Number.isFinite(x.v) && x.v !== 0);
  if (!vals.length) return { count: 0 };
  const sum = vals.reduce((s, x) => s + x.v, 0);
  return {
    count: vals.length,
    avg: +(sum / vals.length).toFixed(1),
    min: Math.min(...vals.map((x) => x.v)),
    max: Math.max(...vals.map((x) => x.v)),
    values: vals.length > 60 ? vals.slice(-60) : vals,
  };
}

/* ---------- gráficos no chat ---------- */
const METRIC_LABEL: Record<string, string> = {
  sleep_hours: "Sono (horas)",
  hrv: "HRV (ms)",
  resting_hr: "FC em repouso (bpm)",
  steps: "Passos",
  active_kcal: "Calorias ativas (kcal)",
  total_kcal: "Calorias totais (kcal)",
};
/* pedido explícito de gráfico/evolução (o servidor gera o chart a partir do query_daily) */
const CHART_RE = /(gr[aá]fico|plot|desenh|evolu[cç][aã]o|por dia|em barras|em linhas|s[ée]rie|ao longo dos dias|dos dias)/i;

/* ---------- executores das ferramentas (SÓ LEITURA) ---------- */

const TOOL_RUNNERS: Record<string, (auth: string, args: Record<string, unknown>) => Promise<unknown>> = {
  async query_activities(auth, a) {
    const { start: sd, end: ed } = clampWindow(a, 30);
    const ty = safeWord(a.type);
    const lim = Math.min(Number(a.limit) || 50, 200);
    const p = new URLSearchParams({
      select: "name,type,start,distance_km,duration_s,kcal,avg_hr,source",
      order: "start.desc",
      limit: String(lim),
    });
    if (sd) p.set("start", `gte.${sd} 00:00:00`);
    if (ed) p.set("end", `lte.${ed} 23:59:59`);
    let path = `activities?${p}`;
    if (sd && ed) {
      path = `activities?select=name,type,start,distance_km,duration_s,kcal,avg_hr,source` +
        `&and=(start.gte.${sd} 00:00:00,start.lte.${ed} 23:59:59)` +
        `&order=start.desc&limit=${lim}`;
    }
    if (ty && !(sd && ed)) path += `&type=eq.${ty}`;
    const rows = (await pg(auth, path)) ?? [];
    return ty ? summarizeActivities(rows.filter((r) => r.type === ty)) : summarizeActivities(rows);
  },

  async query_daily(auth, a) {
    const metric = String(a.metric || "");
    const allowed = ["sleep_hours", "hrv", "resting_hr", "steps", "active_kcal", "total_kcal"];
    if (!allowed.includes(metric)) return { error: `métrica inválida; usa uma de: ${allowed.join(", ")}` };
    const { start, end } = clampWindow(a, 30);
    const rows = (await pg(
      auth,
      `daily?select=date,source,${metric}&date=gte.${start}&date=lte.${end}&order=date.asc&limit=1000`,
    )) ?? [];
    return summarizeMetric(metric, rows);
  },

  async query_body(auth, a) {
    const { start, end } = clampWindow(a, 30);
    const rows = (await pg(
      auth,
      `body_metrics?select=date,weight,body_fat,muscle,water,bone_mass,visceral_fat,protein,bmi` +
        `&date=gte.${start}&date=lte.${end}&order=date.asc&limit=400`,
    )) ?? [];
    return { count: rows.length, measures: rows };
  },

  async query_meals(auth, a) {
    let day = safeDate(a.date);
    if (day && day > today()) day = today();
    if (day) {
      const meals = (await pg(auth, `meals?select=text,time,totals&date=eq.${day}&order=time.asc`)) ?? [];
      const daily = (await pg(auth, `daily?select=date,active_kcal&date=eq.${day}`)) ?? [];
      const inK = (meals as Record<string, unknown>[]).reduce(
        (s, m) => s + (Number((m.totals as Record<string, unknown>)?.kcal) || 0), 0,
      );
      return { date: day, meals, ingested_kcal: Math.round(inK), active_kcal: daily[0]?.active_kcal ?? null };
    }
    const days = Math.min(Number(a.days) || 7, 30);
    const start = addDays(-days + 1); // últimos N dias incluindo hoje
    const end = today();
    const meals = (await pg(
      auth, `meals?select=date,time,text,totals&date=gte.${start}&date=lte.${end}&order=date.asc&limit=400`,
    )) ?? [];
    const daily = (await pg(
      auth, `daily?select=date,active_kcal&date=gte.${start}&date=lte.${end}&order=date.asc&limit=400`,
    )) ?? [];
    const activeMap = new Map(daily.map((d) => [String(d.date).slice(0, 10), Number(d.active_kcal) || 0]));
    const byDay: Record<string, { ingested: number; meals: number }> = {};
    for (const m of meals as Record<string, unknown>[]) {
      const d = String(m.date).slice(0, 10);
      byDay[d] ??= { ingested: 0, meals: 0 };
      byDay[d].ingested += Number((m.totals as Record<string, unknown>)?.kcal) || 0;
      byDay[d].meals += 1;
    }
    return Object.entries(byDay).map(([d, v]) => ({
      date: d,
      ingested_kcal: Math.round(v.ingested),
      meals: v.meals,
      active_kcal: activeMap.get(d) ?? null,
      balance_kcal: Math.round(v.ingested - (activeMap.get(d) ?? 0)),
    }));
  },

  async query_hydration(auth, a) {
    const days = Math.min(Number(a.days) || 7, 30);
    const rows = (await pg(
      auth, `hydration?select=date,ml&date=gte.${addDays(-days + 1)}&order=date.asc&limit=100`,
    )) ?? [];
    return { goal_ml: 3000, days: rows };
  },

  async query_activity_detail(auth, a) {
    let day = safeDate(a.date) ?? today();
    if (day > today()) day = today();
    const acts = (await pg(
      auth,
      `activities?select=source,source_key,name,type,start,distance_km,duration_s,kcal,avg_hr` +
        `&and=(start.gte.${day} 00:00:00,start.lte.${day} 23:59:59)&order=start.asc`,
    )) ?? [];
    const out = [];
    for (const act of acts) {
      const det = (await pg(
        auth,
        `activity_details?select=data&source=eq.${pgq(act.source)}&source_key=eq.${pgq(act.source_key)}`,
      )) ?? [];
      const data = (det[0]?.data ?? {}) as Record<string, unknown>;
      const splits = (data.splits ?? []) as Record<string, unknown>[];
      const hr = (data.hr ?? []) as number[][];
      const hrVals = hr.map((p) => p[1]).filter((v) => v > 0);

      /* ritmo minuto a minuto: a partir da série de distância (Suunto)
         ou integrando a série de velocidade (Garmin) — permite
         identificar intervalos por TEMPO ou DISTÂNCIA */
      const ds = (data.dist_series ?? []) as number[][];
      const speed = (data.speed ?? []) as number[][];
      let cum: number[][] = ds;
      if (!cum.length && speed.length) {
        let d = 0;
        let pt = 0;
        cum = speed.map(([t, v]) => {
          d += (Number(v) || 0) * (Number(t) - pt);
          pt = Number(t);
          return [Number(t), d];
        });
      }
      const distAt = (t: number): number => {
        if (!cum.length) return 0;
        if (t <= cum[0][0]) return cum[0][1];
        for (let i = 1; i < cum.length; i++) {
          if (cum[i][0] >= t) {
            const [t0, d0] = cum[i - 1];
            const [t1, d1] = cum[i];
            const f = t1 > t0 ? (t - t0) / (t1 - t0) : 1;
            return d0 + (d1 - d0) * f;
          }
        }
        return cum[cum.length - 1][1];
      };
      const hrAvgBetween = (t0: number, t1: number): number | null => {
        const w = hr.filter((p) => p[0] >= t0 && p[0] <= t1 && p[1] > 0).map((p) => p[1]);
        return w.length ? Math.round(w.reduce((s, v) => s + v, 0) / w.length) : null;
      };
      const minute_pace: Array<Record<string, number>> = [];
      const totalS = Number(act.duration_s) || 0;
      if (cum.length && totalS > 0) {
        for (let m = 0; m * 60 < totalS && m < 120; m++) {
          const t0 = m * 60;
          const t1 = Math.min((m + 1) * 60, totalS);
          const dm = distAt(t1) - distAt(t0);
          minute_pace.push({
            min: m + 1,
            dist_m: Math.round(dm),
            pace_sec_per_km: dm > 3 ? Math.round((1000 / dm) * (t1 - t0)) : null,
            avg_hr: hrAvgBetween(t0, t1),
          });
        }
      }

      /* estrutura do treino: aquecimento / repetições / desaquecimento.
         Bins de 10s + 2-means (corrida/caminhada) + segmentos — reconhece
         padrões tipo 3' correr / 1' caminhar × N que o bin de 1 min
         fragmentava; bins parados (>18:00/km) são descartados */
      let structure_text: string | null = null;
      if (cum.length && totalS > 0) {
        const fmtP = (s: number) =>
          `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
        const avgOf = (arr: number[]) =>
          arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : 0;
        const BIN = 10;
        const bins: Array<{ t0: number; t1: number; pace: number; fast?: boolean }> = [];
        for (let t = 0; t + BIN <= totalS; t += BIN) {
          const dm = distAt(t + BIN) - distAt(t);
          const pace = dm > 1.5 ? (1000 / dm) * BIN : null;
          if (pace && pace < 18 * 60) bins.push({ t0: t, t1: t + BIN, pace });
        }
        const paces = bins.map((b) => b.pace).sort((x, y) => x - y);
        if (paces.length >= 4) {
          const median = paces[Math.floor(paces.length / 2)];
          const spread = (paces[paces.length - 1] - paces[0]) / median;
          if (spread < 0.3) {
            structure_text = `Treino contínuo — ritmo médio ≈ ${fmtP(median)}/km`;
          } else {
            let lo = paces[0];
            let hi = paces[paces.length - 1];
            for (let it = 0; it < 12; it++) {
              const mid = (lo + hi) / 2;
              const a1 = paces.filter((p) => p < mid);
              const b1 = paces.filter((p) => p >= mid);
              if (!a1.length || !b1.length) break;
              const nlo = avgOf(a1);
              const nhi = avgOf(b1);
              if (Math.abs(nlo - lo) < 0.5 && Math.abs(nhi - hi) < 0.5) break;
              lo = nlo;
              hi = nhi;
            }
            bins.forEach((b) => (b.fast = b.pace < (lo + hi) / 2));
            const segs: Array<{ fast: boolean; t0: number; t1: number; paces: number[] }> = [];
            for (const b of bins) {
              const last = segs[segs.length - 1];
              if (last && last.fast === !!b.fast) {
                last.t1 = b.t1;
                last.paces.push(b.pace);
              } else {
                segs.push({ fast: !!b.fast, t0: b.t0, t1: b.t1, paces: [b.pace] });
              }
            }
            const merged: typeof segs = [];
            for (const s of segs) {
              const prev = merged[merged.length - 1];
              if (prev && s.t1 - s.t0 <= BIN) {
                prev.t1 = s.t1;
                prev.paces.push(...s.paces);
              } else {
                merged.push(s);
              }
            }
            // segmentos do mesmo tipo separados só por bins descartados (GPS)
            // pertencem ao mesmo bloco — ex.: desaquecimento partido em dois
            const joined: typeof segs = [];
            for (const s of merged) {
              const prev = joined[joined.length - 1];
              if (prev && prev.fast === s.fast && s.t0 - prev.t1 <= 2 * BIN) {
                prev.t1 = s.t1;
                prev.paces.push(...s.paces);
              } else {
                joined.push(s);
              }
            }
            if (joined.length < 3) {
              structure_text = `Treino contínuo — ritmo médio ≈ ${fmtP(median)}/km`;
            } else {
              let i0 = 0;
              let i1 = joined.length - 1;
              const wu = !joined[0].fast && joined[0].t1 - joined[0].t0 >= 90 ? joined[i0++] : null;
              const cd = !joined[i1].fast && joined[i1].t1 - joined[i1].t0 >= 90 && i1 > i0 ? joined[i1--] : null;
              const mid = joined.slice(i0, i1 + 1);
              const fastSegs = mid.filter((s) => s.fast);
              const slowSegs = mid.filter((s) => !s.fast);
              if (fastSegs.length < 2) {
                structure_text = `Treino contínuo — ritmo médio ≈ ${fmtP(median)}/km`;
              } else {
                const durOf = (s: { t0: number; t1: number }) => s.t1 - s.t0;
                const medOf = (arr: number[]) => {
                  const v = [...arr].sort((x, y) => x - y);
                  return v[Math.floor(v.length / 2)];
                };
                // arredondamento a 30s: 190s de corrida é '3'', não '3,2''
                const runLen = Math.round(medOf(fastSegs.map(durOf)) / 30) * 30;
                const recLen = slowSegs.length ? Math.round(medOf(slowSegs.map(durOf)) / 30) * 30 : null;
                /* se as repetições começam com corrida, a 1.ª caminhada da
                   1.ª repetição está fundida no aquecimento (mesmo ritmo) —
                   separar: aquecimento = bloco - recuperação típica */
                const wuAdj =
                  wu && mid.length && mid[0].fast && slowSegs.length &&
                  durOf(wu) - medOf(slowSegs.map(durOf)) >= 90
                    ? { ...wu, t1: wu.t1 - medOf(slowSegs.map(durOf)) }
                    : wu;
                const runPace = avgOf(fastSegs.flatMap((s) => s.paces));
                const recPace = slowSegs.length ? avgOf(slowSegs.flatMap((s) => s.paces)) : null;
                const fmtDur = (s: number) => (s % 60 === 0 ? `${s / 60}'` : `${(s / 60).toFixed(1).replace(".", ",")}'`);
                const recWord = recPace >= 540 ? "caminhada" : "recuperação"; // >9:00/km
                const parts: string[] = [];
                if (wuAdj) {
                  parts.push(`Aquecimento ≈ ${Math.round(durOf(wuAdj) / 60)} min a ${fmtP(avgOf(wuAdj.paces))}/km`);
                }
                parts.push(
                  `${fastSegs.length} repetições: ${fmtDur(runLen)} a ${fmtP(runPace)}/km` +
                    (recLen ? ` · ${fmtDur(recLen)} ${recWord} a ${fmtP(recPace as number)}/km` : ""),
                );
                if (cd) {
                  parts.push(`Desaquecimento ≈ ${Math.round(durOf(cd) / 60)} min a ${fmtP(avgOf(cd.paces))}/km`);
                }
                structure_text = parts.join(" · ");
              }
            }
          }
        }
      }

      out.push({
        name: act.name,
        type: act.type,
        start: act.start,
        km: act.distance_km,
        duration_s: act.duration_s,
        kcal: act.kcal,
        avg_hr_activity: act.avg_hr ?? null,
        splits_km: splits.map((s, i) => ({
          km: i + 1,
          distance_m: s.distance,
          duration_s: s.duration,
          avg_hr: s.avg_hr ?? null,
          max_hr: s.max_hr ?? null,
          elev_gain_m: s.elev_gain ?? null,
          cadence_spm: s.cadence ?? null,
        })),
        minute_pace,
        structure_text,
        hr_points: hr.length,
        hr_avg_series: hrVals.length
          ? Math.round(hrVals.reduce((s: number, v: number) => s + v, 0) / hrVals.length)
          : null,
      });
    }
    return { date: day, activities: out };
  },

  async get_personal_records(auth) {
    const rows = (await pg(auth, `personal_records?select=label,value_s,activity_key,date&order=value_s.asc`)) ?? [];
    return { records: rows };
  },

  async get_planned_workouts(auth, a) {
    const days = Math.min(Number(a.days) || 14, 60);
    const rows = (await pg(
      auth,
      `planned_workouts?select=date,name,data,push_status&source=eq.treinus&date=gte.${today()}` +
        `&date=lte.${addDays(days)}&order=date.asc`,
    )) ?? [];
    return {
      workouts: (rows as Record<string, unknown>[]).map((r) => ({
        date: String(r.date).slice(0, 10),
        name: r.name,
        time: (r.data as Record<string, unknown>)?.time_max ?? null,
        briefing: (r.data as Record<string, unknown>)?.briefing ?? null,
        on_watch: r.push_status === "watch",
      })),
    };
  },
};

/* ---------- Mistral com function calling + streaming ---------- */

async function mistralChat(key: string, messages: unknown[], stream: boolean): Promise<Response> {
  return fetch(MISTRAL_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0.3,
      max_tokens: 800,
      stream,
      messages,
      ...(stream ? {} : { tools: TOOLS, tool_choice: "auto" }),
    }),
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  const auth = req.headers.get("Authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  const user = await verifyUser(token);
  if (!user) {
    return new Response(JSON.stringify({ error: "não autenticado" }), {
      status: 401,
      headers: { "Content-Type": "application/json", ...corsHeaders(req) },
    });
  }
  if (rateLimited(user.id)) {
    return new Response(JSON.stringify({ error: "limite de pedidos excedido" }), {
      status: 429,
      headers: { "Content-Type": "application/json", ...corsHeaders(req) },
    });
  }
  const key = Deno.env.get("MISTRAL_API_KEY");
  if (!key) {
    return new Response(JSON.stringify({ error: "MISTRAL_API_KEY não configurado" }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders(req) },
    });
  }

  const raw = await req.text();
  if (raw.length > 100_000) {
    return new Response(JSON.stringify({ error: "body demasiado grande" }), {
      status: 413,
      headers: { "Content-Type": "application/json", ...corsHeaders(req) },
    });
  }
  let question = "";
  let history: { role: string; content: string }[] = [];
  try {
    const body = JSON.parse(raw);
    question = String(body?.question ?? "").slice(0, 500);
    /* só roles user/assistant e conteúdo string (senão injeta mensagens system/tool) */
    history = (Array.isArray(body?.history) ? body.history : [])
      .filter(
        (m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string",
      )
      .slice(-8)
      .map((m) => ({ role: m.role as string, content: (m.content as string).slice(0, 2000) }));
  } catch {
    /* body vazio */
  }
  if (!question.trim()) {
    return new Response(JSON.stringify({ error: "pergunta em falta" }), {
      status: 400,
      headers: { "Content-Type": "application/json", ...corsHeaders(req) },
    });
  }

  const messages: unknown[] = [
    { role: "system", content: systemPrompt() },
    ...history,
    { role: "user", content: question },
  ];

  /* 1ª chamada: decidir ferramentas (até 2 rondas) */
  const usedTools: string[] = [];
  let lastDaily: { metric: string; values: { date: string; v: number }[] } | null = null;
  for (let round = 0; round < 2; round++) {
    const r = await mistralChat(key, messages, false);
    if (!r.ok) break;
    const doc = await r.json();
    const msg = doc?.choices?.[0]?.message;
    const calls = msg?.tool_calls ?? [];
    if (!calls.length) break;
    messages.push(msg);
    for (const c of calls) {
      const name = String(c?.function?.name ?? "");
      usedTools.push(name);
      const runner = TOOL_RUNNERS[name];
      let result: unknown;
      let args: Record<string, unknown> = {};
      if (!runner) {
        result = { error: `ferramenta desconhecida: ${name}` };
      } else {
        try {
          args = JSON.parse(c?.function?.arguments || "{}");
        } catch {}
        result = await runner(auth, args);
      }
      if (name === "query_daily" && result && typeof result === "object") {
        const vals = (result as Record<string, unknown>).values;
        if (Array.isArray(vals)) {
          lastDaily = { metric: String(args.metric || ""), values: vals as { date: string; v: number }[] };
        }
      }
      messages.push({
        role: "tool",
        tool_call_id: String(c?.id ?? ""),
        name,
        content: JSON.stringify(result),
      });
    }
  }

  /* 2ª chamada: resposta final em streaming (SSE) */
  const stream = new ReadableStream({
    async start(controller) {
      const enc = new TextEncoder();
      const send = (obj: unknown) =>
        controller.enqueue(enc.encode(`data: ${JSON.stringify(obj)}\n\n`));
      if (usedTools.length) send({ type: "tools", names: usedTools });
      /* gráfico pedido + série diária disponível: envia a série como evento chart */
      if (CHART_RE.test(question) && lastDaily && lastDaily.values.length > 1) {
        send({
          type: "chart",
          metric: lastDaily.metric,
          label: METRIC_LABEL[lastDaily.metric] ?? lastDaily.metric,
          values: lastDaily.values,
        });
      }
      try {
        const r = await mistralChat(key, messages, true);
        if (!r.ok || !r.body) {
          // sem detalhes do upstream: não vazar o corpo do erro para o cliente
          send({ type: "error", error: `mistral ${r.status}` });
          controller.close();
          return;
        }
        const reader = r.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (payload === "") continue;
            try {
              const doc = JSON.parse(payload);
              const tk = doc?.choices?.[0]?.delta?.content ?? "";
              if (tk) send({ type: "token", v: tk });
            } catch {}
          }
        }
        send({ type: "done" });
      } catch (e) {
        send({ type: "error", error: String(e) });
      }
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      ...corsHeaders(req),
    },
  });
});
