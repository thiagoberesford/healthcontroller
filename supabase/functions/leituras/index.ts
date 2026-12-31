// Edge Function: estado das Leituras 2027 — POST { action: "get" | "put", state? }.
// Chamada pelo cliente via supabase.functions.invoke (JWT do utilizador; verify_jwt = true
// em config.toml). RLS owner-only na tabela public.leituras_state (is_allowed()).
// Em produção (GitHub Pages) é este o "backend" da secção Leituras 2027 — não precisa
// de VITE_API_BASE nem de VPS: o CSP do index.html já permite https://*.supabase.co.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

// Origens permitidas no CORS (env ALLOWED_ORIGINS, vírgulas). Se o repositório/Pages
// mudar de nome, a origin muda e esta lista tem de ser atualizada (secret/env do projeto).
const ALLOWED_ORIGINS = (
  Deno.env.get("ALLOWED_ORIGINS") ??
  "http://localhost:5173,https://thiagoberesford.github.io"
)
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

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

/* valida o JWT no Auth do Supabase (equivalente a supabase.auth.getUser(token)) */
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

const EMPTY_STATE = { version: 1, updatedAt: "", books: [], articles: [], goals: [], timeline: [] };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  try {
    const user = await verifyUser(req);
    if (!user) return json({ detail: "não autorizado" }, req, 401);
    const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });
    const body = await req.json().catch(() => ({} as { action?: string; state?: unknown }));

    if (body.action === "get") {
      const { data, error } = await sb
        .from("leituras_state")
        .select("state")
        .eq("uid", user.id)
        .maybeSingle();
      if (error) return json({ detail: error.message }, req, 500);
      return json(data?.state ?? EMPTY_STATE, req);
    }

    if (body.action === "put") {
      const state = body.state;
      if (!state || typeof state !== "object" || Array.isArray(state)) {
        return json({ detail: "state em falta ou inválido" }, req, 422);
      }
      const { error } = await sb
        .from("leituras_state")
        .upsert({ uid: user.id, state, updated_at: new Date().toISOString() }, { onConflict: "uid" });
      if (error) return json({ detail: error.message }, req, 500);
      return json(state, req);
    }

    return json({ detail: "action desconhecida (usa get|put)" }, req, 422);
  } catch (e) {
    return json({ detail: String((e as Error)?.message ?? e) }, req, 500);
  }
});
