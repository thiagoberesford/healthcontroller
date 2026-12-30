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
import { Card, ProgressTrack, SectionHead } from "./ui.jsx";
import { C, axisProps, tooltipStyle } from "../theme.js";
import { api } from "../lib/api.js";
import { TYPE_COLOR, TYPE_LABEL, addDays, dateKey, dayMonth, fmtDate, fmtRecord } from "../lib/garmin.js";
import { activityPlanKind, planType } from "../lib/planTypes.js";
import { MAP_ATTRIBUTION, mapTiles } from "../lib/mapTiles.js";
import { ZONE_LABEL, computeBodyLoad, loadSentence } from "../lib/bodyLoad.js";

/* ---- helpers partilhados pelo bento ---- */

const num = (v) => (v == null ? "—" : v.toLocaleString("pt-PT"));

/* índice data -> kinds de atividade desse dia (várias atividades no mesmo dia) */
export function activityIndex(acts) {
  const m = new Map();
  for (const a of acts || []) {
    const d = String(a.start).slice(0, 10);
    if (!m.has(d)) m.set(d, new Set());
    m.get(d).add(activityPlanKind(a));
  }
  return m;
}

/* treino planeado feito? override manual > Treinus > atividade do MESMO tipo
   no dia (um ginásio não marca rodagem como feita; plano "outro" aceita qq. atividade) */
export function plannedIsDone(p, actIndex) {
  if (p.done_override !== null && p.done_override !== undefined) return p.done_override;
  if (p.data?.done === true || p.data?.done === "true") return true;
  const kinds = actIndex?.get?.(p.date);
  if (!kinds?.size) return false;
  const want = planType(p);
  if (want === "outro") return true;
  return kinds.has(want);
}

/* barra fina de progresso (primitivo partilhado) */
function ProgressBar({ pct, color = C.teal }) {
  return <ProgressTrack pct={pct} color={color} height={4} />;
}

function CardTitle({ children, aside }) {
  return <SectionHead title={children} aside={aside} />;
}

/* ---- provas-alvo: countdown + timeline + previsões (várias provas) ---- */

const RACE_DISTANCES = [
  { key: "pred_5k", label: "5 km", km: 5 },
  { key: "pred_10k", label: "10 km", km: 10 },
  { key: "pred_half", label: "Meia", km: 21.1 },
  { key: "pred_mara", label: "Maratona", km: 42.2 },
];

