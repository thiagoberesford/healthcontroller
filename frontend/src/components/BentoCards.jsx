import React, { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card } from "./ui.jsx";
import { C, axisProps, tooltipStyle } from "../theme.js";
import { api } from "../lib/api.js";
import { TYPE_COLOR, TYPE_LABEL, addDays, dateKey, dayMonth, fmtDate, fmtRecord } from "../lib/garmin.js";
import { MAP_ATTRIBUTION, mapTiles } from "../lib/mapTiles.js";
import { ZONE_LABEL, computeBodyLoad, loadSentence } from "../lib/bodyLoad.js";

/* ---- helpers partilhados pelo bento ---- */

const num = (v) => (v == null ? "—" : v.toLocaleString("pt-PT"));

/* treino planeado feito? override manual > Treinus > atividade no dia */
export function plannedIsDone(p, datesWithActivity) {
  if (p.done_override !== null && p.done_override !== undefined) return p.done_override;
  if (p.data?.done === true || p.data?.done === "true") return true;
  return datesWithActivity?.has(p.date) || false;
}

/* barra fina de progresso (sem borda: um "well" dentro do cartão) */
function ProgressBar({ pct, color = C.teal }) {
  return (
    <div className="h-2 overflow-hidden rounded-full" style={{ background: C.card2 }}>
      <div
        className="h-full rounded-full"
        style={{ width: `${Math.min(100, Math.max(0, pct))}%`, background: color, transition: "width .4s ease" }}
      />
    </div>
  );
}

function CardTitle({ children, aside }) {
  return (
    <div className="mb-3 flex items-start justify-between gap-2">
      <h3 className="text-sm font-semibold" style={{ color: C.text }}>{children}</h3>
      {aside}
    </div>
  );
}

/* ---- plano: "X de Y sessões planeadas feitas" ---- */

