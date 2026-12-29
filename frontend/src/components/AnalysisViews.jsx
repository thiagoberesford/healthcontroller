import React, { useEffect, useMemo, useState } from "react";
import { C } from "../theme.js";
import { api } from "../lib/api.js";
import { addDays, dateKey, dayMonth, fmtDate, RUN_TYPES } from "../lib/garmin.js";
import { Card, Micro } from "./ui.jsx";

const fmtDur = (s) => {
  if (!s) return "—";
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return h ? `${h}h${String(m).padStart(2, "0")}` : `${m}min`;
};

/* ---- Heatmap de calendário (estilo GitHub): últimos 365 dias, intensidade =
   TSS do dia. Clique num dia abre as atividades desse dia. ---- */
export function YearHeatmap({ onOpenActivity }) {
  const [tload, setTload] = useState(null);
  const [acts, setActs] = useState(null);
  const [day, setDay] = useState(null);

  useEffect(() => {
    let alive = true;
    const end = dateKey(new Date());
    const start = addDays(end, -364);
    Promise.all([
      api.listTrainingLoad(start, end),
      api.listGarminActivities(start, end),
    ]).then(([tl, a]) => {
      if (!alive) return;
      setTload(tl || []);
      setActs(a || []);
    });
    return () => {
      alive = false;
    };
  }, []);

  const { weeks, tssByDate, maxTss, totals } = useMemo(() => {
    const end = new Date();
    const endK = dateKey(end);
    const startK = addDays(endK, -364);
    // começa na 2.ª-feira da semana do primeiro dia
    const s = new Date(`${startK}T12:00:00`);
    const dow = (s.getDay() + 6) % 7; // 0 = segunda
    s.setDate(s.getDate() - dow);
    const tssByDate = new Map((tload || []).map((r) => [r.date, r.tss || 0]));
    const weeks = [];
    let cur = [];
    const d = new Date(s);
    const maxTss = Math.max(1, ...(tload || []).map((r) => r.tss || 0));
    while (dateKey(d) <= endK) {
      cur.push({ date: dateKey(d), tss: tssByDate.get(dateKey(d)) || 0 });
      if (cur.length === 7) {
        weeks.push(cur);
        cur = [];
      }
      d.setDate(d.getDate() + 1);
    }
    if (cur.length) weeks.push(cur);
    const runs = (acts || []).filter((a) => RUN_TYPES.has(a.type));
    const totals = {
      tss: Math.round((tload || []).reduce((s, r) => s + (r.tss || 0), 0)),
      days: (tload || []).filter((r) => r.tss > 0).length,
      km: +runs.reduce((s, a) => s + (a.distance_km || 0), 0).toFixed(1),
      time: runs.reduce((s, a) => s + (a.duration_s || 0), 0),
      sessions: (acts || []).length,
    };
    return { weeks, tssByDate, maxTss, totals };
  }, [tload, acts]);

  const dayActs = useMemo(() => {
    if (!day || !acts) return [];
    return acts.filter((a) => String(a.start).slice(0, 10) === day);
  }, [day, acts]);

  const level = (tss) => (tss <= 0 ? 0 : 1 + Math.min(3, Math.floor((3 * tss) / maxTss)));
  const cellBg = (tss) => {
    const lv = level(tss);
    if (!lv) return "var(--track)";
    return `color-mix(in srgb, var(--accent) ${15 + lv * 22}%, transparent)`;
  };

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-[13px] font-semibold" style={{ color: C.text }}>
          Últimos 365 dias
        </h3>
        <span className="text-[11px]" style={{ color: C.muted }}>
          {totals.sessions} sessões · {totals.km.toLocaleString("pt-PT")} km · {fmtDur(totals.time)} ·{" "}
          {totals.days} dias ativos · {totals.tss.toLocaleString("pt-PT")} TSS
        </span>
      </div>

      <div className="mt-3 overflow-x-auto pb-1">
        <div className="flex gap-[3px]">
          {weeks.map((w, wi) => (
            <div key={wi} className="flex flex-col gap-[3px]">
              {w.map((d) => (
                <button
                  key={d.date}
                  onClick={() => setDay(day === d.date ? null : d.date)}
                  title={`${fmtDate(d.date)} · ${Math.round(d.tss)} TSS`}
                  aria-label={`${fmtDate(d.date)}, ${Math.round(d.tss)} TSS`}
                  className="h-[13px] w-[13px] rounded-[3px] transition-transform hover:scale-125"
                  style={{
                    background: cellBg(d.tss),
                    outline: d.date === dateKey(new Date()) ? `1.5px solid ${C.text}` : "none",
                    outlineOffset: 1,
                  }}
                />
              ))}
            </div>
          ))}
        </div>
        <div className="mt-2 flex items-center justify-end gap-1.5 text-[11px]" style={{ color: C.muted }}>
          menos
          {[0, 1, 2, 3, 4].map((lv) => (
            <span
              key={lv}
              className="inline-block h-[11px] w-[11px] rounded-[3px]"
              style={{ background: lv === 0 ? "var(--track)" : `color-mix(in srgb, var(--accent) ${15 + lv * 22}%, transparent)` }}
            />
          ))}
          mais (TSS/dia)
        </div>
      </div>

      {day && (
        <div className="mt-3 border-t pt-2.5" style={{ borderColor: C.hair }}>
          <Micro>{fmtDate(day)}</Micro>
          {dayActs.length === 0 ? (
            <p className="mt-1 text-[12px]" style={{ color: C.muted }}>dia sem atividades</p>
          ) : (
            <ul className="mt-1 space-y-1">
              {dayActs.map((a) => (
                <li key={`${a.source}-${a.source_key}`}>
                  <button
                    onClick={() => onOpenActivity(a)}
                    className="w-full rounded-md px-2 py-1.5 text-left text-[12px] transition-colors hover:bg-[var(--glass-strong)]"
                    style={{ color: C.text }}
                  >
                    {a.name || a.type} · {a.distance_km ? `${a.distance_km} km · ` : ""}
                    {fmtDur(a.duration_s)}
                    {a.tss ? ` · ${Math.round(a.tss)} TSS` : ""}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}

/* ---- Comparador de períodos A vs B (km/kcal/tempo/TSS) com atalhos
   "período anterior" e "mesmo período do ano passado" ---- */
const shiftDays = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return dateKey(d);
};

const sumBy = (list, fn) => list.reduce((s, a) => s + (fn(a) || 0), 0);

function rangeStats(acts, tload) {
  const runs = (acts || []).filter((a) => RUN_TYPES.has(a.type));
  const tss = (tload || []).reduce((s, r) => s + (r.tss || 0), 0);
  const days = Math.max(1, (tload || []).length);
  return {
    sessions: (acts || []).length,
    km: +sumBy(runs, (a) => a.distance_km).toFixed(1),
    kcal: Math.round(sumBy(acts, (a) => a.kcal)),
    time: sumBy(acts, (a) => a.duration_s),
    tss: Math.round(tss),
    tssDay: +(tss / days).toFixed(1),
  };
}

export function ComparePeriods() {
  const today = dateKey(new Date());
  const [a, setA] = useState({ start: addDays(today, -29), end: today });
  const [b, setB] = useState({ start: addDays(today, -59), end: addDays(today, -30) });
  const [data, setData] = useState(null);

  useEffect(() => {
    let alive = true;
    setData(null);
    (async () => {
      const [aActs, bActs, aTl, bTl] = await Promise.all([
        api.listGarminActivities(a.start, a.end),
        api.listGarminActivities(b.start, b.end),
        api.listTrainingLoad(a.start, a.end),
        api.listTrainingLoad(b.start, b.end),
      ]);
      if (!alive) return;
      setData({ a: rangeStats(aActs, aTl), b: rangeStats(bActs, bTl) });
    })();
    return () => {
      alive = false;
    };
  }, [a.start, a.end, b.start, b.end]);

  const span = Math.round((new Date(b.end) - new Date(b.start)) / 86400000) + 1;
  const shiftA = (n) => ({
    start: shiftDays(a.start, n),
    end: shiftDays(a.end, n),
  });

  const dateInput = (val, onChange, label) => (
    <label className="flex items-center gap-1.5 text-xs" style={{ color: C.muted }}>
      {label}
      <input
        type="date"
        value={val}
        min="2019-06-26"
        onChange={(e) => onChange(e.target.value)}
        className="rounded-lg px-2 py-1.5 text-xs"
        style={{ background: C.card, border: `1px solid ${C.border}`, color: C.text, accentColor: C.teal }}
      />
    </label>
  );

  const rows = data
    ? [
        { label: "Sessões", a: data.a.sessions, b: data.b.sessions, fmt: (v) => v },
        { label: "Km (corrida)", a: data.a.km, b: data.b.km, fmt: (v) => v.toFixed(1) },
        { label: "Kcal", a: data.a.kcal, b: data.b.kcal, fmt: (v) => v.toLocaleString("pt-PT") },
        { label: "Tempo", a: data.a.time, b: data.b.time, fmt: fmtDur },
        { label: "TSS total", a: data.a.tss, b: data.b.tss, fmt: (v) => v.toLocaleString("pt-PT") },
        { label: "TSS/dia", a: data.a.tssDay, b: data.b.tssDay, fmt: (v) => v.toFixed(1) },
      ]
    : [];

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[13px] font-semibold" style={{ color: C.text }}>
          Comparar períodos
        </h3>
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => setB(shiftA(-span))}
            className="rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors"
            style={{ background: C.card2, color: C.muted, border: `1px solid ${C.hair}` }}
          >
            B = período anterior
          </button>
          <button
            onClick={() => setB(shiftA(-365))}
            className="rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors"
            style={{ background: C.card2, color: C.muted, border: `1px solid ${C.hair}` }}
          >
            B = mesmo período do ano passado
          </button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold" style={{ color: C.teal }}>A</span>
          {dateInput(a.start, (v) => setA((x) => ({ ...x, start: v })), "de")}
          {dateInput(a.end, (v) => setA((x) => ({ ...x, end: v })), "até")}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold" style={{ color: C.blue }}>B</span>
          {dateInput(b.start, (v) => setB((x) => ({ ...x, start: v })), "de")}
          {dateInput(b.end, (v) => setB((x) => ({ ...x, end: v })), "até")}
        </div>
      </div>

      <div className="mt-3 overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr>
              <th className="micro px-1 pb-1.5 text-left font-medium">—</th>
              <th className="micro px-1 pb-1.5 text-right font-medium" style={{ color: C.teal }}>
                A · {dayMonth(a.start)}–{dayMonth(a.end)}
              </th>
              <th className="micro px-1 pb-1.5 text-right font-medium" style={{ color: C.blue }}>
                B · {dayMonth(b.start)}–{dayMonth(b.end)}
              </th>
              <th className="micro px-1 pb-1.5 text-right font-medium">Δ</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const d = data && data.b ? Math.round(((r.a - r.b) / (r.b || 1)) * 100) : null;
              return (
                <tr key={r.label} style={{ borderTop: `1px solid ${C.border}` }}>
                  <td className="px-1 py-2" style={{ color: C.muted }}>{r.label}</td>
                  <td className="px-1 py-2 text-right font-medium" style={{ color: C.text, fontVariantNumeric: "tabular-nums" }}>
                    {r.fmt(r.a)}
                  </td>
                  <td className="px-1 py-2 text-right" style={{ color: C.muted, fontVariantNumeric: "tabular-nums" }}>
                    {r.fmt(r.b)}
                  </td>
                  <td
                    className="px-1 py-2 text-right font-semibold"
                    style={{ color: d == null ? C.muted : d >= 0 ? C.green : C.red, fontVariantNumeric: "tabular-nums" }}
                  >
                    {d == null ? "—" : `${d >= 0 ? "+" : ""}${d}%`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!data && (
          <p className="py-3 text-xs" style={{ color: C.muted }}>a carregar…</p>
        )}
      </div>
    </Card>
  );
}