export function RaceCountdownCard({ refreshKey }) {
  const [targets, setTargets] = useState(undefined);
  const [planned, setPlanned] = useState([]);
  const [load, setLoad] = useState(null);
  const [load28, setLoad28] = useState(null);
  const [form, setForm] = useState({ name: "", date: "", km: "" });
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState(null);

  useEffect(() => {
    let alive = true;
    const today = dateKey(new Date());
    Promise.all([
      api.listRaceTargets(),
      api.listPlannedWorkouts(),
      api.listTrainingLoad(today, today),
      api.listTrainingLoad(addDays(today, -27), today),
    ]).then(([ts, pw, tl, tl28]) => {
      if (!alive) return;
      setTargets(ts || []);
      setPlanned(pw || []);
      setLoad((tl && tl[0]) || null);
      setLoad28(tl28 || []);
    });
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  const today = dateKey(new Date());
  const auto =
    (targets || []).find((t) => t.race_date >= today) ||
    (targets && targets.length ? targets[targets.length - 1] : null);
  const active = (targets || []).find((t) => t.id === selectedId) || auto;
  const days = active
    ? Math.round((new Date(`${active.race_date}T12:00:00`) - new Date(`${today}T12:00:00`)) / 86400000)
    : null;

  /* prévision de forma no dia da prova: simula CTL/ATL dia a dia até à prova,
     com o TSS estimado dos treinos planeados (time_min × 1.1) */
  const proj = useMemo(() => {
    if (!active || !load28?.length || days == null || days < 0) return null;
    const lastL = load28[load28.length - 1];
    if (lastL.ctl == null || lastL.atl == null) return null;
    let ctl = lastL.ctl;
    let atl = lastL.atl;
    const plannedTss = {};
    for (const p of planned) {
      if (p.date < today || p.date > active.race_date) continue;
      const tss = (p.data?.time_min || 30) * 1.1;
      plannedTss[p.date] = (plannedTss[p.date] || 0) + tss;
    }
    for (let i = 1; i <= days; i++) {
      const tss = plannedTss[addDays(today, i)] || 0;
      ctl += (tss - ctl) * (1 - Math.exp(-1 / 42));
      atl += (tss - atl) * (1 - Math.exp(-1 / 7));
    }
    return { ctl: Math.round(ctl), tsb: Math.round(ctl - atl), days };
  }, [active, load28, planned, today, days]);


  const kmValue = parseFloat(String(form.km).replace(",", "."));
  const kmValid = Number.isFinite(kmValue) && kmValue > 0;
  const canSave = !!form.name.trim() && !!form.date && kmValid;

  const save = async () => {
    if (!canSave) return;
    setBusy(true);
    const row = await api.addRaceTarget({
      name: form.name,
      raceDate: form.date,
      distanceKm: kmValue,
    });
    setBusy(false);
    if (row) {
      setTargets((ts) =>
        [...(ts || []), row].sort((a, b) => (a.race_date < b.race_date ? -1 : 1)),
      );
      setShowForm(false);
      setForm({ name: "", date: "", km: "" });
    }
  };

  const remove = async (id) => {
    if (!(await api.deleteRaceTarget(id))) return;
    setTargets((ts) => (ts || []).filter((t) => t.id !== id));
  };

  if (targets === undefined) {
    return (
      <Card className="p-4">
        <div className="h-16 animate-pulse rounded-lg" style={{ background: C.glassStrong }} />
      </Card>
    );
  }

  const inputStyle = { background: C.glassStrong, border: `1px solid ${C.hair}`, color: C.text };

  const untilRace = active
    ? planned.filter((p) => p.date >= today && p.date <= active.race_date)
    : [];
  const nearest = active
    ? RACE_DISTANCES.reduce((best, r) =>
        Math.abs(r.km - active.distance_km) < Math.abs(best.km - active.distance_km) ? r : best,
      RACE_DISTANCES[0],
    )
    : null;
  const predicted = nearest ? load?.[nearest.key] : null;

  return (
    <Card className="p-4">
      <CardTitle
        aside={
          <button
            onClick={() => setShowForm((v) => !v)}
            className="rounded-lg px-2.5 py-1 text-xs font-semibold"
            style={{ background: C.glassStrong, color: C.muted, border: `1px solid ${C.hair}` }}
          >
            {showForm ? "fechar" : "+ prova"}
          </button>
        }
      >
        Provas-alvo
      </CardTitle>

      {showForm && (
        <div className="mb-3 grid gap-2 sm:grid-cols-2">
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
            <button
              onClick={() => setShowForm(false)}
              className="rounded-lg px-3 py-1.5 text-xs font-semibold"
              style={{ background: C.glassStrong, color: C.muted, border: `1px solid ${C.hair}` }}
            >
              cancelar
            </button>
          </div>
        </div>
      )}

      {!active && !showForm && (
        <p className="text-xs" style={{ color: C.muted }}>
          Define a primeira prova para ver a contagem decrescente, o plano até lá e as previsões.
        </p>
      )}

      {active && (
        <>
          <div className="flex flex-wrap items-baseline gap-x-1.5">
            <span
              className="numeral"
              style={{
                fontSize: 26,
                lineHeight: 1,
                color: days != null && days <= 14 ? C.orange : C.pink,
              }}
            >
              {Math.max(0, days)}
            </span>
            <span className="text-[12px]" style={{ color: C.muted }}>
              {days === 1 ? "dia para" : "dias para"}{" "}
              <b style={{ color: C.text }}>{active.name}</b>
            </span>
          </div>
          <p className="mt-1 text-[11px]" style={{ color: C.muted }}>
            {fmtDate(active.race_date)} · {num(active.distance_km)} km
            {predicted ? ` · previsão ${fmtRecord(predicted)}` : ""}
          </p>

          {/* timeline horizontal: dias até à prova, um ponto por treino planeado */}
          <RaceTimeline days={days} workouts={untilRace} />

          <div className="mt-2.5 grid grid-cols-4 gap-2">
            {RACE_DISTANCES.map((r) => {
              const v = load?.[r.key];
              const isTarget = nearest && r.key === nearest.key;
              return (
                <div key={r.key}>
                  <p className="text-[11px]" style={{ color: C.muted }}>{r.label}</p>
                  <p
                    className={isTarget ? "text-sm font-semibold" : "text-sm"}
                    style={{
                      color: isTarget ? C.accent : C.text,
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {fmtRecord(v)}
                  </p>
                </div>
              );
            })}
          </div>
          <p className="mt-1.5 text-[11px]" style={{ color: C.muted }}>
            Riegel a partir dos PRs, ajustado pelo VO₂máx atual
          </p>

          {proj && (
            <p className="mt-1.5 text-[11px]" style={{ color: C.muted }}>
              forma prevista no dia da prova:{" "}
              <b style={{ color: C.text }}>CTL {proj.ctl}</b> ·{" "}
              <b style={{ color: proj.tsb >= 0 ? C.green : C.orange }}>TSB {proj.tsb > 0 ? `+${proj.tsb}` : proj.tsb}</b>{" "}
              (hoje CTL {Math.round(load?.ctl ?? 0)} · TSB{" "}
              {Math.round((load?.tsb ?? 0) * 10) / 10})
            </p>
          )}

          {days != null && days <= 7 && days >= 0 && (
            <div
              className="mt-3 rounded-lg p-3"
              style={{ background: "color-mix(in srgb, var(--orange) 10%, transparent)", border: `1px solid ${C.orange}` }}
            >
              <p className="text-xs font-semibold" style={{ color: C.orange }}>
                Modo dia de prova — faltam {days === 1 ? "1 dia" : `${days} dias`}
              </p>
              <ul className="mt-1 space-y-0.5 text-[11px]" style={{ color: C.text }}>
                <li>· pace alvo: {predicted ? fmtRecord(predicted) : "—"} ({nearest?.label})</li>
                <li>· ver plano de nutrição da véspera e da manhã da prova</li>
                <li>· ténis da prova com quilometragem baixa; hidratação a partir de 3 dias antes</li>
                <li>· último treino duro já feito; a partir de agora só rodagens leves</li>
              </ul>
            </div>
          )}
        </>
      )}

      {targets.length > 0 && (
        <ul className="mt-3 space-y-1">
          {targets.map((t) => {
            const d = Math.round(
              (new Date(`${t.race_date}T12:00:00`) - new Date(`${today}T12:00:00`)) / 86400000,
            );
            const isActive = active && t.id === active.id;
            const isAuto = auto && t.id === auto.id;
            return (
              <li
                key={t.id}
                onClick={() => setSelectedId(t.id === selectedId ? null : t.id)}
                title={t.id === selectedId ? "clique para voltar à prova automática" : "clique para ver esta prova no contador"}
                className="flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1 text-xs hover:bg-[var(--glass-strong)]"
              >
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{
                    background: isActive ? C.teal : "transparent",
                    border: `1.5px solid ${isActive ? C.teal : isAuto ? C.muted : C.hair}`,
                  }}
                />
                <span className="min-w-0 flex-1 truncate">
                  <b style={{ color: C.text }}>{t.name}</b>{" "}
                  <span style={{ color: C.muted }}>
                    {fmtDate(t.race_date)} · {num(t.distance_km)} km
                    {d > 0 ? ` · em ${d} dias` : d === 0 ? " · hoje" : ` · há ${-d} dias`}
                    {isAuto ? " · automática" : ""}
                  </span>
                </span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    remove(t.id);
                  }}
                  className="shrink-0 rounded px-1.5 py-0.5 font-semibold"
                  style={{ color: C.red }}
                >
                  remover
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {targets.length > 1 && (
        <p className="mt-1.5 px-1.5 text-[11px]" style={{ color: C.muted }}>
          clique numa prova para a ver no contador; a automática é a futura mais próxima
        </p>
      )}
    </Card>
  );
}

function RaceTimeline({ days, workouts }) {
  const today = new Date(`${dateKey(new Date())}T12:00:00`);
  const span = Math.max(days || 1, 1);
  /* mini-pista: oval visto de cima; t=0 é "hoje" (esquerda), t=1 é a prova
     (direita), a travelling pelo arco superior */
  const CX = 150, CY = 29, RX = 136, RY = 15;
  const pt = (t) => {
    const ang = Math.PI * (1 - Math.min(1, Math.max(0, t)));
    return [CX + RX * Math.cos(ang), CY - RY * Math.sin(ang)];
  };
  return (
    <div className="mt-2">
      <svg viewBox="0 0 300 58" className="w-full" role="img" aria-label={`Faltam ${span} dias para a prova, ${workouts.length} treinos planeados`}>
        {/* pista */}
        <ellipse cx={CX} cy={CY} rx={RX} ry={RY} fill="none" stroke={C.track} strokeWidth="7" />
        <ellipse cx={CX} cy={CY} rx={RX} ry={RY} fill="none" stroke={C.trackLineSoft} strokeWidth="1" strokeDasharray="5 6" />
        {/* treinos planeados ao longo da pista */}
        {workouts.map((p) => {
          const offset = Math.round((new Date(`${p.date}T12:00:00`) - today) / 86400000);
          const [x, y] = pt(offset / span);
          return (
            <circle key={p.id} cx={x} cy={y} r="4" fill={C.teal}>
              <title>{`${p.name} · ${fmtDate(p.date)}`}</title>
            </circle>
          );
        })}
        {/* corredor = hoje */}
        {(() => {
          const [x, y] = pt(0);
          return (
            <g>
              <circle cx={x} cy={y} r="7" fill={C.teal} />
              <circle cx={x} cy={y} r="3" fill={C.accentInk} />
              <title>hoje</title>
            </g>
          );
        })()}
        {/* bandeira = dia da prova */}
        {(() => {
          const [x, y] = pt(1);
          return (
            <g>
              <line x1={x} y1={y} x2={x} y2={y - 10} stroke={C.muted} strokeWidth="1.5" />
              <path d={`M ${x} ${y - 10} l 10 3 l -10 3 z`} fill={C.pink}>
                <title>dia da prova</title>
              </path>
            </g>
          );
        })()}
      </svg>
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
    const start = addDays(end, -41); // 6 semanas: semana atual + 5 anteriores (my week)
    Promise.all([
      api.listGarminActivities(addDays(end, -6), end),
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
    const byDay = new Map(days.map((d, i) => [d, { idx: i, date: d, label: dayMonth(d) }]));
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

  /* my week: TSS da semana atual vs. média das 5 semanas anteriores
     (useMemo tem de ficar antes de qualquer early return) */
  const weekTss = useMemo(() => {
    const end = dateKey(new Date());
    const byDate = new Map(tload.map((r) => [r.date, r.tss || 0]));
    const weeks = [];
    for (let w = 0; w < 6; w++) {
      let s = 0;
      for (let i = 0; i < 7; i++) s += byDate.get(addDays(end, -(w * 7 + i))) || 0;
      weeks.unshift(s); // weeks[5] = semana atual
    }
    const cur = weeks[5] || 0;
    const prev = weeks.slice(0, 5);
    const avg = prev.length ? prev.reduce((a, b) => a + b, 0) / prev.length : 0;
    const delta = avg > 0 ? `${Math.round(((cur - avg) / avg) * 100) >= 0 ? "+" : ""}${Math.round(((cur - avg) / avg) * 100)}%` : null;
    return { cur, avg: Math.round(avg), delta };
  }, [tload]);

  if (acts === null) {
    return (
      <Card className="p-4">
        <div className="h-16 animate-pulse rounded-lg" style={{ background: C.glassStrong }} />
      </Card>
    );
  }

  const ctl = tload.length ? tload[tload.length - 1].ctl : null;

  return (
    <Card className="p-4">
      <CardTitle>
        Carga dos últimos 7 dias
      </CardTitle>
      <div className="flex flex-wrap items-baseline gap-x-1.5">
        <span
          className="numeral"
          style={{
            fontSize: 30,
            lineHeight: 1,
            color: C.pink,
          }}
        >
          {num(Math.round(weekTss.cur || total))}
        </span>
        <span className="text-[12px]" style={{ color: C.muted }}>
          TSS{ctl ? ` · forma (CTL) ${num(Math.round(ctl))}` : ""}
        </span>
      </div>
      <p className="mt-1 text-[11px]" style={{ color: C.muted }}>
        vs. média das 5 semanas anteriores {weekTss.avg} TSS
        {weekTss.delta ? ` (${weekTss.delta})` : ""}
      </p>

      <div className="mt-3">
        <ResponsiveContainer width="100%" height={110}>
          <BarChart data={rows} barSize={20}>
            <CartesianGrid stroke={C.gridLine} vertical={false} />
            {/* eixo numérico com domínio centrado nos pontos: as barras
                (-) e (+6) ficam encostadas às bordas, sem meias bandas vazias */}
            <XAxis
              {...axisProps}
              type="number"
              dataKey="idx"
              domain={[-0.6, 6.6]}
              ticks={[0, 1, 2, 3, 4, 5, 6]}
              tickFormatter={(i) => rows[Math.round(i)]?.label || ""}
            />
            <YAxis {...axisProps} width={24} />
            <Tooltip
              contentStyle={tooltipStyle}
              formatter={(v, name) => [`${Math.round(v)} TSS`, TYPE_LABEL[name] || name]}
              labelFormatter={(_, p) => (p?.[0]?.payload?.date ? fmtDate(p[0].payload.date) : _)}
            />
            <ReferenceLine y={0} stroke={C.gridLine} />
            {types.map((t) => (
              <Bar
                key={t}
                dataKey={t}
                stackId="load"
                fill={TYPE_COLOR[t] || C.muted}
                radius={[3, 3, 0, 0]}
                name={t}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>

      {types.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
          {types.map((t) => (
            <span key={t} className="flex items-center gap-1 text-[11px]" style={{ color: C.muted }}>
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
    // halo largo sob a linha de rota (laranja de marca)
    L.polyline(polyline, { color: C.route, weight: 7, opacity: 0.18, interactive: false }).addTo(map);
    const line = L.polyline(polyline, { color: C.route, weight: 2.5, opacity: 0.95 }).addTo(map);
    L.circleMarker(polyline[0], { radius: 4, color: C.green, fillColor: C.green, fillOpacity: 1 }).addTo(map);
    map.fitBounds(line.getBounds(), { padding: [10, 10] });
    return () => map.remove();
  }, [polyline]);

  return (
    <div
      ref={ref}
      style={{ height: 150, borderRadius: "var(--radius-sm)", border: `1px solid ${C.hair}` }}
      aria-label="Mapa do último treino"
    />
  );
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
      <Card className="p-4">
        <div className="h-16 animate-pulse rounded-lg" style={{ background: C.glassStrong }} />
      </Card>
    );
  }
  if (!entry) {
    return (
      <Card className="p-4">
        <CardTitle>Último percurso</CardTitle>
        <p className="text-xs" style={{ color: C.muted }}>
          Sem treino com GPS nos últimos 45 dias.
        </p>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden p-4">
      <CardTitle>Último percurso</CardTitle>
      <p className="mb-2 text-[11px]" style={{ color: C.muted }}>
        {entry.name} · {fmtDate(String(entry.start).slice(0, 10))}
        {entry.distance_km ? ` · ${num(entry.distance_km)} km` : ""}
      </p>
      <ThumbMap polyline={entry.polyline} />
      <p className="mt-2 text-[11px]" style={{ color: C.muted }}>{MAP_ATTRIBUTION}</p>
    </Card>
  );
}

/* ---- carga por zona corporal (estimativa a partir do tipo de treino) ---- */

const zoneFill = (v) =>
  v <= 0.08 ? C.track : v < 0.4 ? C.green : v < 0.75 ? C.orange : C.red;

function Silhouette({ zones }) {
  const Region = ({ zone, children }) => {
    const v = zones[zone] || 0;
    return (
      <g>
        <title>{`${ZONE_LABEL[zone]}: ${Math.round(v * 100)}%`}</title>
        {React.cloneElement(children, {
          fill: zoneFill(v),
          stroke: C.hair,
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
      <circle cx="30" cy="14" r="7" fill={C.track} />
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
      <circle cx="90" cy="14" r="7" fill={C.track} />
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
      <Card className="p-4">
        <div className="h-16 animate-pulse rounded-lg" style={{ background: C.glassStrong }} />
      </Card>
    );
  }

  const { zones } = computeBodyLoad(state.acts, state.sets);
  const ranked = Object.entries(zones)
    .filter(([, v]) => v > 0.08)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);

  return (
    <Card className="p-4">
      <CardTitle>Carga por zona corporal</CardTitle>
      <p className="text-[13px]" style={{ color: C.text }}>{loadSentence(zones)}</p>
      <p className="mb-1 text-[11px]" style={{ color: C.muted }}>
        estimativa 7d — tipo de treino, séries de força e TSS
      </p>

      <Silhouette zones={zones} />

      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
        {[
          ["pouca", C.green],
          ["média", C.orange],
          ["alta", C.red],
        ].map(([t, c]) => (
          <span key={t} className="flex items-center gap-1 text-[11px]" style={{ color: C.muted }}>
            <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: c }} />
            {t}
          </span>
        ))}
      </div>

      {ranked.length > 0 && (
        <div className="mt-2 space-y-1.5">
          {ranked.map(([z, v]) => (
            <div key={z} className="flex items-center gap-2">
              <span className="w-20 shrink-0 text-xs" style={{ color: C.muted }}>
                {ZONE_LABEL[z]}
              </span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full" style={{ background: C.track }}>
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