export function PlanProgressCard({ refreshKey, onOpenTraining }) {
  const [planned, setPlanned] = useState(null);
  const [doneDates, setDoneDates] = useState(() => new Set());
  const [suggestions, setSuggestions] = useState([]);

  useEffect(() => {
    let alive = true;
    const today = dateKey(new Date());
    Promise.all([
      api.listPlannedWorkouts(),
      api.listGarminActivities(addDays(today, -60), today),
      api.listPlannedSuggestions(),
    ]).then(([pw, acts, sug]) => {
      if (!alive) return;
      setPlanned(pw || []);
      setDoneDates(new Set((acts || []).map((a) => String(a.start).slice(0, 10))));
      setSuggestions(sug || []);
    });
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  const today = dateKey(new Date());
  const stats = useMemo(() => {
    // janela do plano: 30 dias para trás (o histórico antigo do Treinus fica
    // na tabela e falsearia "sessões em atraso" e o rácio)
    const since = addDays(today, -30);
    const all = (planned || []).filter((p) => p.date >= since);
    const done = all.filter((p) => plannedIsDone(p, doneDates));
    const late = all.filter((p) => p.date < today && !plannedIsDone(p, doneDates));
    const nextFrom = addDays(today, 1);
    const nextTo = addDays(today, 14);
    const upcoming = all.filter((p) => p.date >= nextFrom && p.date <= nextTo);
    return { total: all.length, done: done.length, late: late.length, upcoming: upcoming.length };
  }, [planned, doneDates, today]);

  if (planned === null) {
    return (
      <Card className="p-5">
        <div className="h-16 animate-pulse rounded-lg" style={{ background: C.card2 }} />
      </Card>
    );
  }
  if (!stats.total) {
    return (
      <Card className="p-5">
        <CardTitle>Plano de treinos</CardTitle>
        <p className="text-xs" style={{ color: C.muted }}>
          Sem treinos planeados no plano atual (Treinus).
        </p>
      </Card>
    );
  }

  const pct = (stats.done / stats.total) * 100;
  // sugestão do sync: mesmo id de um treino planeado => mostra o nome
  const suggestion = suggestions.find((s) => (planned || []).some((p) => p.id === s.id)) || null;
  const suggestionName = suggestion
    ? (planned || []).find((p) => p.id === suggestion.id)?.name
    : null;

  return (
    <Card className="p-5">
      <CardTitle
        aside={
          onOpenTraining ? (
            <button
              onClick={onOpenTraining}
              className="rounded-lg px-2.5 py-1 text-xs font-semibold"
              style={{ background: C.card2, color: C.muted }}
            >
              ver plano
            </button>
          ) : null
        }
      >
        Plano de treinos
      </CardTitle>

      <p className="text-sm" style={{ color: C.muted }}>
        <span
          className="text-3xl font-bold"
          style={{ color: C.text, fontVariantNumeric: "tabular-nums" }}
        >
          {num(stats.done)}
        </span>{" "}
        de {num(stats.total)} sessões planeadas feitas
      </p>

      <div className="mt-3">
        <ProgressBar pct={pct} color={stats.late ? C.orange : C.teal} />
      </div>

      <p className="mt-2 text-xs" style={{ color: C.muted }}>
        {stats.late
          ? `${stats.late} ${stats.late === 1 ? "sessão em atraso" : "sessões em atraso"}`
          : "nenhuma sessão em atraso"}
        {stats.upcoming ? ` · ${stats.upcoming} nos próximos 14 dias` : ""}
      </p>

      {suggestion && (
        <p
          className="mt-3 rounded-lg px-2.5 py-2 text-xs"
          style={{ background: C.orangeSoft, color: C.text }}
        >
          <span className="font-semibold" style={{ color: C.orange }}>sugestão: </span>
          {suggestionName ? `${suggestionName} → ` : ""}
          {suggestion.reason || "prontidão baixa hoje — trocar o treino forte por um fácil"}
        </p>
      )}
    </Card>
  );
}

/* ---- prova-alvo: countdown + timeline + predições ---- */

const RACE_DISTANCES = [
  { key: "pred_5k", label: "5 km", km: 5 },
  { key: "pred_10k", label: "10 km", km: 10 },
  { key: "pred_half", label: "Meia", km: 21.1 },
  { key: "pred_mara", label: "Maratona", km: 42.2 },
];

export function RaceCountdownCard({ refreshKey }) {
  const [target, setTarget] = useState(undefined);
  const [planned, setPlanned] = useState([]);
  const [load, setLoad] = useState(null);
  const [form, setForm] = useState({ name: "", date: "", km: "" });
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    const today = dateKey(new Date());
    Promise.all([
      api.getRaceTarget(),
      api.listPlannedWorkouts(),
      api.listTrainingLoad(today, today),
    ]).then(([t, pw, tl]) => {
      if (!alive) return;
      setTarget(t || null);
      setPlanned(pw || []);
      setLoad((tl && tl[0]) || null);
    });
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  const today = dateKey(new Date());
  const days = target
    ? Math.round((new Date(`${target.race_date}T12:00:00`) - new Date(`${today}T12:00:00`)) / 86400000)
    : null;

  const kmValue = parseFloat(String(form.km).replace(",", "."));
  const kmValid = Number.isFinite(kmValue) && kmValue > 0;
  const canSave = !!form.name.trim() && !!form.date && kmValid;

  const save = async () => {
    if (!canSave) return;
    setBusy(true);
    const row = await api.setRaceTarget({
      name: form.name,
      raceDate: form.date,
      distanceKm: kmValue,
    });
    setBusy(false);
    if (row) {
      setTarget(row);
      setEditing(false);
      setForm({ name: "", date: "", km: "" });
    }
  };

  const clear = async () => {
    if (!(await api.clearRaceTarget())) return;
    setTarget(null);
    setEditing(false);
  };

  if (target === undefined) {
    return (
      <Card className="p-5">
        <div className="h-16 animate-pulse rounded-lg" style={{ background: C.card2 }} />
      </Card>
    );
  }

  const inputStyle = { background: C.card2, border: `1px solid ${C.border}`, color: C.text };

  if (!target || editing) {
    return (
      <Card className="p-5">
        <CardTitle>Prova-alvo</CardTitle>
        {!target && (
          <p className="mb-3 text-xs" style={{ color: C.muted }}>
            Define a prova para ver a contagem decrescente, o plano até lá e as previsões.
          </p>
        )}
        <div className="grid gap-2 sm:grid-cols-2">
          <input
            className="rounded-lg px-2.5 py-1.5 text-base sm:text-xs"
            placeholder="Nome (ex.: Berlim)"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            style={inputStyle}
          />
          <input
            type="date"
            className="rounded-lg px-2.5 py-1.5 text-base sm:text-xs"
            value={form.date}
            onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
            style={{ ...inputStyle, accentColor: C.teal }}
          />
          <input
            className="rounded-lg px-2.5 py-1.5 text-base sm:text-xs"
            placeholder="Distância (km)"
            inputMode="decimal"
            value={form.km}
            onChange={(e) => setForm((f) => ({ ...f, km: e.target.value }))}
            style={inputStyle}
          />
          <div className="flex gap-2">
            <button
              onClick={save}
              disabled={busy || !canSave}
              className="rounded-lg px-3 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-55"
              style={{ background: C.teal, color: C.accentInk }}
            >
              guardar
            </button>
            {target && (
              <>
                <button
                  onClick={() => setEditing(false)}
                  className="rounded-lg px-3 py-1.5 text-xs font-semibold"
                  style={{ background: C.card2, color: C.muted }}
                >
                  cancelar
                </button>
                <button
                  onClick={clear}
                  className="rounded-lg px-3 py-1.5 text-xs font-semibold"
                  style={{ color: C.red }}
                >
                  remover
                </button>
              </>
            )}
          </div>
        </div>
      </Card>
    );
  }

  const untilRace = planned.filter((p) => p.date > today && p.date <= target.race_date);
  const nearest = RACE_DISTANCES.reduce((best, r) =>
    Math.abs(r.km - target.distance_km) < Math.abs(best.km - target.distance_km) ? r : best,
  RACE_DISTANCES[0]);
  const predicted = load?.[nearest.key];

  return (
    <Card className="p-5">
      <CardTitle
        aside={
          <button
            onClick={() => {
              setEditing(true);
              setForm({ name: target.name, date: target.race_date, km: String(target.distance_km) });
            }}
            className="rounded-lg px-2.5 py-1 text-xs font-semibold"
            style={{ background: C.card2, color: C.muted }}
          >
            alterar
          </button>
        }
      >
        Prova-alvo
      </CardTitle>

      <p className="text-sm" style={{ color: C.muted }}>
        <span
          className="text-3xl font-bold"
          style={{ color: days != null && days <= 14 ? C.orange : C.text, fontVariantNumeric: "tabular-nums" }}
        >
          {Math.max(0, days)}
        </span>{" "}
        {days === 1 ? "dia para" : "dias para"} <b style={{ color: C.text }}>{target.name}</b>
      </p>
      <p className="mt-1 text-xs" style={{ color: C.muted }}>
        {fmtDate(target.race_date)} · {num(target.distance_km)} km
        {predicted ? ` · previsão ${fmtRecord(predicted)}` : ""}
      </p>

      {/* timeline horizontal: dias até à prova, um ponto por treino planeado */}
      <RaceTimeline days={days} workouts={untilRace} />

      <div className="mt-4 grid grid-cols-4 gap-2">
        {RACE_DISTANCES.map((r) => {
          const v = load?.[r.key];
          const isTarget = r.key === nearest.key;
          return (
            <div key={r.key}>
              <p className="text-xs" style={{ color: C.muted }}>{r.label}</p>
              <p
                className={isTarget ? "text-base font-bold" : "text-base"}
                style={{ color: isTarget ? C.teal : C.text, fontVariantNumeric: "tabular-nums" }}
              >
                {fmtRecord(v)}
              </p>
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-xs" style={{ color: C.muted }}>
        Riegel a partir dos PRs, ajustado pelo VO₂máx atual
      </p>
    </Card>
  );
}

function RaceTimeline({ days, workouts }) {
  const today = new Date(`${dateKey(new Date())}T12:00:00`);
  const span = Math.max(days || 1, 1);
  return (
    <div className="mt-4">
      <div className="relative h-5">
        <div className="absolute inset-x-0 top-2 h-px" style={{ background: C.border }} />
        {workouts.map((p) => {
          const offset = Math.round((new Date(`${p.date}T12:00:00`) - today) / 86400000);
          const left = Math.min(98, Math.max(0, (offset / span) * 100));
          return (
            <span
              key={p.id}
              className="absolute top-1 h-2 w-2 rounded-full"
              style={{ left: `${left}%`, background: C.teal }}
              title={`${p.name} · ${fmtDate(p.date)}`}
            />
          );
        })}
        <span
          className="absolute top-0 h-4 w-4 rounded-full"
          style={{ right: 0, background: C.orange, transform: "translateX(50%)" }}
          title="dia da prova"
        />
      </div>
      <div className="flex items-baseline justify-between text-xs" style={{ color: C.muted }}>
        <span>hoje</span>
        <span>{workouts.length ? `${workouts.length} treinos até lá` : "sem treinos planeados"}</span>
        <span>prova</span>
      </div>
    </div>
  );
}

/* ---- carga semanal: barras empilhadas por tipo ---- */

export function WeeklyLoadCard({ refreshKey }) {
  const [acts, setActs] = useState(null);
  const [tload, setTload] = useState([]);

  useEffect(() => {
    let alive = true;
    const end = dateKey(new Date());
    const start = addDays(end, -6);
    Promise.all([
      api.listGarminActivities(start, end),
      api.listTrainingLoad(start, end),
    ]).then(([a, tl]) => {
      if (!alive) return;
      setActs(a || []);
      setTload(tl || []);
    });
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  const { rows, types, total } = useMemo(() => {
    const end = dateKey(new Date());
    const days = Array.from({ length: 7 }, (_, i) => addDays(end, i - 6));
    const byDay = new Map(days.map((d) => [d, { date: d, label: dayMonth(d) }]));
    const seen = new Set();
    for (const a of acts || []) {
      const d = String(a.start).slice(0, 10);
      const row = byDay.get(d);
      if (!row || !a.tss) continue;
      row[a.type] = (row[a.type] || 0) + a.tss;
      seen.add(a.type);
    }
    const l = [...seen];
    const sum = [...byDay.values()].reduce(
      (s, r) => s + l.reduce((x, t) => x + (r[t] || 0), 0),
      0,
    );
    return { rows: [...byDay.values()], types: l, total: Math.round(sum) };
  }, [acts]);

  if (acts === null) {
    return (
      <Card className="p-5">
        <div className="h-16 animate-pulse rounded-lg" style={{ background: C.card2 }} />
      </Card>
    );
  }

  const weekTss = tload.reduce((s, r) => s + (r.tss || 0), 0);
  const ctl = tload.length ? tload[tload.length - 1].ctl : null;

  return (
    <Card className="p-5">
      <CardTitle>
        Carga dos últimos 7 dias
      </CardTitle>
      <p className="text-sm" style={{ color: C.muted }}>
        <span className="text-3xl font-bold" style={{ color: C.text, fontVariantNumeric: "tabular-nums" }}>
          {num(Math.round(weekTss || total))}
        </span>{" "}
        TSS
        {ctl ? ` · forma (CTL) ${num(Math.round(ctl))}` : ""}
      </p>

      <div className="mt-3">
        <ResponsiveContainer width="100%" height={150}>
          <BarChart data={rows} barCategoryGap="28%">
            <CartesianGrid stroke={C.border} strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="label" {...axisProps} />
            <YAxis {...axisProps} width={28} />
            <Tooltip
              contentStyle={tooltipStyle}
              formatter={(v, name) => [`${Math.round(v)} TSS`, TYPE_LABEL[name] || name]}
              labelFormatter={(_, p) => (p?.[0]?.payload?.date ? fmtDate(p[0].payload.date) : _)}
            />
            <ReferenceLine y={0} stroke={C.border} />
            {types.map((t) => (
              <Bar
                key={t}
                dataKey={t}
                stackId="load"
                fill={TYPE_COLOR[t] || C.muted}
                radius={[2, 2, 0, 0]}
                name={t}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>

      {types.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
          {types.map((t) => (
            <span key={t} className="flex items-center gap-1 text-xs" style={{ color: C.muted }}>
              <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: TYPE_COLOR[t] || C.muted }} />
              {TYPE_LABEL[t] || t}
            </span>
          ))}
        </div>
      )}
    </Card>
  );
}

/* ---- mapa do último treino ---- */

function ThumbMap({ polyline }) {
  const ref = useRef(null);

  useEffect(() => {
    if (!ref.current || !polyline?.length) return;
    const map = L.map(ref.current, { attributionControl: false, zoomControl: false });
    const tiles = mapTiles();
    L.tileLayer(tiles.base, { maxZoom: 16 }).addTo(map);
    L.tileLayer(tiles.reference, { maxZoom: 16 }).addTo(map);
    const line = L.polyline(polyline, { color: C.teal, weight: 2.5, opacity: 0.95 }).addTo(map);
    L.circleMarker(polyline[0], { radius: 4, color: C.green, fillColor: C.green, fillOpacity: 1 }).addTo(map);
    map.fitBounds(line.getBounds(), { padding: [10, 10] });
    return () => map.remove();
  }, [polyline]);

  return <div ref={ref} style={{ height: 150, borderRadius: 10 }} aria-label="Mapa do último treino" />;
}

export function MapThumbCard({ refreshKey }) {
  const [entry, setEntry] = useState(undefined);

  useEffect(() => {
    let alive = true;
    (async () => {
      const today = dateKey(new Date());
      const acts = await api.listGarminActivities(addDays(today, -45), today);
      const withDist = acts.find((a) => a.distance_km > 0);
      if (!withDist) {
        if (alive) setEntry(null);
        return;
      }
      const out = await api.listPolylines([[withDist.source, withDist.source_key]]);
      if (!alive) return;
      const poly = out?.[0]?.polyline || [];
      setEntry(poly.length > 1 ? { ...withDist, polyline: poly } : null);
    })();
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  if (entry === undefined) {
    return (
      <Card className="p-5">
        <div className="h-16 animate-pulse rounded-lg" style={{ background: C.card2 }} />
      </Card>
    );
  }
  if (!entry) {
    return (
      <Card className="p-5">
        <CardTitle>Último percurso</CardTitle>
        <p className="text-xs" style={{ color: C.muted }}>
          Sem treino com GPS nos últimos 45 dias.
        </p>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden p-5">
      <CardTitle>Último percurso</CardTitle>
      <p className="mb-2 text-xs" style={{ color: C.muted }}>
        {entry.name} · {fmtDate(String(entry.start).slice(0, 10))}
        {entry.distance_km ? ` · ${num(entry.distance_km)} km` : ""}
      </p>
      <ThumbMap polyline={entry.polyline} />
      <p className="mt-2 text-xs" style={{ color: C.muted }}>{MAP_ATTRIBUTION}</p>
    </Card>
  );
}

/* ---- carga por zona corporal (estimativa a partir do tipo de treino) ---- */

const zoneFill = (v) =>
  v <= 0.08 ? C.card2 : v < 0.4 ? C.green : v < 0.75 ? C.orange : C.red;

function Silhouette({ zones }) {
  const Region = ({ zone, children }) => {
    const v = zones[zone] || 0;
    return (
      <g>
        <title>{`${ZONE_LABEL[zone]}: ${Math.round(v * 100)}%`}</title>
        {React.cloneElement(children, {
          fill: zoneFill(v),
          stroke: C.border,
          strokeWidth: 0.6,
        })}
      </g>
    );
  };
  return (
    <svg
      viewBox="0 0 120 190"
      width="100%"
      height={170}
      role="img"
      aria-label="Silhueta com a carga estimada por zona corporal"
    >
      {/* frente */}
      <circle cx="30" cy="14" r="7" fill={C.card2} />
      <Region zone="ombros">
        <rect x="17" y="25" width="26" height="8" rx="3" />
      </Region>
      <Region zone="peito">
        <rect x="20" y="34" width="20" height="16" rx="3" />
      </Region>
      <Region zone="core">
        <rect x="21" y="51" width="18" height="16" rx="3" />
      </Region>
      <Region zone="bracos">
        <rect x="11" y="34" width="7" height="24" rx="3" />
      </Region>
      <Region zone="bracos">
        <rect x="42" y="34" width="7" height="24" rx="3" />
      </Region>
      <Region zone="pernas">
        <rect x="21" y="69" width="8" height="24" rx="3" />
      </Region>
      <Region zone="pernas">
        <rect x="31" y="69" width="8" height="24" rx="3" />
      </Region>
      <Region zone="pernas">
        <rect x="22.5" y="95" width="6" height="20" rx="3" />
      </Region>
      <Region zone="pernas">
        <rect x="31.5" y="95" width="6" height="20" rx="3" />
      </Region>

      {/* costas */}
      <circle cx="90" cy="14" r="7" fill={C.card2} />
      <Region zone="ombros">
        <rect x="77" y="25" width="26" height="8" rx="3" />
      </Region>
      <Region zone="costas">
        <rect x="80" y="34" width="20" height="20" rx="3" />
      </Region>
      <Region zone="gluteos">
        <rect x="81" y="55" width="18" height="10" rx="4" />
      </Region>
      <Region zone="bracos">
        <rect x="71" y="34" width="7" height="24" rx="3" />
      </Region>
      <Region zone="bracos">
        <rect x="102" y="34" width="7" height="24" rx="3" />
      </Region>
      <Region zone="pernas">
        <rect x="81" y="67" width="8" height="26" rx="3" />
      </Region>
      <Region zone="pernas">
        <rect x="91" y="67" width="8" height="26" rx="3" />
      </Region>
      <Region zone="pernas">
        <rect x="82.5" y="95" width="6" height="20" rx="3" />
      </Region>
      <Region zone="pernas">
        <rect x="91.5" y="95" width="6" height="20" rx="3" />
      </Region>
      <text x="30" y="130" textAnchor="middle" fontSize="7" fill={C.muted}>frente</text>
      <text x="90" y="130" textAnchor="middle" fontSize="7" fill={C.muted}>costas</text>
    </svg>
  );
}

export function BodyLoadCard({ refreshKey }) {
  const [state, setState] = useState(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const end = dateKey(new Date());
      const start = addDays(end, -6);
      const acts = (await api.listGarminActivities(start, end)) || [];
      const strength = acts.filter(
        (a) => a.type === "strength_training" || a.type === "gym",
      );
      const entries = await Promise.all(
        strength.slice(0, 5).map(async (a) => [
          `${a.source}|${a.source_key}`,
          (await api.listStrengthSets(a.source, a.source_key)) || [],
        ]),
      );
      if (!alive) return;
      setState({ acts, sets: Object.fromEntries(entries) });
    })();
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  if (state === null) {
    return (
      <Card className="p-5">
        <div className="h-16 animate-pulse rounded-lg" style={{ background: C.card2 }} />
      </Card>
    );
  }

  const { zones } = computeBodyLoad(state.acts, state.sets);
  const ranked = Object.entries(zones)
    .filter(([, v]) => v > 0.08)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);

  return (
    <Card className="p-5">
      <CardTitle>Carga por zona corporal</CardTitle>
      <p className="text-sm" style={{ color: C.text }}>{loadSentence(zones)}</p>
      <p className="mb-1 text-xs" style={{ color: C.muted }}>
        estimativa pelos últimos 7 dias — tipo de treino, séries de força e TSS
      </p>

      <Silhouette zones={zones} />

      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" style={{ color: C.muted }}>
        <span className="flex items-center gap-1">
          <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: C.green }} />
          pouca
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: C.orange }} />
          média
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: C.red }} />
          alta
        </span>
      </div>

      {ranked.length > 0 && (
        <div className="mt-2 space-y-1.5">
          {ranked.map(([z, v]) => (
            <div key={z} className="flex items-center gap-2">
              <span className="w-20 shrink-0 text-xs" style={{ color: C.muted }}>
                {ZONE_LABEL[z]}
              </span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full" style={{ background: C.card2 }}>
                <div
                  className="h-full rounded-full"
                  style={{ width: `${Math.max(4, v * 100)}%`, background: zoneFill(v) }}
                />
              </div>
              <span className="w-8 text-right text-xs" style={{ color: C.text }}>
                {Math.round(v * 100)}%
              </span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
