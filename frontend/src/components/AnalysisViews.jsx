import React, { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { C } from "../theme.js";
import { api } from "../lib/api.js";
import { addDays, dateKey, dayMonth, fmtDate, fmtPace, RUN_TYPES, TYPE_LABEL } from "../lib/garmin.js";
import { mapTiles } from "../lib/mapTiles.js";
import { planType } from "../lib/planTypes.js";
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

/* ---- Resumo de período (semana/mês) + partilha PNG + export .ics ---- */

const fmtBigDur = (s) => {
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return h ? `${h}h${String(m).padStart(2, "0")}` : `${m}min`;
};

/* cartão-resumo como imagem PNG (canvas, cores lidas das CSS vars) */
function sharePng(title, subtitle, stats, note) {
  const cs = getComputedStyle(document.documentElement);
  const v = (n, d) => cs.getPropertyValue(n).trim() || d;
  const bg = v("--bg", "#0b0c0e");
  const card = v("--card", "#131418");
  const text = v("--text", "#eceef2");
  const muted = v("--muted", "#9aa0ae");
  const accent = v("--accent", "#ff5c1a");
  const c = document.createElement("canvas");
  c.width = 1080;
  c.height = 1350;
  const x = c.getContext("2d");
  x.fillStyle = bg;
  x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = accent;
  x.fillRect(0, 0, c.width, 10);
  x.fillStyle = muted;
  x.font = "500 30px 'Space Grotesk', sans-serif";
  x.fillText("HEALTH CONTROLLER", 70, 110);
  x.fillStyle = text;
  x.font = "600 64px 'Space Grotesk', sans-serif";
  x.fillText(title, 70, 200);
  x.fillStyle = muted;
  x.font = "400 32px 'Space Grotesk', sans-serif";
  x.fillText(subtitle, 70, 255);
  // grelha 2 colunas de números
  const cols = 2;
  const cw = (c.width - 140) / cols;
  stats.forEach((s, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const px = 70 + col * cw;
    const py = 340 + row * 220;
    x.fillStyle = card;
    x.beginPath();
    x.roundRect(px, py, cw - 30, 180, 16);
    x.fill();
    x.fillStyle = accent;
    x.font = "600 58px 'IBM Plex Mono', monospace";
    x.fillText(s.value, px + 26, py + 82);
    x.fillStyle = muted;
    x.font = "400 27px 'Space Grotesk', sans-serif";
    x.fillText(s.label, px + 26, py + 132);
  });
  if (note) {
    x.fillStyle = muted;
    x.font = "400 28px 'Space Grotesk', sans-serif";
    x.fillText(note, 70, c.height - 70);
  }
  c.toBlob((b) => {
    if (!b) return;
    const u = URL.createObjectURL(b);
    const a = document.createElement("a");
    a.href = u;
    a.download = "healthcontroller-resumo.png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 4000);
  }, "image/png");
}

/* export .ics do plano Treinus + provas-alvo */
export async function exportPlanIcs() {
  const [planned, races] = await Promise.all([
    api.listPlannedWorkouts(),
    api.listRaceTargets(),
  ]);
  const esc = (s) =>
    String(s || "").replace(/\\/g, "\\\\").replace(/,/g, "\\,").replace(/;/g, "\\;");
  const dt = (d) => String(d).replaceAll("-", "") + "T090000";
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//HealthController//PT"];
  for (const p of planned || []) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:hc-plan-${p.id}@healthcontroller`,
      `DTSTART:${dt(p.date)}`,
      `SUMMARY:${esc(`Treino: ${p.name || ""}`)}`,
      "END:VEVENT",
    );
  }
  for (const r of races || []) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:hc-race-${r.id}@healthcontroller`,
      `DTSTART:${dt(r.race_date)}`,
      `SUMMARY:${esc(`Prova: ${r.name || ""} (${r.distance_km} km)`)}`,
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  const blob = new Blob([lines.join("\r\n")], { type: "text/calendar" });
  const u = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = u;
  a.download = "healthcontroller-plano.ics";
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 4000);
}

