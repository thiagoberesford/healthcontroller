/* Camada de dados: Supabase (se configurado/logado) > backend local > localStorage.
   Treinos/diários: activities/daily (multi-fonte). Refeições: meals. Corpo: body_metrics. */
import { createClient } from "@supabase/supabase-js";
import { computeTotals } from "./foodParser";

export const API_BASE = import.meta.env.VITE_API_BASE || null;
const API_TOKEN = import.meta.env.VITE_API_TOKEN || "";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || null;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || null;

let sbClient = null;
export const supabase = () => {
  if (!sbClient && SUPABASE_URL && SUPABASE_ANON_KEY) {
    sbClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        // login é só password (PKCE): não há tokens no URL fragment
        detectSessionInUrl: false,
        autoRefreshToken: true,
      },
    });
  }
  return sbClient;
};

export const SUPABASE_ENABLED = !!(SUPABASE_URL && SUPABASE_ANON_KEY);

/* cliente Supabase com sessão ativa (ou null) — usado pelas Leituras 2027 para
   decidir se fala com as Edge Functions (produção/Pages) ou com o backend local */
export async function sbReady() {
  const sb = supabase();
  if (!sb) return null;
  try {
    const { data } = await sb.auth.getSession();
    return data.session ? sb : null;
  } catch {
    return null;
  }
}

/* só aceitamos backend local em http://localhost/127.0.0.1 ou https (nunca outro host) */
function apiBaseOk() {
  if (!API_BASE) return !!import.meta.env.DEV; // em dev o proxy /api é same-origin
  try {
    const u = new URL(API_BASE);
    if (u.protocol === "https:") return true;
    return u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1");
  } catch {
    return false;
  }
}

/* buckets de fotos são privados: getPublicUrl já não serve — signed URL de 7 dias */
async function signedUrl(bucket, path, expiresSec = 7 * 24 * 3600) {
  const sb = supabase();
  if (!sb || !path) return null;
  try {
    const { data, error } = await sb.storage.from(bucket).createSignedUrl(path, expiresSec);
    return error ? null : data.signedUrl;
  } catch {
    return null;
  }
}

/* photo_url guardado pode ser URL pública antiga (bucket público) ou path novo */
async function shoePhotoUrl(photo_url) {
  if (!photo_url) return null;
  if (/^https?:\/\//.test(photo_url)) {
    const m = photo_url.match(/\/storage\/v1\/object\/public\/shoes\/(.+)$/);
    return m ? signedUrl("shoes", decodeURIComponent(m[1])) : null;
  }
  return signedUrl("shoes", photo_url);
}

/* fetch ao backend local sempre com o token partilhado (BACKEND_API_TOKEN no backend) */
export async function backendFetch(path, opts = {}) {
  if (!apiBaseOk()) return null;
  try {
    return await fetch(`${API_BASE || ""}${path}`, {
      ...opts,
      headers: {
        ...(opts.headers || {}),
        ...(API_TOKEN ? { Authorization: `Bearer ${API_TOKEN}` } : {}),
      },
    });
  } catch {
    return null;
  }
}

async function safeText(ctx) {
  try {
    const t = await ctx.text();
    return t ? t.slice(0, 200) : null;
  } catch {
    return null;
  }
}

export async function sbSignIn(email, password, captchaToken) {
  const sb = supabase();
  const { error } = await sb.auth.signInWithPassword({
    email,
    password,
    // hCaptcha (Attack Protection do projeto): token resolvido no widget de login
    ...(captchaToken ? { options: { captchaToken } } : {}),
  });
  return error ? error.message : null;
}

export async function sbSignOut() {
  const sb = supabase();
  if (sb) await sb.auth.signOut();
}

/* callback de auth do email (reset de password etc.): o link do Supabase chega
   ao site de duas formas — fluxo PKCE com ?code= na query, ou fluxo implícito
   com #access_token=...&type=recovery no hash. Como usamos detectSessionInUrl:false,
   tratamos aqui manualmente e limpamos o URL (tokens não ficam no histórico). */
export async function sbHandleAuthCallback() {
  if (typeof window === "undefined") return null;
  const sb = supabase();
  if (!sb) return null;
  const q = new URLSearchParams(window.location.search);
  const code = q.get("code");
  if (code) {
    const { error } = await sb.auth.exchangeCodeForSession(code);
    window.history.replaceState(null, "", window.location.pathname);
    // o evento PASSWORD_RECOVERY chega via onSbAuthChange
    return error ? null : "code";
  }
  const h = new URLSearchParams(window.location.hash.slice(1));
  if (h.get("type") === "recovery" && h.get("access_token")) {
    const { error } = await sb.auth.setSession({
      access_token: h.get("access_token"),
      refresh_token: h.get("refresh_token") || "",
    });
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    return error ? null : "recovery";
  }
  return null;
}

export async function sbUpdatePassword(password) {
  const sb = supabase();
  const { error } = await sb.auth.updateUser({ password });
  return error ? error.message : null;
}

export async function sbUser() {
  const sb = supabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session ? data.session.user : null;
}

export function onSbAuthChange(cb) {
  const sb = supabase();
  if (!sb) return () => {};
  const { data } = sb.auth.onAuthStateChange((event, session) =>
    cb(session ? session.user : null, event),
  );
  return () => data.subscription.unsubscribe();
}

const STORE_KEY = "health-controller-v1";
const makeId = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

function loadLocal() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  return { meals: [], body: [], activities: [], nutritionGoals: null, checkins: [], mealPlans: [], customExercises: [] };
}

function saveLocal(db) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(db));
  } catch (e) {}
}

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const isoOf = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const nowTime = () => new Date().toTimeString().slice(0, 5);