/* resumo da semana (7d) ou do mês corrente, com destaques e sugestão */
export function PeriodSummary({ kind }) {
  const [data, setData] = useState(null);

  const range = useMemo(() => {
    const end = dateKey(new Date());
    if (kind === "week") return { start: addDays(end, -6), end, label: "Últimos 7 dias" };
    const now = new Date();
    return {
      start: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`,
      end,
      label: `Mês de ${now.toLocaleDateString("pt-PT", { month: "long" })}`,
    };
  }, [kind]);

  useEffect(() => {
    let alive = true;
    setData(null);
    (async () => {
      const tlStart = addDays(range.start, -45); // CTL no início do período
      const [acts, tload, daily, planned, checkins] = await Promise.all([
        api.listGarminActivities(range.start, range.end),
        api.listTrainingLoad(tlStart, range.end),
        api.listGarminDaily(range.start, range.end),
        api.listPlannedWorkouts(),
        api.listCheckins ? api.listCheckins(range.start, range.end) : [],
      ]);
      if (!alive) return;
      const runs = (acts || []).filter((a) => RUN_TYPES.has(a.type));
      const km = +runs.reduce((s, a) => s + (a.distance_km || 0), 0).toFixed(1);
      const time = (acts || []).reduce((s, a) => s + (a.duration_s || 0), 0);
      const kcal = Math.round((acts || []).reduce((s, a) => s + (a.kcal || 0), 0));
      const tss = Math.round((tload || []).filter((r) => r.date >= range.start).reduce((s, r) => s + (r.tss || 0), 0));
      const ctlFirst = (tload || []).find((r) => r.date >= range.start)?.ctl;
      const ctlLast = (tload || []).filter((r) => r.date <= range.end).pop()?.ctl;
      const ready = (tload || []).filter((r) => r.date >= range.start && r.readiness != null).map((r) => r.readiness);
      const readinessAvg = ready.length ? Math.round(ready.reduce((a, b) => a + b, 0) / ready.length) : null;
      const sleeps = (daily || []).filter((d) => d.sleep_hours).map((d) => d.sleep_hours);
      const sleepAvg = sleeps.length ? +(sleeps.reduce((a, b) => a + b, 0) / sleeps.length).toFixed(1) : null;
      const hrvs = (daily || []).filter((d) => d.hrv).map((d) => d.hrv);
      const hrvAvg = hrvs.length ? Math.round(hrvs.reduce((a, b) => a + b, 0) / hrvs.length) : null;
      const band = (tload || []).filter((r) => r.date <= range.end && r.hrv_base_avg).pop();
      // plano cumprido no período
      const inRange = (planned || []).filter((p) => String(p.date) >= range.start && String(p.date) <= range.end);
      const idx = new Map();
      for (const a of acts || []) {
        const d = String(a.start).slice(0, 10);
        if (!idx.has(d)) idx.set(d, []);
        idx.get(d).push(a);
      }
      const done = inRange.filter((p) => {
        const list = idx.get(String(p.date)) || [];
        return list.some((a) => RUN_TYPES.has(a.type) || a.type === "strength" || a.type === "gym");
      }).length;
      // plano por bloco (tipo do treino planeado) — só faz sentido no mês
      const blockOf = (p) => {
        const t = planType(p.name || "");
        return RUN_TYPES.has(t) ? "corrida" : t === "strength_training" || t === "gym" ? "força" : "outro";
      };
      const byBlock = {};
      for (const p of inRange) {
        const b = blockOf(p);
        const list = idx.get(String(p.date)) || [];
        const ok = list.some((a) => RUN_TYPES.has(a.type) || a.type === "strength" || a.type === "gym");
        byBlock[b] = byBlock[b] || { total: 0, done: 0 };
        byBlock[b].total += 1;
        if (ok) byBlock[b].done += 1;
      }
      const planByBlock = Object.entries(byBlock)
        .map(([b, v]) => `${b} ${v.total ? Math.round((v.done / v.total) * 100) : 0}%`)
        .join(" · ");
      // dias perfeitos: prontidão >=80 + treino desse dia + check-in 5
      const moodByDate = Object.fromEntries((checkins || []).map((c) => [c.date, c.mood]));
      const readyByDate = Object.fromEntries((tload || []).map((r) => [r.date, r.readiness]));
      let perfect = 0;
      for (const d of Object.keys(idx)) {
        if (d < range.start || d > range.end) continue;
        if ((readyByDate[d] ?? 0) >= 80 && moodByDate[d] === 5) perfect += 1;
      }
      const biggest = [...(acts || [])].sort((a, b) => (b.tss || 0) - (a.tss || 0))[0];
      // sugestão simples a partir dos dados
      let note = null;
      const wk = (tload || []).filter((r) => r.date >= addDays(range.end, -6));
      const wkTss = wk.reduce((s, r) => s + (r.tss || 0), 0);
      const prev5 = [];
      for (let w = 1; w <= 5; w++) {
        let s = 0;
        for (let i = 0; i < 7; i++) {
          const r = (tload || []).find((x) => x.date === addDays(range.end, -(w * 7 + i)));
          s += r?.tss || 0;
        }
        prev5.push(s);
      }
      const prevAvg = prev5.length ? prev5.reduce((a, b) => a + b, 0) / prev5.length : 0;
      if (prevAvg > 0 && wkTss > prevAvg * 1.15)
        note = "Carga acima da média recente — a próxima semana pode ser mais leve.";
      else if (readinessAvg != null && readinessAvg < 50)
        note = "Prontidão média baixa — prioriza recuperação.";
      else note = "Semana dentro do esperado — manter o plano.";
      setData({
        acts: acts || [], km, time, kcal, tss, ctlFirst, ctlLast, readinessAvg, sleepAvg,
        hrvAvg, hrvBand: band ? Math.round(band.hrv_base_avg) : null,
        planDone: done, planTotal: inRange.length, biggest, note, wkTss: Math.round(wkTss),
        planByBlock, perfect,
      });
    })();
    return () => {
      alive = false;
    };
  }, [range.start, range.end]);

  const stats = data
    ? [
        { label: "Km (corrida)", value: data.km.toLocaleString("pt-PT") },
        { label: "Sessões", value: String(data.acts.length) },
        { label: "Tempo", value: fmtBigDur(data.time) },
        { label: "Kcal", value: data.kcal.toLocaleString("pt-PT") },
        { label: "TSS total", value: data.tss.toLocaleString("pt-PT") },
        { label: "CTL fim", value: data.ctlLast != null ? Math.round(data.ctlLast) : "—" },
        { label: "Prontidão média", value: data.readinessAvg != null ? `${data.readinessAvg}/100` : "—" },
        { label: "Sono médio", value: data.sleepAvg != null ? `${data.sleepAvg}h` : "—" },
        { label: "HRV médio", value: data.hrvAvg != null ? `${data.hrvAvg} ms` : "—" },
        { label: "Plano cumprido", value: data.planTotal ? `${data.planDone}/${data.planTotal}` : "—" },
        ...(kind === "week" ? [{ label: "Dias perfeitos", value: `${data.perfect} (prontidão≥80 + check-in 5)` }] : []),
        ...(kind === "month" && data.planByBlock ? [{ label: "Plano por bloco", value: data.planByBlock }] : []),
      ]
    : [];

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold" style={{ color: C.text }}>
          Resumo · {range.label}
        </h3>
        <button
          disabled={!data}
          onClick={() =>
            sharePng(
              kind === "week" ? "Resumo semanal" : "Resumo mensal",
              `${fmtDate(range.start)} – ${fmtDate(range.end)}`,
              stats,
              data?.note,
            )
          }
          className="rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50"
          style={{ background: C.teal, color: C.accentInk }}
        >
          Partilhar imagem
        </button>
      </div>
      {!data ? (
        <p className="py-6 text-xs" style={{ color: C.muted }}>a carregar…</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {stats.map((s) => (
              <div key={s.label} className="rounded-xl p-3" style={{ background: C.glassStrong, border: `1px solid ${C.hair}` }}>
                <div className="micro">{s.label}</div>
                <div className="numeral mt-1" style={{ fontSize: 22 }}>
                  {s.value}
                </div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[12px]" style={{ color: C.muted }}>
            {data.biggest && (
              <>Maior carga: {Math.round(data.biggest.tss || 0)} TSS ({fmtDate(data.biggest.start)}) · </>
            )}
            {data.hrvBand ? `HRV base 60d ${data.hrvBand} ms · ` : ""}
            {data.note}
          </p>
        </>
      )}
    </Card>
  );
}

/* ---- Best efforts: curva tempo -> distância (recordes) ---- */
import { Line, LineChart, XAxis as SXAxis, YAxis as SYAxis, CartesianGrid as SGrid, Tooltip as STooltip, ResponsiveContainer as SResp } from "recharts";
import { axisProps as sAxisProps, tooltipStyle as sTooltip } from "../theme.js";

const DUR_LABELS = { 30: "30s", 60: "1min", 120: "2min", 300: "5min", 600: "10min", 1200: "20min", 1800: "30min", 3600: "1h", 7200: "2h" };

export function BestEffortsView({ onOpenActivity }) {
  const [rows, setRows] = useState(null);

  useEffect(() => {
    api.listBestEfforts().then(setRows);
  }, []);

  const points = useMemo(
    () =>
      (rows || [])
        .map((r) => ({ seconds: r.seconds, km: +(r.dist_m / 1000).toFixed(2) }))
        .sort((a, b) => a.seconds - b.seconds),
    [rows],
  );

  return (
    <Card className="p-4">
      <h3 className="text-[13px] font-semibold" style={{ color: C.text }}>
        Best efforts — melhor distância por duração
      </h3>
      {!rows ? (
        <p className="py-6 text-xs" style={{ color: C.muted }}>a carregar…</p>
      ) : (
        <>
          <div className="mt-3">
            <SResp width="100%" height={260}>
              <LineChart data={points} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
                <SGrid stroke={C.gridLine} vertical={false} />
                <SXAxis
                  type="number"
                  dataKey="seconds"
                  scale="log"
                  domain={[25, 8000]}
                  ticks={[30, 60, 120, 300, 600, 1200, 1800, 3600, 7200]}
                  tickFormatter={(s) => DUR_LABELS[s] || `${s}s`}
                  {...sAxisProps}
                />
                <SYAxis
                  type="number"
                  dataKey="km"
                  unit=" km"
                  {...sAxisProps}
                  width={44}
                />
                <STooltip
                  contentStyle={sTooltip}
                  formatter={(v) => [`${(+v).toFixed(2)} km`, "melhor"]}
                  labelFormatter={(s) => DUR_LABELS[s] || `${s}s`}
                />
                <Line type="monotone" dataKey="km" stroke={C.accent} strokeWidth={2} dot={{ r: 3, fill: C.accent }} isAnimationActive={false} />
              </LineChart>
            </SResp>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr>
                  <th className="micro px-1 pb-1.5 text-left font-medium">Duração</th>
                  <th className="micro px-1 pb-1.5 text-right font-medium">Distância</th>
                  <th className="micro px-1 pb-1.5 text-right font-medium">Ritmo</th>
                  <th className="micro px-1 pb-1.5 text-right font-medium">Data</th>
                </tr>
              </thead>
              <tbody>
                {(rows || []).map((r) => (
                  <tr key={r.seconds} style={{ borderTop: `1px solid ${C.border}` }}>
                    <td className="px-1 py-2" style={{ color: C.text }}>{DUR_LABELS[r.seconds] || `${r.seconds}s`}</td>
                    <td className="px-1 py-2 text-right" style={{ color: C.muted, fontVariantNumeric: "tabular-nums" }}>
                      {r.dist_m >= 1000 ? `${(r.dist_m / 1000).toFixed(2)} km` : `${Math.round(r.dist_m)} m`}
                    </td>
                    <td className="px-1 py-2 text-right" style={{ color: C.muted, fontVariantNumeric: "tabular-nums" }}>
                      {fmtPaceSafe(r.dist_m / r.seconds)}
                    </td>
                    <td className="px-1 py-2 text-right" style={{ color: C.muted }}>
                      <button
                        className="underline-offset-2 hover:underline"
                        onClick={async () => {
                          const act = await api.getActivity(r.source, String(r.source_key));
                          if (act) onOpenActivity(act);
                        }}
                      >
                        {fmtDate(r.date)}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  );
}

const fmtPaceSafe = (ms) => {
  if (!ms || ms <= 0) return "—";
  const tot = Math.round(1000 / ms);
  return `${Math.floor(tot / 60)}:${String(tot % 60).padStart(2, "0")}`;
};

/* ---- Rotas recorrentes: detetadas no sync (>=3 repetições, grelha ~200m).
   Lista de rotas + ao clicar, mini-mapa do traçado e efforts (data, duração,
   pace) nessa rota. ---- */
function RouteThumbMap({ polyline }) {
  const ref = useRef(null);

  useEffect(() => {
    if (!ref.current || !polyline?.length) return;
    const map = L.map(ref.current, { attributionControl: false, zoomControl: false });
    const tiles = mapTiles();
    L.tileLayer(tiles.base, { maxZoom: 16 }).addTo(map);
    L.tileLayer(tiles.reference, { maxZoom: 16 }).addTo(map);
    L.polyline(polyline, { color: C.route, weight: 7, opacity: 0.18, interactive: false }).addTo(map);
    const line = L.polyline(polyline, { color: C.route, weight: 2.5, opacity: 0.95 }).addTo(map);
    L.circleMarker(polyline[0], { radius: 4, color: C.green, fillColor: C.green, fillOpacity: 1 }).addTo(map);
    map.fitBounds(line.getBounds(), { padding: [10, 10] });
    return () => map.remove();
  }, [polyline]);

  return (
    <div
      ref={ref}
      style={{ height: 180, borderRadius: "var(--radius-sm)", border: `1px solid ${C.hair}` }}
      aria-label="Mapa da rota"
    />
  );
}

export function RoutesView({ onOpenActivity }) {
  const [routes, setRoutes] = useState(null);
  const [sel, setSel] = useState(null); // rota selecionada
  const [efforts, setEfforts] = useState(null);

  useEffect(() => {
    let alive = true;
    api.listRoutes().then((r) => {
      if (!alive) return;
      setRoutes(r || []);
      if (r && r.length) setSel(r[0]);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!sel) {
      setEfforts(null);
      return;
    }
    let alive = true;
    setEfforts(null);
    api.listRouteActivities(sel.id).then((e) => {
      if (alive) setEfforts(e || []);
    });
    return () => {
      alive = false;
    };
  }, [sel]);

  const bestPace = sel && sel.best_s && sel.dist_bucket_km
    ? fmtPace((sel.dist_bucket_km * 1000) / sel.best_s)
    : null;

  return (
    <Card>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold" style={{ color: C.text }}>
          Rotas recorrentes
        </h3>
        <Micro>{routes ? `${routes.length} rotas detetadas (≥3 repetições)` : "a carregar…"}</Micro>
      </div>

      {!routes ? (
        <Micro>a carregar rotas…</Micro>
      ) : routes.length === 0 ? (
        <Micro>Ainda sem rotas recorrentes — uma rota conta a partir da 3.ª vez que a corres.</Micro>
      ) : (
        <div className="mt-2 grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr style={{ color: C.muted }} className="text-left text-xs">
                  <th className="px-1 py-1.5 font-medium">Rota</th>
                  <th className="px-1 py-1.5 font-medium text-right">Vezes</th>
                  <th className="px-1 py-1.5 font-medium text-right">Melhor</th>
                  <th className="px-1 py-1.5 font-medium text-right">Pace</th>
                  <th className="px-1 py-1.5 font-medium text-right">Última</th>
                </tr>
              </thead>
              <tbody>
                {routes.map((r) => {
                  const active = sel && sel.id === r.id;
                  const pace =
                    r.best_s && r.dist_bucket_km
                      ? fmtPace((r.dist_bucket_km * 1000) / r.best_s)
                      : "—";
                  return (
                    <tr
                      key={r.id}
                      onClick={() => setSel(r)}
                      className="cursor-pointer border-t"
                      style={{
                        borderColor: C.hair,
                        background: active ? "color-mix(in srgb, var(--teal) 12%, transparent)" : "transparent",
                      }}
                    >
                      <td className="px-1 py-2 font-medium" style={{ color: active ? C.teal : C.text }}>
                        {r.label || `Rota ~${r.dist_bucket_km?.toFixed(1)} km`}
                      </td>
                      <td className="px-1 py-2 text-right" style={{ color: C.muted }}>
                        {r.count}x
                      </td>
                      <td className="px-1 py-2 text-right" style={{ color: C.muted, fontVariantNumeric: "tabular-nums" }}>
                        {r.best_s ? fmtDur(r.best_s) : "—"}
                      </td>
                      <td className="px-1 py-2 text-right" style={{ color: C.muted, fontVariantNumeric: "tabular-nums" }}>
                        {pace}
                      </td>
                      <td className="px-1 py-2 text-right" style={{ color: C.muted }}>
                        {r.last_date ? fmtDate(r.last_date) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div>
            {sel && (
              <>
                <div className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                  <span className="text-sm font-semibold" style={{ color: C.text }}>
                    {sel.label || `Rota ~${sel.dist_bucket_km?.toFixed(1)} km`}
                  </span>
                  <Micro>
                    {sel.count}x · melhor {sel.best_s ? fmtDur(sel.best_s) : "—"}
                    {bestPace ? ` · ${bestPace}/km` : ""}
                  </Micro>
                </div>
                {sel.polyline?.length > 1 && <RouteThumbMap polyline={sel.polyline} />}
                <div className="mt-2 max-h-56 overflow-y-auto">
                  {!efforts ? (
                    <Micro>a carregar efforts…</Micro>
                  ) : efforts.length === 0 ? (
                    <Micro>sem atividades nesta rota</Micro>
                  ) : (
                    <table className="w-full text-sm">
                      <tbody>
                        {[...efforts].reverse().map((a) => {
                          const speed =
                            a.distance_km && a.duration_s ? (a.distance_km * 1000) / a.duration_s : 0;
                          return (
                            <tr key={`${a.source}-${a.source_key}`} className="border-t" style={{ borderColor: C.hair }}>
                              <td className="px-1 py-1.5">
                                <button
                                  className="underline-offset-2 hover:underline"
                                  style={{ color: C.text }}
                                  onClick={async () => {
                                    const act = await api.getActivity(a.source, String(a.source_key));
                                    if (act) onOpenActivity(act);
                                  }}
                                >
                                  {fmtDate(a.start)}
                                </button>
                              </td>
                              <td className="px-1 py-1.5 text-right" style={{ color: C.muted, fontVariantNumeric: "tabular-nums" }}>
                                {fmtDur(a.duration_s)}
                              </td>
                              <td className="px-1 py-1.5 text-right" style={{ color: C.muted, fontVariantNumeric: "tabular-nums" }}>
                                {a.distance_km ? `${a.distance_km.toFixed(2)} km` : "—"}
                              </td>
                              <td className="px-1 py-1.5 text-right" style={{ color: C.muted, fontVariantNumeric: "tabular-nums" }}>
                                {speed > 0 ? `${fmtPace(speed)}/km` : "—"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

/* ---- Força: resumo semanal das sessões de força (activities), volume/e1RM
   por exercício (strength_sets) e carga por zona muscular (bodyLoad).
   Sem séries registadas mostra estado vazio com instrução. ---- */
import {
  Bar as SBar,
  BarChart as SBarChart,
  Legend as SLegend,
  Line as SLine,
  LineChart as SLineChart,
  XAxis as SXAxis2,
  YAxis as SYAxis2,
  CartesianGrid as SGrid2,
  Tooltip as STooltip2,
  ResponsiveContainer as SResp2,
} from "recharts";
import { ZONES, ZONE_LABEL, computeBodyLoad, zoneOfExercise } from "../lib/bodyLoad.js";

const e1rm = (w, reps) => (w && reps ? w * (1 + reps / 30) : 0);
const normEx = (s) =>
  String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

const weekStartKey = (k) => {
  const d = new Date(`${k}T12:00:00`);
  const dow = d.getDay() || 7; // 1=seg … 7=dom
  d.setDate(d.getDate() - (dow - 1));
  return dateKey(d);
};
const ZONE_FILL = (v) => (v <= 0.08 ? C.track : v < 0.4 ? C.green : v < 0.75 ? C.orange : C.red);
const EX_COLORS = [C.teal, C.orange, C.blue, C.red, C.green];

export function StrengthView({ onOpenActivity }) {
  const [data, setData] = useState(null); // { acts, sets }

  useEffect(() => {
    let alive = true;
    const end = dateKey(new Date());
    const start = addDays(end, -90);
    Promise.all([
      api.listGarminActivities(addDays(end, -83), end),
      api.listStrengthSetsAll(),
    ]).then(([acts, sets]) => {
      if (alive) setData({ acts: acts || [], sets: sets || [] });
    });
    return () => {
      alive = false;
    };
  }, []);

  const model = useMemo(() => {
    if (!data) return null;
    const strengthActs = data.acts.filter(
      (a) => a.type === "strength_training" || a.type === "gym",
    );
    // mapa key -> start para datar as séries
    const startByKey = Object.fromEntries(
      data.acts.map((a) => [`${a.source}|${a.source_key}`, String(a.start || "").slice(0, 10)]),
    );

    // resumo semanal (últimas 12 semanas, semana começa à segunda)
    const weeks = new Map();
    for (const a of strengthActs) {
      const k = weekStartKey(String(a.start).slice(0, 10));
      const w = weeks.get(k) || { key: k, sessions: 0, min: 0, tss: 0 };
      w.sessions += 1;
      w.min += Math.round((a.duration_s || 0) / 60);
      w.tss += a.tss || 0;
      weeks.set(k, w);
    }
    const weekly = [...weeks.values()]
      .sort((a, b) => (a.key < b.key ? -1 : 1))
      .slice(-12)
      .map((w) => ({ ...w, label: dayMonth(w.key) }));

    // agregação por exercício
    const byEx = new Map();
    const setsByKey = {};
    for (const s of data.sets) {
      const key = `${s.source}|${s.source_key}`;
      (setsByKey[key] = setsByKey[key] || []).push(s);
      const name = normEx(s.exercise) || "(sem nome)";
      const e = byEx.get(name) || {
        name,
        sets: 0,
        reps: 0,
        volume: 0,
        bestE1rm: 0,
        bestLoad: 0,
        zone: zoneOfExercise(s.exercise),
        last: "",
        series: [],
      };
      const vol = (s.weight_kg || 0) * (s.sets || 1) * (s.reps || 0);
      const e1 = e1rm(s.weight_kg, s.reps);
      e.sets += s.sets || 1;
      e.reps += (s.sets || 1) * (s.reps || 0);
      e.volume += vol;
      if (e1 > e.bestE1rm) e.bestE1rm = e1;
      if ((s.weight_kg || 0) > e.bestLoad) e.bestLoad = s.weight_kg;
      const d = startByKey[key] || String(s.updated_at || "").slice(0, 10);
      if (d && d > e.last) e.last = d;
      if (d && e1 > 0) e.series.push({ date: d, e1rm: +e1.toFixed(1) });
      byEx.set(name, e);
    }
    const exercises = [...byEx.values()]
      .sort((a, b) => b.volume - a.volume || b.sets - a.sets)
      .map((e) => ({ ...e, series: e.series.sort((a, b) => (a.date < b.date ? -1 : 1)) }));

    // progressão de e1RM dos top 5 por volume — um ponto por data, por exercício
    const top = exercises.slice(0, 5);
    const dateSet = new Set();
    top.forEach((e) => e.series.forEach((p) => dateSet.add(p.date)));
    const dates = [...dateSet].sort();
    const e1rmPoints = dates.map((d) => {
      const row = { date: d, label: dayMonth(d) };
      for (const e of top) {
        const pts = e.series.filter((p) => p.date <= d);
        row[e.name] = pts.length ? Math.max(...pts.map((p) => p.e1rm)) : null;
      }
      return row;
    });

    // carga por zona nos últimos 7 dias (todas as atividades + séries)
    const end = dateKey(new Date());
    const acts7 = data.acts.filter((a) => String(a.start).slice(0, 10) >= addDays(end, -6));
    const { zones } = computeBodyLoad(acts7, setsByKey);
    const zoneRows = ZONES.map((z) => ({ zone: z, v: zones[z] || 0 }))
      .filter((r) => r.v > 0.02)
      .sort((a, b) => b.v - a.v);

    const totals = {
      sessions: strengthActs.length,
      min: Math.round(strengthActs.reduce((x, a) => x + (a.duration_s || 0), 0) / 60),
      tss: Math.round(strengthActs.reduce((x, a) => x + (a.tss || 0), 0)),
      exercises: exercises.length,
      sets: data.sets.length,
    };
    return { weekly, exercises, e1rmPoints, top, zoneRows, totals, setsByKey };
  }, [data]);

  if (!model) {
    return (
      <Card className="p-4">
        <div className="h-16 animate-pulse rounded-lg" style={{ background: C.glassStrong }} />
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="p-3">
          <Micro>Sessões de força (90d)</Micro>
          <div className="mt-0.5 text-xl font-semibold tabular-nums" style={{ color: C.text }}>{model.totals.sessions}</div>
        </Card>
        <Card className="p-3">
          <Micro>Minutos (90d)</Micro>
          <div className="mt-0.5 text-xl font-semibold tabular-nums" style={{ color: C.text }}>{model.totals.min}</div>
        </Card>
        <Card className="p-3">
          <Micro>TSS de força (90d)</Micro>
          <div className="mt-0.5 text-xl font-semibold tabular-nums" style={{ color: C.text }}>{model.totals.tss}</div>
        </Card>
        <Card className="p-3">
          <Micro>Séries registadas</Micro>
          <div className="mt-0.5 text-xl font-semibold tabular-nums" style={{ color: C.text }}>{model.totals.sets}</div>
        </Card>
      </div>

      <Card className="p-4">
        <h3 className="text-[13px] font-semibold" style={{ color: C.text }}>
          Força por semana (últimas 12 semanas)
        </h3>
        {model.weekly.length === 0 ? (
          <p className="py-6 text-xs" style={{ color: C.muted }}>Sem treinos de força nos últimos 90 dias.</p>
        ) : (
          <div className="mt-3">
            <SResp2 width="100%" height={220}>
              <SBarChart data={model.weekly} margin={{ top: 6, right: 8, bottom: 0, left: 0 }} barCategoryGap="28%">
                <SGrid2 stroke={C.gridLine} vertical={false} />
                <SXAxis2 dataKey="label" {...sAxisProps} />
                <SYAxis2 {...sAxisProps} width={36} />
                <STooltip2
                  contentStyle={sTooltip}
                  formatter={(v, name) => [
                    name === "tss" ? `${Math.round(v)} TSS` : `${Math.round(v)}`,
                    name === "tss" ? "TSS" : "sessões",
                  ]}
                />
                <SBar dataKey="sessions" fill={C.teal} radius={[4, 4, 0, 0]} name="sessões" isAnimationActive={false} />
              </SBarChart>
            </SResp2>
          </div>
        )}
      </Card>

      <Card className="p-4">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-[13px] font-semibold" style={{ color: C.text }}>
            Carga por zona muscular (7d)
          </h3>
          <Micro>estimativa — tipo de treino + séries registadas</Micro>
        </div>
        {model.zoneRows.length === 0 ? (
          <p className="py-6 text-xs" style={{ color: C.muted }}>Sem carga classificada nos últimos 7 dias.</p>
        ) : (
          <div className="mt-3 space-y-1.5">
            {model.zoneRows.map((r) => (
              <div key={r.zone} className="flex items-center gap-2">
                <span className="w-20 shrink-0 text-xs" style={{ color: C.muted }}>{ZONE_LABEL[r.zone]}</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full" style={{ background: C.track }}>
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${Math.max(4, r.v * 100)}%`, background: ZONE_FILL(r.v) }}
                  />
                </div>
                <span className="w-8 text-right text-xs tabular-nums" style={{ color: C.text }}>
                  {Math.round(r.v * 100)}%
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="p-4">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-[13px] font-semibold" style={{ color: C.text }}>
            Exercícios — volume e e1RM
          </h3>
          <Micro>e1RM = peso × (1 + reps/30) — fórmula de Epley</Micro>
        </div>
        {model.exercises.length === 0 ? (
          <p className="py-6 text-xs" style={{ color: C.muted }}>
            Ainda sem séries registadas — abre o detalhe de um treino de força e regista os exercícios
            (nome, séries, reps, peso) para ver volume, e1RM e progressão aqui.
          </p>
        ) : (
          <>
            {model.e1rmPoints.length > 1 && (
              <div className="mt-3">
                <SResp2 width="100%" height={240}>
                  <SLineChart data={model.e1rmPoints} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
                    <SGrid2 stroke={C.gridLine} vertical={false} />
                    <SXAxis2 dataKey="label" {...sAxisProps} />
                    <SYAxis2 {...sAxisProps} width={40} unit=" kg" domain={["auto", "auto"]} />
                    <STooltip2 contentStyle={sTooltip} formatter={(v) => [`${v} kg`, "e1RM"]} />
                    <SLegend wrapperStyle={{ fontSize: 11 }} />
                    {model.top.map((e, i) => (
                      <SLine
                        key={e.name}
                        type="monotone"
                        dataKey={e.name}
                        stroke={EX_COLORS[i % EX_COLORS.length]}
                        strokeWidth={2}
                        dot={false}
                        connectNulls
                        isAnimationActive={false}
                      />
                    ))}
                  </SLineChart>
                </SResp2>
              </div>
            )}
            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr>
                    <th className="micro px-1 pb-1.5 text-left font-medium">Exercício</th>
                    <th className="micro px-1 pb-1.5 text-left font-medium">Zona</th>
                    <th className="micro px-1 pb-1.5 text-right font-medium">Séries</th>
                    <th className="micro px-1 pb-1.5 text-right font-medium">Volume</th>
                    <th className="micro px-1 pb-1.5 text-right font-medium">Melhor carga</th>
                    <th className="micro px-1 pb-1.5 text-right font-medium">e1RM</th>
                    <th className="micro px-1 pb-1.5 text-right font-medium">Última vez</th>
                  </tr>
                </thead>
                <tbody>
                  {model.exercises.map((e) => (
                    <tr key={e.name} style={{ borderTop: `1px solid ${C.border}` }}>
                      <td className="px-1 py-2 capitalize" style={{ color: C.text }}>{e.name}</td>
                      <td className="px-1 py-2" style={{ color: C.muted }}>{e.zone ? ZONE_LABEL[e.zone] : "—"}</td>
                      <td className="px-1 py-2 text-right tabular-nums" style={{ color: C.muted }}>{e.sets}</td>
                      <td className="px-1 py-2 text-right tabular-nums" style={{ color: C.muted }}>
                        {e.volume > 0 ? `${Math.round(e.volume)} kg` : `${e.reps} reps`}
                      </td>
                      <td className="px-1 py-2 text-right tabular-nums" style={{ color: C.muted }}>
                        {e.bestLoad > 0 ? `${e.bestLoad} kg` : "—"}
                      </td>
                      <td className="px-1 py-2 text-right font-semibold tabular-nums" style={{ color: C.teal }}>
                        {e.bestE1rm > 0 ? `${e.bestE1rm.toFixed(1)} kg` : "—"}
                      </td>
                      <td className="px-1 py-2 text-right" style={{ color: C.muted }}>
                        {e.last ? fmtDate(e.last) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}

/* ---- Correlações automáticas (90d): Pearson r entre métricas diárias
   (sono, HRV, FC repouso, TSS) e o pace das corridas do dia. Só cliente.
   Mostra as 5 mais fortes com n suficiente. ---- */
function pearson(xs, ys) {
  const n = xs.length;
  if (n < 2) return { r: 0, n };
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx, dy = ys[i] - my;
    sxy += dx * dy; sxx += dx * dx; syy += dy * dy;
  }
  const den = Math.sqrt(sxx * syy);
  return { r: den ? sxy / den : 0, n };
}

const CORR_METRICS = {
  sleep: { label: "Sono", unit: "h" },
  hrv: { label: "HRV", unit: "ms" },
  resting_hr: { label: "FC repouso", unit: "bpm" },
  tss: { label: "TSS", unit: "" },
  pace: { label: "Pace médio", unit: "/km" },
};

export function CorrelationsCard({ refreshKey }) {
  const [rows, setRows] = useState(null);

  useEffect(() => {
    let alive = true;
    const end = dateKey(new Date());
    const start = addDays(end, -90);
    Promise.all([
      api.listGarminDaily(start, end),
      api.listTrainingLoad(start, end),
      api.listGarminActivities(start, end),
    ]).then(([daily, tl, acts]) => {
      if (!alive) return;
      const byDate = {};
      for (const d of daily || []) {
        byDate[d.date] = { sleep: d.sleep_hours, hrv: d.hrv, resting_hr: d.resting_hr };
      }
      for (const t of tl || []) {
        if (!byDate[t.date]) byDate[t.date] = {};
        byDate[t.date].tss = t.tss;
      }
      for (const a of acts || []) {
        const k = String(a.start || "").slice(0, 10);
        if (!k || !byDate[k]) continue;
        if (a.type === "running" || a.type === "treadmill_running") {
          if (a.distance_km > 1 && a.duration_s > 60) {
            const pace = a.duration_s / a.distance_km; // s/km
            const cur = byDate[k]._paces || [];
            cur.push(pace);
            byDate[k]._paces = cur;
          }
        }
      }
      const days = Object.entries(byDate)
        .filter(([, v]) => v.sleep || v.hrv || v.resting_hr || v.tss || (v._paces && v._paces.length))
        .map(([date, v]) => ({
          date,
          sleep: v.sleep ?? null,
          hrv: v.hrv ?? null,
          resting_hr: v.resting_hr ?? null,
          tss: v.tss ?? null,
          pace: v._paces?.length ? v._paces.reduce((a, b) => a + b, 0) / v._paces.length : null,
        }));

      const pairs = [
        ["sleep", "hrv"],
        ["sleep", "resting_hr"],
        ["hrv", "resting_hr"],
        ["tss", "sleep"],
        ["hrv", "pace"],
        ["sleep", "pace"],
        ["tss", "hrv"],
      ];
      const out = [];
      for (const [a, b] of pairs) {
        const xs = [], ys = [];
        for (const d of days) {
          if (d[a] != null && d[b] != null && isFinite(d[a]) && isFinite(d[b])) {
            xs.push(d[a]);
            ys.push(d[b]);
          }
        }
        const { r, n } = pearson(xs, ys);
        if (n >= 14 && Math.abs(r) >= 0.25) out.push({ a, b, r, n });
      }
      out.sort((p, q) => Math.abs(q.r) - Math.abs(p.r));
      setRows(out.slice(0, 5));
    });
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  const rColor = (r) => (Math.abs(r) < 0.4 ? C.orange : Math.abs(r) < 0.6 ? C.teal : C.green);

  return (
    <Card className="p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-[13px] font-semibold" style={{ color: C.text }}>
          Correlações (90d)
        </h3>
        <Micro>Pearson r, n≥14</Micro>
      </div>
      {rows === null ? (
        <div className="mt-2 h-16 animate-pulse rounded-lg" style={{ background: C.glassStrong }} />
      ) : rows.length === 0 ? (
        <p className="py-4 text-xs" style={{ color: C.muted }}>
          Sem correlações fortes nos últimos 90 dias (precisa de ≥14 dias com ambos os dados).
        </p>
      ) : (
        <div className="mt-2 space-y-2">
          {rows.map((c) => (
            <div key={`${c.a}-${c.b}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs" style={{ color: C.text }}>
                  {CORR_METRICS[c.a].label} × {CORR_METRICS[c.b].label}
                </span>
                <span
                  className="rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums"
                  style={{
                    color: rColor(c.r),
                    background: "color-mix(in srgb, currentColor 12%, transparent)",
                  }}
                >
                  r = {c.r > 0 ? "+" : ""}{c.r.toFixed(2)}
                </span>
              </div>
              <p className="text-[11px]" style={{ color: C.muted }}>
                mais {CORR_METRICS[c.a].label.toLowerCase()} ↔ {CORR_METRICS[c.b].label.toLowerCase()}{" "}
                {c.r > 0 ? "mais alto" : "mais baixo"} · n={c.n}
              </p>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

/* ---- Insight diário (LLM): uma frase de hoje gerada pela edge function
   daily-insight. Se ainda não existe para hoje, botão para gerar. ---- */
export function InsightCard({ refreshKey }) {
  const [ins, setIns] = useState(null); // null = a carregar
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState(false);

  useEffect(() => {
    let alive = true;
    setIns(null);
    setErro(false);
    api.getInsight(dateKey(new Date())).then((r) => {
      if (alive) setIns(r || false); // false = não existe
    });
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  const gerar = async () => {
    setBusy(true);
    setErro(false);
    const r = await api.generateInsight();
    setBusy(false);
    if (r?.text) setIns(r);
    else setErro(true); // edge function daily-insight em falta/com erro
  };

  if (ins === null) return <div className="h-10 animate-pulse rounded-xl" style={{ background: C.glassStrong }} />;
  if (!ins) {
    return (
      <Card className="flex items-center justify-between gap-3 p-3">
        <div className="min-w-0">
          <Micro>Sem insight para hoje — gera um resumo do dia com o treinador.</Micro>
          {erro && (
            <p className="mt-1 text-[11px]" style={{ color: C.orange }}>
              Não consegui gerar agora — a função daily-insight pode não estar ativa. Tenta de novo dentro de minutos.
            </p>
          )}
        </div>
        <button
          onClick={gerar}
          disabled={busy}
          className="shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
          style={{ background: C.teal, color: C.accentInk }}
        >
          {busy ? "a gerar…" : "Gerar insight"}
        </button>
      </Card>
    );
  }
  return (
    <Card className="p-3">
      <div className="flex items-baseline justify-between gap-2">
        <Micro>insight de hoje · {dayMonth(ins.date)}</Micro>
        <button
          onClick={gerar}
          disabled={busy}
          className="shrink-0 text-[11px] underline-offset-2 hover:underline disabled:opacity-50"
          style={{ color: C.muted }}
        >
          {busy ? "a gerar…" : "atualizar"}
        </button>
      </div>
      <p className="mt-1 text-[13px] leading-snug" style={{ color: C.text }}>
        {ins.text}
      </p>
    </Card>
  );
}

/* ---- Lembretes in-app (sem push): deteta vazios em activity_notes (RPE),
   body_metrics (pesagem) e hidratação do dia. Só mostra o que falta. ---- */
const WATER_GOAL = 3000;

export function RemindersCard({ refreshKey }) {
  const [items, setItems] = useState(null);

  useEffect(() => {
    let alive = true;
    const today = dateKey(new Date());
    (async () => {
      const out = [];
      const [acts, body, hyd] = await Promise.all([
        api.listGarminActivities(addDays(today, -3), today),
        api.listBody(),
        api.listHydration(today),
      ]);
      const last = (acts || []).find((a) => a.duration_s > 300);
      if (last) {
        const n = await api.getActivityNote(last.source, String(last.source_key));
        if (!n?.rpe) out.push(`Regista o RPE do treino de ${dayMonth(String(last.start).slice(0, 10))} (${last.name || TYPE_LABEL[last.type] || "treino"}).`);
      }
      const lastBody = (body || []).filter((b) => b.date).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
      if (!lastBody || addDays(today, -7) > lastBody.date) {
        const dias = lastBody ? Math.round((new Date(today) - new Date(lastBody.date + "T12:00:00")) / 86400000) : null;
        out.push(dias ? `Última pesagem há ${dias} dias — vai pesar-te.` : "Ainda sem pesagem — adiciona a primeira no separador Corpo.");
      }
      const todayMl = (hyd || []).filter((h) => h.date === today).reduce((s, h) => s + (h.ml || 0), 0);
      if (todayMl < WATER_GOAL) out.push(`Hidratação abaixo da meta: ${(todayMl / 1000).toFixed(1)}L de ${(WATER_GOAL / 1000).toFixed(1)}L.`);
      if (alive) setItems(out);
    })();
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  if (items === null) return null;
  if (items.length === 0) return null; // sem lembretes = sem card
  return (
    <Card className="p-4">
      <h3 className="text-[13px] font-semibold" style={{ color: C.text }}>
        Lembretes
      </h3>
      <ul className="mt-2 space-y-1.5">
        {items.map((t) => (
          <li key={t} className="flex gap-2 text-xs" style={{ color: C.text }}>
            <span style={{ color: C.orange }}>·</span>
            <span>{t}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