export const api = {
  mode: "local",

  async probe() {
    if (!apiBaseOk()) {
      this.mode = "local";
      return false;
    }
    const base = API_BASE || "";
    try {
      const r = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(2500) });
      this.mode = r.ok ? "backend" : "local";
    } catch (e) {
      this.mode = "local";
    }
    return this.mode === "backend";
  },

  // ---------------- nutrição ----------------

  async parseMeal(text, history = []) {
    const { parseMealLocal, macrosOf, computeTotals, matchFoodLabel } = await import("./foodParser");
    const foods = await this.listFoods();

    // NL = sempre o LLM; determinista é só fallback
    const det = parseMealLocal(text, foods);
    const wrap = (items, unknown, question) => {
      const lite = items.map((p) => ({
        label: p.label,
        grams: p.grams,
        ...macrosOf(p),
        ...(p.unit ? { unit: p.unit } : {}),
        ...(p.quantity ? { quantity: p.quantity } : {}),
        ...(p.origin ? { origin: p.origin } : {}),
        ...(p.needs_review ? { needs_review: true } : {}),
        ...(p.kcal_100 != null ? { kcal_100: p.kcal_100 } : {}),
        ...(p.protein_100 != null ? { protein_100: p.protein_100 } : {}),
        ...(p.carbs_100 != null ? { carbs_100: p.carbs_100 } : {}),
        ...(p.fat_100 != null ? { fat_100: p.fat_100 } : {}),
        ...(p.estimated ? { estimated: true } : {}),
      }));
      const t = lite.length
        ? computeTotals(lite)
        : { kcal: 0, protein: 0, carbs: 0, fat: 0 };
      return { items: lite, unknown, totals: { label: "Total", grams: 0, ...t }, ...(question ? { question } : {}) };
    };

    // 1) LLM (edge function Mistral) — item a item ancorado à base
    const sb = supabase();
    if (sb) {
      try {
        const { data, error } = await sb.functions.invoke("parse-meal", { body: { text, history } });
        if (error) {
          // deixar o erro chegar ao utilizador (não engolir)
          return {
            ...wrap(det.items, det.unknown),
            llmError: (error.context ? await safeText(error.context) : null) || error.message || "chamada falhou",
          };
        }
        if (data?.items?.length) {
          // o parser na Edge Function já resolveu unidades, base local e OFF
          const items = data.items.map((it) => ({
            label: it.label,
            grams: it.grams,
            unit: it.unit || "g",
            quantity: it.quantity || it.grams,
            kcal: it.kcal,
            protein: it.protein,
            carbs: it.carbs,
            fat: it.fat,
            kcal_100: it.kcal_100,
            protein_100: it.protein_100,
            carbs_100: it.carbs_100,
            fat_100: it.fat_100,
            origin: it.origin || "estimate",
            needs_review: !!it.needs_review,
            estimated: (it.origin || "estimate") === "estimate",
          }));
          return wrap(items, data.unknown || [], data.question || null);
        }
      } catch (e) {}
    }

    // 2) fallback: backend local (dev) ou o que o determinista apanhou
    if (this.mode === "backend" && !det.items.length) {
      try {
        const r = await backendFetch("/api/parse-meal", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        });
        if (r?.ok) return await r.json();
      } catch (e) {}
    }
    return wrap(det.items, det.unknown);
  },

  _foodsCache: null,

  async listFoods() {
    if (this._foodsCache) return this._foodsCache;
    const sb = supabase();
    if (sb) {
      try {
        // o PostgREST corta em 1000 linhas — paginar até trazer tudo
        const PAGE = 1000;
        let from = 0;
        const all = [];
        for (let guard = 0; guard < 10; guard++) {
          const { data, error } = await sb
            .from("foods")
            .select("name,brand,category,kcal,protein,carbs,fat,portion")
            .order("id")
            .range(from, from + PAGE - 1);
          if (error || !data || !data.length) break;
          all.push(...data);
          if (data.length < PAGE) break;
          from += PAGE;
        }
        if (all.length) {
          this._foodsCache = all;
          return all;
        }
      } catch (e) {}
    }
    return [];
  },

  /* Alimento personalizado — fica na tabela foods (source='custom')
     e passa a aparecer no autocomplete. */
  async addFood(f) {
    const sb = supabase();
    if (!sb) return null;
    const id = `custom|${f.name}`.toLowerCase().slice(0, 110);
    const row = {
      id,
      name: f.name,
      brand: f.brand || "Meu registo",
      category: f.category || "personalizado",
      kcal: f.kcal,
      protein: f.protein || 0,
      carbs: f.carbs || 0,
      fat: f.fat || 0,
      portion: f.portion || 100,
      source: "custom",
    };
    try {
      const { data, error } = await sb.from("foods").upsert(row).select().single();
      if (error) return null;
      this._foodsCache = null;
      return data;
    } catch (e) {
      return null;
    }
  },

  async listMeals() {
    const sb = supabase();
    if (sb) {
      try {
        const { data, error } = await sb
          .from("meals")
          .select("id,date,time,text,items,totals")
          .order("date", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(500);
        if (!error) return data || [];
      } catch (e) {}
    }
    if (this.mode === "backend") {
      try {
        const r = await backendFetch("/api/meals");
        if (r?.ok) return await r.json();
      } catch (e) {}
    }
    return loadLocal().meals;
  },

  async addMeal(text, items, time, dateIso, totalsOverride) {
    const totals = totalsOverride ?? (items ? computeTotals(items) : null);
    /* refeições registadas depois da meia-noite (até às 05:00)
       pertencem ao dia anterior — o dia do utilizador termina ao deitar */
    const now = new Date();
    let date = dateIso;
    if (!date) {
      if (now.getHours() < 5) {
        const y = new Date(now);
        y.setDate(y.getDate() - 1);
        date = isoOf(y);
      } else {
        date = todayIso();
      }
    }
    const sb = supabase();
    if (sb) {
      try {
        const { data, error } = await sb
          .from("meals")
          .insert({
            date,
            time: time || nowTime(),
            text,
            items: items || [],
            totals,
          })
          .select()
          .single();
        if (!error) return data;
      } catch (e) {}
    }
    if (this.mode === "backend") {
      try {
        const r = await backendFetch("/api/meals", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        });
        if (r?.ok) return await r.json();
      } catch (e) {}
    }
    const db = loadLocal();
    const entry = {
      id: makeId(),
      date: todayIso(),
      time: time || nowTime(),
      text,
      items,
      totals,
    };
    db.meals.unshift(entry);
    saveLocal(db);
    return entry;
  },

  async deleteMeal(id) {
    const sb = supabase();
    if (sb) {
      try {
        const { error } = await sb.from("meals").delete().eq("id", id);
        if (!error) return;
      } catch (e) {}
    }
    if (this.mode === "backend") {
      try {
        const r = await backendFetch(`/api/meals/${encodeURIComponent(id)}`, { method: "DELETE" });
        if (r?.ok) return;
      } catch (e) {}
    }
    const db = loadLocal();
    db.meals = db.meals.filter((m) => m.id !== id);
    saveLocal(db);
  },

  // ---------------- corpo ----------------

  async listBody() {
    const sb = supabase();
    if (sb) {
      try {
        const { data, error } = await sb
          .from("body_metrics")
          .select("*")
          .order("date", { ascending: true });
        if (!error) return data || [];
      } catch (e) {}
    }
    if (this.mode === "backend") {
      try {
        const r = await backendFetch("/api/body");
        if (r?.ok) {
          const rows = await r.json();
          return rows.map((b) => ({
            date: b.date,
            weight: b.weight_kg,
            muscle: b.muscle_kg,
            body_fat: b.fat_pct,
            source: b.source || "manual",
          }));
        }
      } catch (e) {}
    }
    return loadLocal().body.map((b) => ({
      date: b.date,
      weight: b.weight_kg,
      muscle: b.muscle_kg,
      body_fat: b.fat_pct,
      source: b.source || "manual",
    }));
  },

  async addBody(m, date) {
    const row = {
      date: date || todayIso(),
      weight: m.weight_kg,
      muscle: m.muscle_kg ?? null,
      body_fat: m.fat_pct ?? null,
      source: m.source || "manual",
    };
    const sb = supabase();
    if (sb) {
      try {
        const { data, error } = await sb
          .from("body_metrics")
          .upsert(row)
          .select()
          .single();
        if (!error) return data;
      } catch (e) {}
    }
    if (this.mode === "backend") {
      try {
        const r = await backendFetch("/api/body", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ date: row.date, ...m }),
        });
        if (r?.ok) return await r.json();
      } catch (e) {}
    }
    const db = loadLocal();
    const entry = {
      date: row.date,
      weight_kg: row.weight,
      muscle_kg: row.muscle,
      fat_pct: row.body_fat,
      source: row.source,
    };
    db.body.push(entry);
    db.body.sort((a, b) => a.date.localeCompare(b.date));
    saveLocal(db);
    return entry;
  },

  // ---------------- treinos/diários (Garmin + Suunto) ----------------

  async listGarminActivities(start, end) {
    const sb = supabase();
    if (sb) {
      try {
        let q = sb.from("activities").select("*").order("start", { ascending: false });
        if (start) q = q.gte("start", `${start} 00:00:00`);
        if (end) q = q.lte("start", `${end} 23:59:59`);
        const { data, error } = await q;
        if (!error) return data || [];
      } catch (e) {}
    }
    if (this.mode === "backend") {
      try {
        const q = start && end ? `?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}` : "";
        const r = await backendFetch(`/api/garmin/activities${q}`);
        if (r?.ok) return (await r.json()).activities;
      } catch (e) {}
    }
    return loadLocal().activities || [];
  },

  async listGarminDaily(start, end) {
    const sb = supabase();
    if (sb) {
      try {
        let q = sb.from("daily").select("*").order("date", { ascending: true });
        if (start) q = q.gte("date", start);
        if (end) q = q.lte("date", end);
        const { data, error } = await q;
        if (error) throw error;
        /* Um dia pode ter duas fontes (garmin + suunto); merge por campo:
           suunto ganha quando tem valor, garmin preenche o que falta
           (ex.: suunto tem os passos, garmin o sono daquela manhã). */
        const byDate = new Map();
        for (const d of data || []) {
          const prev = byDate.get(d.date);
          if (!prev) {
            byDate.set(d.date, { ...d });
            continue;
          }
          const [a, b] = prev.source === "suunto" ? [prev, d] : [d, prev];
          const merged = { ...a };
          for (const k of Object.keys(b)) {
            if (b[k] != null && merged[k] == null) merged[k] = b[k];
          }
          byDate.set(d.date, merged);
        }
        return [...byDate.values()];
      } catch (e) {
        return [];
      }
    }
    if (this.mode === "backend") {
      try {
        const q = start && end ? `?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}` : "";
        const r = await backendFetch(`/api/garmin/daily${q}`);
        if (r?.ok) return (await r.json()).daily;
      } catch (e) {}
    }
    return [];
  },

  /* Treino manual registado no site (source='manual'; RLS permite insert/delete
     apenas a linhas 'manual'). date=YYYY-MM-DD, time=HH:MM. */
  async addManualActivity(a) {
    const row = {
      source: "manual",
      source_key: makeId(),
      name: (a.name || "").trim() || "Treino manual",
      type: a.type || "other",
      start: `${a.date}T${a.time || "12:00"}:00`,
      distance_km: Math.max(0, +a.distanceKm || 0),
      duration_s: Math.max(0, Math.round((+a.durationMin || 0) * 60)),
      kcal: a.kcal != null && a.kcal !== "" ? Math.round(+a.kcal) : null,
      avg_hr: a.avgHr != null && a.avgHr !== "" ? Math.round(+a.avgHr) : null,
      notes: a.notes?.trim() || null,
    };
    const sb = supabase();
    if (sb) {
      try {
        const { data, error } = await sb.from("activities").insert(row).select().single();
        if (!error) return data;
      } catch (e) {}
    }
    const db = loadLocal();
    const local = { ...row, id: row.source_key };
    db.activities = [...(db.activities || []), local];
    saveLocal(db);
    return local;
  },

  async deleteManualActivity(sourceKey) {
    const sb = supabase();
    if (sb) {
      try {
        const { error } = await sb
          .from("activities")
          .delete()
          .eq("source", "manual")
          .eq("source_key", sourceKey);
        if (!error) return true;
      } catch (e) {}
    }
    const db = loadLocal();
    db.activities = (db.activities || []).filter((a) => a.source_key !== sourceKey);
    saveLocal(db);
    return true;
  },

  /* Treinos planeados (Treinus -> SuuntoPlus Guides). */
  /* Ténis: registo de pares; "atual" é o par em uso. */
  async listShoes() {
    const sb = supabase();
    if (!sb) return [];
    try {
      const { data, error } = await sb
        .from("shoes")
        .select("*")
        .order("created_at", { ascending: true });
      if (error) return [];
      return Promise.all(
        (data || []).map(async (row) => ({
          ...row,
          photo_url: (await shoePhotoUrl(row.photo_url)) || null,
        })),
      );
    } catch (e) {
      return [];
    }
  },

  async addShoe({ name, target_km = 700, start_km = 0, start_date = null }) {
    const sb = supabase();
    if (!sb || !name?.trim()) return null;
    const id = `shoe|${name.trim()}`
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")
      .slice(0, 60);
    try {
      const { data, error } = await sb
        .from("shoes")
        .upsert({
          id,
          name: name.trim(),
          target_km,
          start_km,
          start_date,
        })
        .select()
        .single();
      if (error) return null;
      return data;
    } catch (e) {
      return null;
    }
  },

  /* define o par em uso (retira o "atual" aos restantes) */
  async setCurrentShoe(id) {
    const sb = supabase();
    if (!sb) return false;
    try {
      const shoes = await this.listShoes();
      for (const s of shoes) {
        if (s.is_current && s.id !== id) {
          await sb.from("shoes").update({ is_current: false }).eq("id", s.id);
        }
      }
      const { error } = await sb.from("shoes").update({ is_current: true, retired: false }).eq("id", id);
      return !error;
    } catch (e) {
      return false;
    }
  },

  async updateShoe(id, patch) {
    const sb = supabase();
    if (!sb) return null;
    try {
      const { data, error } = await sb.from("shoes").update(patch).eq("id", id).select().single();
      if (error) return null;
      return data;
    } catch (e) {
      return null;
    }
  },

  /* Atribuição de ténis por treino (uma linha por treino). */
  async listShoeAssignments() {
    const sb = supabase();
    if (!sb) return [];
    try {
      const { data, error } = await sb
        .from("shoe_assignments")
        .select("source,source_key,shoe_id")
        .order("assigned_at", { ascending: true });
      if (error) return [];
      return data || [];
    } catch (e) {
      return [];
    }
  },

  async setShoeAssignment(source, sourceKey, shoeId) {
    const sb = supabase();
    if (!sb || !shoeId) return false;
    try {
      const { error } = await sb
        .from("shoe_assignments")
        .upsert({ source, source_key: sourceKey, shoe_id: shoeId }, {
          onConflict: "source,source_key",
        });
      return !error;
    } catch (e) {
      return false;
    }
  },

  async removeShoeAssignment(source, sourceKey) {
    const sb = supabase();
    if (!sb) return false;
    try {
      const { error } = await sb
        .from("shoe_assignments")
        .delete()
        .eq("source", source)
        .eq("source_key", sourceKey);
      return !error;
    } catch (e) {
      return false;
    }
  },

  /* foto do par: ficheiro próprio do utilizador -> bucket 'shoes' */
  async uploadShoePhoto(shoeId, file) {
    const sb = supabase();
    if (!sb || !file) return null;
    try {
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase().slice(0, 4);
      const path = `${shoeId}/${crypto.randomUUID()}.${ext}`;
      const { error } = await sb.storage.from("shoes").upload(path, file, {
        cacheControl: "3600",
        upsert: false,
      });
      if (error) return null;
      const saved = await this.updateShoe(shoeId, { photo_url: path });
      return saved ? { ...saved, photo_url: await signedUrl("shoes", path) } : null;
    } catch (e) {
      return null;
    }
  },

  /* Camada analítica (calculada no sync; o frontend só lê). */
  async listTrainingLoad(start, end) {
    const sb = supabase();
    if (!sb) return [];
    try {
      let q = sb.from("training_load").select("*").order("date", { ascending: true });
      if (start) q = q.gte("date", start);
      if (end) q = q.lte("date", end);
      const { data, error } = await q;
      if (error) return [];
      return data || [];
    } catch (e) {
      return [];
    }
  },

  /* rotas recorrentes (>=3 repetições) */
  async listRoutes() {
    const sb = supabase();
    if (!sb) return [];
    try {
      const { data, error } = await sb
        .from("routes")
        .select("id,label,dist_bucket_km,count,best_s,last_date,polyline")
        .order("count", { ascending: false });
      if (error) return [];
      return data || [];
    } catch (e) {
      return [];
    }
  },

  /* atividades de uma rota (efforts ao longo do tempo) */
  async listRouteActivities(routeId) {
    const sb = supabase();
    if (!sb || !routeId) return [];
    try {
      const { data, error } = await sb
        .from("activity_routes")
        .select("activities!inner(start,duration_s,distance_km,source,source_key)")
        .eq("route_id", routeId)
        .order("activities(start)", { ascending: true });
      if (error) return [];
      return (data || []).map((r) => r.activities).filter(Boolean);
    } catch (e) {
      return [];
    }
  },

  /* best efforts (recordes por duração) — curva tempo→distância */
  async listBestEfforts() {
    const sb = supabase();
    if (!sb) return [];
    try {
      const { data, error } = await sb
        .from("best_efforts")
        .select("seconds,dist_m,date,source,source_key")
        .order("seconds", { ascending: true });
      if (error) return [];
      return data || [];
    } catch (e) {
      return [];
    }
  },

  /* RPE/feeling pós-treino (tabela separada; nunca toca o arquivo garmin). */
  async getActivityNote(source, sourceKey) {
    const sb = supabase();
    if (!sb || !sourceKey) return null;
    try {
      const { data, error } = await sb
        .from("activity_notes")
        .select("rpe,feeling")
        .eq("source", source)
        .eq("source_key", sourceKey)
        .maybeSingle();
      if (error) return null;
      return data;
    } catch (e) {
      return null;
    }
  },

  async setActivityNote(source, sourceKey, { rpe, feeling }) {
    const sb = supabase();
    if (!sb || !sourceKey) return false;
    try {
      const { error } = await sb
        .from("activity_notes")
        .upsert({ source, source_key: sourceKey, rpe, feeling }, {
          onConflict: "source,source_key",
        });
      return !error;
    } catch (e) {
      return false;
    }
  },

  /* B2: rotinas de força */
  async listStrengthSets(source, sourceKey) {
    const sb = supabase();
    if (!sb || !sourceKey) return [];
    try {
      const { data, error } = await sb
        .from("strength_sets")
        .select("*")
        .eq("source", source)
        .eq("source_key", sourceKey)
        .order("id", { ascending: true });
      if (error) return [];
      return data || [];
    } catch (e) {
      return [];
    }
  },

  async saveStrengthSet(row) {
    const sb = supabase();
    if (!sb) return null;
    try {
      const { id, ...rest } = row;
      if (id) {
        const { data, error } = await sb.from("strength_sets").update(rest).eq("id", id).select().single();
        if (error) return null;
        return data;
      }
      const { data, error } = await sb.from("strength_sets").insert(rest).select().single();
      if (error) return null;
      return data;
    } catch (e) {
      return null;
    }
  },

  async deleteStrengthSet(id) {
    const sb = supabase();
    if (!sb) return false;
    try {
      const { error } = await sb.from("strength_sets").delete().eq("id", id);
      return !error;
    } catch (e) {
      return false;
    }
  },

  /* todas as séries de força (agregação para a vista Força) */
  async listStrengthSetsAll() {
    const sb = supabase();
    if (!sb) return [];
    try {
      const { data, error } = await sb
        .from("strength_sets")
        .select("*")
        .order("updated_at", { ascending: true });
      if (error) return [];
      return data || [];
    } catch (e) {
      return [];
    }
  },

  /* B3: meta mensal de km */
  async getMonthlyGoal() {
    const sb = supabase();
    if (!sb) return null;
    try {
      const { data, error } = await sb.from("monthly_goal").select("km").eq("id", "goal").maybeSingle();
      if (error) return null;
      return data?.km ?? null;
    } catch (e) {
      return null;
    }
  },

  async setMonthlyGoal(km) {
    const sb = supabase();
    if (!sb) return false;
    try {
      const { error } = await sb
        .from("monthly_goal")
        .upsert({ id: "goal", km }, { onConflict: "id" });
      return !error;
    } catch (e) {
      return false;
    }
  },

  /* Metas de nutrição (uma linha, id fixo 'target'); fallback: cálculo local. */
  async getNutritionGoals() {
    const sb = supabase();
    if (sb) {
      try {
        const { data, error } = await sb
          .from("nutrition_goals")
          .select("kcal,protein_g,carbs_g,fat_g")
          .eq("id", "target")
          .maybeSingle();
        if (!error && data) return data;
      } catch (e) {}
    }
    return loadLocal().nutritionGoals || null;
  },

  async setNutritionGoals(g) {
    const row = {
      kcal: Math.round(+g.kcal || 0),
      protein_g: +g.protein_g || 0,
      carbs_g: +g.carbs_g || 0,
      fat_g: +g.fat_g || 0,
    };
    if (!row.kcal) return false;
    const sb = supabase();
    if (sb) {
      try {
        const { error } = await sb
          .from("nutrition_goals")
          .upsert({ id: "target", ...row }, { onConflict: "id" });
        if (!error) return true;
      } catch (e) {}
    }
    const db = loadLocal();
    db.nutritionGoals = row;
    saveLocal(db);
    return true;
  },

  /* Check-in diário (disposição 1-5 + nota); uma linha por dia. */
  async listCheckins(start, end) {
    const sb = supabase();
    if (sb) {
      try {
        let q = sb.from("checkins").select("date,mood,note").order("date", { ascending: false });
        if (start) q = q.gte("date", start);
        if (end) q = q.lte("date", end);
        const { data, error } = await q;
        if (!error) return data || [];
      } catch (e) {}
    }
    const all = loadLocal().checkins || [];
    return all
      .filter((c) => (!start || c.date >= start) && (!end || c.date <= end))
      .sort((a, b) => (a.date < b.date ? 1 : -1));
  },

  async setCheckin(date, mood, note) {
    if (!date || !(mood >= 1 && mood <= 5)) return false;
    const sb = supabase();
    if (sb) {
      try {
        const { error } = await sb
          .from("checkins")
          .upsert({ date, mood, note: note?.trim() || null }, { onConflict: "date" });
        if (!error) return true;
      } catch (e) {}
    }
    const db = loadLocal();
    const list = (db.checkins || []).filter((c) => c.date !== date);
    list.push({ date, mood, note: note?.trim() || null });
    db.checkins = list;
    saveLocal(db);
    return true;
  },

  /* Provas-alvo (várias, ordenadas por data): countdown usa a próxima. */
  async listRaceTargets() {
    const sb = supabase();
    if (!sb) return [];
    try {
      const { data, error } = await sb
        .from("race_targets")
        .select("id,name,race_date,distance_km,created_at")
        .order("race_date", { ascending: true });
      if (error) return [];
      return data || [];
    } catch (e) {
      return [];
    }
  },

  async addRaceTarget({ name, raceDate, distanceKm }) {
    const sb = supabase();
    if (!sb || !name?.trim() || !raceDate) return null;
    try {
      const { data, error } = await sb
        .from("race_targets")
        .insert({ name: name.trim(), race_date: raceDate, distance_km: distanceKm })
        .select("id,name,race_date,distance_km")
        .single();
      if (error) return null;
      return data;
    } catch (e) {
      return null;
    }
  },

  async deleteRaceTarget(id) {
    const sb = supabase();
    if (!sb || !id) return false;
    try {
      const { error } = await sb.from("race_targets").delete().eq("id", id);
      return !error;
    } catch (e) {
      return false;
    }
  },

  /* C2: polylines em chunks (mapa de percursos) */
  async listPolylines(keys) {
    const sb = supabase();
    if (!sb || !keys?.length) return [];
    try {
      const out = [];
      for (let i = 0; i < keys.length; i += 40) {
        const chunk = keys.slice(i, i + 40);
        const { data, error } = await sb
          .from("activity_details")
          .select("source,source_key,data->polyline")
          .or(
            chunk
              .map((k) => {
                const q = (v) => `"${String(v).replaceAll('"', '""')}"`;
                return `and(source.eq.${q(k[0])},source_key.eq.${q(k[1])})`;
              })
              .join(","),
          );
        if (!error && data) out.push(...data.map((r) => ({ key: r.source_key, polyline: r.polyline || [] })));
      }
      return out;
    } catch (e) {
      return [];
    }
  },

  async listPlannedWorkouts() {
    const sb = supabase();
    if (!sb) return [];
    try {
      const [{ data, error }, ovRes, doneRes] = await Promise.all([
        sb.from("planned_workouts")
          .select("id,date,name,source,data,push_status")
          .eq("source", "treinus")
          .order("date", { ascending: true }),
        sb.from("planned_overrides").select("id,new_date,suggested"),
        sb.from("planned_done").select("id,done,auto"),
      ]);
      if (error) return [];
      // colunas das migrações novas podem ainda não existir: repetir a query
      // sem elas, senão perdiam-se todas as marcações/remarcações em silêncio
      let dn = doneRes.data;
      if (doneRes.error) {
        ({ data: dn } = await sb.from("planned_done").select("id,done"));
      }
      let ov = ovRes?.data;
      if (ovRes?.error) {
        ({ data: ov } = await sb.from("planned_overrides").select("id,new_date"));
      }
      const overrides = {};
      for (const o of ov || []) {
        // uma sugestão do sync não é uma remarcação
        if (!o.suggested) overrides[o.id] = o.new_date;
      }
      const doneOv = {};
      const doneAuto = {};
      for (const d of dn || []) {
        doneOv[d.id] = d.done;
        doneAuto[d.id] = d.auto;
      }
      return (data || []).map((p) => ({
        ...p,
        date: overrides[p.id] || p.date,
        rescheduled_from: overrides[p.id] ? p.date : null,
        done_override: p.id in doneOv ? doneOv[p.id] : null,
        done_auto: doneAuto[p.id] ?? null,
      }));
    } catch (e) {
      return [];
    }
  },

  /* Sugestões de troca do sync (readiness baixa + treino duro hoje). */
  async listPlannedSuggestions() {
    const sb = supabase();
    if (!sb) return [];
    try {
      const { data, error } = await sb
        .from("planned_overrides")
        .select("id,new_date,suggested,reason")
        .eq("suggested", true);
      if (error) return [];
      return data || [];
    } catch (e) {
      return [];
    }
  },

  /* marcar manualmente um treino planeado como feito/não feito
     (a auto-detecção por atividade no dia é no frontend) */
  async setPlannedDone(id, done) {
    const sb = supabase();
    if (!sb) return false;
    try {
      if (done === null) {
        await sb.from("planned_done").delete().eq("id", id);
      } else {
        // auto:false -> passa a ser uma decisão manual (o sync não a altera)
        const { error } = await sb.from("planned_done").upsert({ id, done, auto: false });
        if (error) return false;
      }
      return true;
    } catch (e) {
      return false;
    }
  },

  /* Remarcar um treino planeado para outro dia (override; o sync Treinus
     não o apaga). Se já estava no relógio, re-fila o push para a nova
     data e o worker apaga a guia antiga (payload.move_from). */
  async rescheduleWorkout(id, newDate, oldDate, wasPushed) {
    const sb = supabase();
    if (!sb) return false;
    try {
      // suggested:false — remarcar deixa de parecer (e de ser apagado como)
      // sugestão do sync
      const { error } = await sb
        .from("planned_overrides")
        .upsert({ id, new_date: newDate, suggested: false, reason: null });
      if (error) return false;
      if (wasPushed) {
        await sb.from("guide_push_queue").insert({
          source: "treinus",
          date: newDate,
          payload: { id, date: newDate, move_from: oldDate },
        });
      }
      return true;
    } catch (e) {
      return false;
    }
  },

  async cancelReschedule(id) {
    const sb = supabase();
    if (!sb) return false;
    try {
      await sb.from("planned_overrides").delete().eq("id", id);
      return true;
    } catch (e) {
      return false;
    }
  },

  /* Hidratação diária (Visão geral, meta 3L). */
  async getHydration(date) {
    const sb = supabase();
    if (!sb) return null;
    try {
      const { data, error } = await sb
        .from("hydration")
        .select("ml")
        .eq("date", date)
        .maybeSingle();
      if (error) return null;
      return data ? data.ml : 0;
    } catch (e) {
      return null;
    }
  },

  async listHydration(start) {
    const sb = supabase();
    if (!sb) return [];
    try {
      let q = sb.from("hydration").select("date,ml").order("date", { ascending: true });
      if (start) q = q.gte("date", start);
      const { data, error } = await q;
      if (error) return [];
      return data || [];
    } catch (e) {
      return [];
    }
  },

  /* define o total de água do dia (usado no import CSV) */
  async setWater(date, ml) {
    const sb = supabase();
    if (!sb || !date) return null;
    try {
      const { error } = await sb
        .from("hydration")
        .upsert({ date, ml: Math.max(0, Math.round(ml || 0)) }, { onConflict: "date" });
      if (error) return null;
      return Math.max(0, Math.round(ml || 0));
    } catch (e) {
      return null;
    }
  },

  async addWater(date, ml) {
    const sb = supabase();
    if (!sb) return null;
    try {
      const { data: cur } = await sb
        .from("hydration")
        .select("ml")
        .eq("date", date)
        .maybeSingle();
      const total = Math.max(0, (cur?.ml || 0) + ml);
      const { error } = await sb
        .from("hydration")
        .upsert({ date, ml: total }, { onConflict: "date" });
      if (error) return null;
      return total;
    } catch (e) {
      return null;
    }
  },

  /* Push de guia para o relógio: cria pedido na fila; o worker no Mac
     processa (LaunchAgent a cada 5 min) e marca push_status='watch'.
     payload.id faz o worker buscar por id (suporta remarcações). */
  async pushGuideToWatch(date, id) {
    const sb = supabase();
    if (!sb) return false;
    try {
      const payload = id ? { id, date } : null;
      const { error } = await sb.from("guide_push_queue").insert({ date, payload });
      return !error;
    } catch (e) {
      return false;
    }
  },

  /* Ginásio ABC: mesmo fluxo, source='gym' + payload {workout, date?}. */
  async pushGymGuide(workout, date) {
    const sb = supabase();
    if (!sb) return false;
    try {
      const payload = date ? { workout, date } : { workout };
      const today = new Date().toISOString().slice(0, 10);
      const { error } = await sb.from("guide_push_queue").insert({ source: "gym", date: today, payload });
      return !error;
    } catch (e) {
      return false;
    }
  },

  /* Ginásio ABC: agenda a rotação A/B/C nos dias escolhidos (guias datadas). */
  async pushGymSchedule(weekdays, weeks = 4) {
    const sb = supabase();
    if (!sb) return false;
    try {
      const today = new Date().toISOString().slice(0, 10);
      const { error } = await sb.from("guide_push_queue").insert({
        source: "gym",
        date: today,
        payload: { schedule: true, weekdays, weeks },
      });
      return !error;
    } catch (e) {
      return false;
    }
  },

  /* Estado do push dos treinos de ginásio: {A: 'done'|'pending'|'error', ..., SCHEDULE: ...} */
  async listGymQueue() {
    const sb = supabase();
    if (!sb) return {};
    try {
      const { data, error } = await sb
        .from("guide_push_queue")
        .select("payload,status")
        .eq("source", "gym")
        .order("id", { ascending: false });
      if (error) return {};
      const out = {};
      for (const r of data || []) {
        const w = r.payload?.schedule ? "SCHEDULE" : r.payload?.workout;
        if (w && !(w in out)) out[w] = r.status; // mais recente primeiro
      }
      return out;
    } catch (e) {
      return {};
    }
  },

  /* Coach chat: streaming SSE; onEvent recebe {type:"tools"|"token"|"done"|"error"} */
  /* tags por atividade (etiquetas + pesquisa) */
  async listActivityTags() {
    const sb = supabase();
    if (!sb) return [];
    try {
      const { data, error } = await sb
        .from("activity_tags")
        .select("source,source_key,tag");
      if (error) return [];
      return data || [];
    } catch (e) {
      return [];
    }
  },

  async addActivityTag(source, sourceKey, tag) {
    const sb = supabase();
    if (!sb || !tag) return false;
    try {
      const { error } = await sb
        .from("activity_tags")
        .upsert({ source, source_key: sourceKey, tag }, { onConflict: "source,source_key,tag" });
      return !error;
    } catch (e) {
      return false;
    }
  },

  async deleteActivityTag(source, sourceKey, tag) {
    const sb = supabase();
    if (!sb || !tag) return false;
    try {
      const { error } = await sb
        .from("activity_tags")
        .delete()
        .eq("source", source)
        .eq("source_key", sourceKey)
        .eq("tag", tag);
      return !error;
    } catch (e) {
      return false;
    }
  },

  /* insight diário (LLM): lê a linha de hoje; se não existir, gera via edge function */
  async getInsight(date) {
    const sb = supabase();
    if (!sb || !date) return null;
    try {
      const { data, error } = await sb
        .from("insights")
        .select("date,text,created_at")
        .eq("date", date)
        .maybeSingle();
      if (error) return null;
      return data;
    } catch (e) {
      return null;
    }
  },

  async generateInsight() {
    const sb = supabase();
    if (!sb) return null;
    try {
      const { data } = await sb.auth.getSession();
      const token = data?.session?.access_token;
      if (!token) return null;
      const r = await fetch(`${SUPABASE_URL}/functions/v1/daily-insight`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: "{}",
      });
      if (!r.ok) return null;
      return await r.json();
    } catch (e) {
      return null;
    }
  },

  async coachChat(question, history, onEvent) {
    const sb = supabase();
    if (!sb) return onEvent({ type: "error", error: "Supabase indisponível" });
    try {
      const { data } = await sb.auth.getSession();
      const token = data?.session?.access_token;
      if (!token) return onEvent({ type: "error", error: "sessão expirada" });
      const r = await fetch(`${SUPABASE_URL}/functions/v1/coach-chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ question, history: history.slice(-8) }),
      });
      if (!r.ok || !r.body) {
        const detail = await r.text().catch(() => "");
        return onEvent({ type: "error", error: `coach-chat ${r.status}: ${detail.slice(0, 120)}` });
      }
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop() ?? "";
        for (const part of parts) {
          const line = part.split("\n").find((l) => l.startsWith("data:"));
          if (!line) continue;
          try {
            onEvent(JSON.parse(line.slice(5).trim()));
          } catch {}
        }
      }
    } catch (e) {
      onEvent({ type: "error", error: String(e).slice(0, 120) });
    }
  },

  async probeSupabase() {
    const sb = supabase();
    if (!sb) return false;
    try {
      const { error } = await sb.from("daily").select("date").limit(1);
      return !error;
    } catch (e) {
      return false;
    }
  },

  async getActivityDetail(source, sourceKey) {
    const sb = supabase();
    if (!sb || !sourceKey) return null;
    try {
      const { data, error } = await sb
        .from("activity_details")
        .select("data")
        .eq("source", source)
        .eq("source_key", sourceKey)
        .maybeSingle();
      if (error) return null;
      return data ? data.data : null;
    } catch (e) {
      return null;
    }
  },

  /* análise calculada em backend (zonas por FC máx do user, GAP, HR drift) */
  async getActivityAnalysis(source, sourceKey) {
    const sb = supabase();
    if (!sb || !sourceKey) return null;
    try {
      const { data, error } = await sb
        .from("activity_analysis")
        .select("zones,gap,hr_drift_bpm,best_efforts")
        .eq("source", source)
        .eq("source_key", sourceKey)
        .maybeSingle();
      if (error) return null;
      return data || null;
    } catch (e) {
      return null;
    }
  },

  async getActivity(source, sourceKey) {
    const sb = supabase();
    if (!sb || !sourceKey) return null;
    try {
      const { data, error } = await sb
        .from("activities")
        .select("*")
        .eq("source", source)
        .eq("source_key", sourceKey)
        .maybeSingle();
      if (error) return null;
      return data || null;
    } catch (e) {
      return null;
    }
  },

  async listPersonalRecords() {
    const sb = supabase();
    if (!sb) return [];
    try {
      const { data, error } = await sb
        .from("personal_records")
        .select("*")
        .order("value_s", { ascending: true });
      if (!error) return data || [];
    } catch (e) {}
    return [];
  },

  // ---------------- migração única localStorage -> Supabase ----------------

  async migrateLocalToSupabase() {
    const sb = supabase();
    if (!sb) return;
    try {
      if (localStorage.getItem("hc-sb-migrated")) return;
      const db = loadLocal();
      const { count: mealsCount } = await sb
        .from("meals")
        .select("id", { count: "exact", head: true });
      if (!mealsCount && db.meals.length) {
        for (const m of db.meals) {
          await sb.from("meals").insert({
            date: m.date,
            time: m.time,
            text: m.text,
            items: m.items || [],
            totals: m.totals || null,
          });
        }
      }
      const { count: bodyCount } = await sb
        .from("body_metrics")
        .select("date", { count: "exact", head: true });
      if (!bodyCount && db.body.length) {
        for (const b of db.body) {
          await sb.from("body_metrics").upsert({
            date: b.date,
            weight: b.weight_kg,
            muscle: b.muscle_kg ?? null,
            body_fat: b.fat_pct ?? null,
            source: b.source || "manual",
          });
        }
      }
      localStorage.setItem("hc-sb-migrated", "1");
    } catch (e) {}
  },

  /* ---- fotos de progresso (bucket 'progress-photos', path <uid>/<ficheiro>) ---- */
  async _uid() {
    const sb = supabase();
    if (!sb) return null;
    try {
      const { data } = await sb.auth.getUser();
      return data?.user?.id || null;
    } catch (e) {
      return null;
    }
  },

  async uploadProgressPhoto(file) {
    const sb = supabase();
    if (!sb || !file) return null;
    try {
      const uid = await this._uid();
      if (!uid) return null;
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase().slice(0, 4);
      const path = `${uid}/${crypto.randomUUID()}.${ext}`;
      const { error } = await sb.storage.from("progress-photos").upload(path, file, {
        cacheControl: "3600",
        upsert: false,
      });
      if (error) return null;
      return { path, url: await signedUrl("progress-photos", path) };
    } catch (e) {
      return null;
    }
  },

  async listProgressPhotos() {
    const sb = supabase();
    if (!sb) return [];
    try {
      const uid = await this._uid();
      if (!uid) return [];
      const { data, error } = await sb.storage
        .from("progress-photos")
        .list(uid, { limit: 300, sortBy: { column: "created_at", order: "desc" } });
      if (error) return [];
      const listed = (data || [])
        .filter((f) => f.name !== ".emptyFolderPlaceholder")
        .map((f) => ({ path: `${uid}/${f.name}`, name: f.name, created_at: f.created_at }));
      return Promise.all(
        listed.map(async (f) => ({ ...f, url: await signedUrl("progress-photos", f.path) })),
      );
    } catch (e) {
      return [];
    }
  },

  async deleteProgressPhoto(path) {
    const sb = supabase();
    if (!sb || !path) return false;
    const uid = await this._uid();
    if (!uid || !path.startsWith(`${uid}/`)) return false; // nunca apagar fora da própria pasta
    try {
      const { error } = await sb.storage.from("progress-photos").remove([path]);
      return !error;
    } catch (e) {
      return false;
    }
  },

  /* ---- meal plans (modelos de refeição) ---- */
  async listMealPlans() {
    const sb = supabase();
    if (sb) {
      try {
        const { data, error } = await sb
          .from("meal_plans")
          .select("id,name,items,totals,created_at")
          .order("created_at", { ascending: false });
        if (!error) return data || [];
      } catch (e) {}
    }
    return loadLocal().mealPlans || [];
  },

  async addMealPlan(name, items, totals) {
    const row = { name: name.trim(), items: items || [], totals: totals || {} };
    if (!row.name) return null;
    const sb = supabase();
    if (sb) {
      try {
        const { data, error } = await sb
          .from("meal_plans")
          .insert(row)
          .select("id,name,items,totals,created_at")
          .single();
        if (!error) return data;
      } catch (e) {}
    }
    const db = loadLocal();
    const local = { id: makeId(), ...row, created_at: new Date().toISOString() };
    db.mealPlans = [local, ...(db.mealPlans || [])];
    saveLocal(db);
    return local;
  },

  async deleteMealPlan(id) {
    const sb = supabase();
    if (sb) {
      try {
        const { error } = await sb.from("meal_plans").delete().eq("id", id);
        if (!error) return true;
      } catch (e) {}
    }
    const db = loadLocal();
    db.mealPlans = (db.mealPlans || []).filter((p) => p.id !== id);
    saveLocal(db);
    return true;
  },

  /* ---- exercícios guardados da biblioteca wger ---- */
  async listCustomExercises() {
    const sb = supabase();
    if (sb) {
      try {
        const { data, error } = await sb
          .from("exercises_custom")
          .select("id,wger_id,name,category,muscles,equipment,description,image_url,created_at")
          .order("created_at", { ascending: false });
        if (!error) return data || [];
      } catch (e) {}
    }
    return loadLocal().customExercises || [];
  },

  async addCustomExercise(ex) {
    const row = {
      wger_id: ex.wger_id ?? null,
      name: (ex.name || "").trim(),
      category: ex.category || null,
      muscles: ex.muscles || null,
      equipment: ex.equipment || null,
      description: ex.description || null,
      image_url: ex.image_url || null,
    };
    if (!row.name) return null;
    const sb = supabase();
    if (sb) {
      try {
        const { data, error } = await sb
          .from("exercises_custom")
          .insert(row)
          .select()
          .single();
        if (!error) return data;
      } catch (e) {}
    }
    const db = loadLocal();
    const local = { id: makeId(), ...row, created_at: new Date().toISOString() };
    const list = (db.customExercises || []).filter((x) => x.wger_id !== row.wger_id);
    db.customExercises = [local, ...list];
    saveLocal(db);
    return local;
  },

  async deleteCustomExercise(id) {
    const sb = supabase();
    if (sb) {
      try {
        const { error } = await sb.from("exercises_custom").delete().eq("id", id);
        if (!error) return true;
      } catch (e) {}
    }
    const db = loadLocal();
    db.customExercises = (db.customExercises || []).filter((x) => x.id !== id);
    saveLocal(db);
    return true;
  },
};
