import React, { useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Card,
  Chip,
  DataTable,
  Micro,
  Modal,
  ProgressTrack,
  SectionHead,
  Skeleton,
  Tile,
} from "./ui.jsx";
import { C, axisProps, tooltipStyle, fmtTime, tickInterval } from "../theme.js";
import { api } from "../lib/api.js";
import { addDays, dateKey, dayMonth } from "../lib/garmin.js";
import MetricDetail from "./MetricDetail.jsx";
import {
  RaceCountdownCard,
  WeeklyLoadCard,
  MapThumbCard,
  BodyLoadCard,
} from "./BentoCards.jsx";
import PlanCalendar from "./PlanCalendar.jsx";

/* métricas detalháveis: key = coluna em daily */
const fmtSleep = (h) => {
  const m = Math.round(h * 60);
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
};
const METRICS = {
  steps: { key: "steps", title: "Passos", unit: "passos", color: C.blue },
  activeCalories: { key: "active_kcal", title: "Calorias ativas", unit: "kcal", color: C.orange },
  sleepHours: { key: "sleep_hours", title: "Sono", unit: "horas", color: C.purple, decimals: true },
  hrv: { key: "hrv", title: "HRV noite", unit: "ms", color: C.teal },
  restingHr: { key: "resting_hr", title: "FC repouso", unit: "bpm", color: C.red },
  sleepScore: { key: "sleep_score", title: "Pontuação do sono", unit: "0-100", color: C.blue },
  spo2: { key: "spo2_avg", title: "SpO₂", unit: "%", color: C.green, decimals: true },
  bodyResources: { key: "body_resources", title: "Recursos corporais", unit: "0-100", color: C.teal },
};

/* estágios de sono (minutos) — ordem do mais profundo ao acordado */
const SLEEP_STAGES = [
  { key: "deepMin", label: "profundo", color: C.blue },
  { key: "lightMin", label: "leve", color: C.teal },
  { key: "remMin", label: "REM", color: C.purple },
  { key: "awakeMin", label: "acordado", color: C.orange },
];

const fmtMinutes = (m) =>
  `${Math.floor(m / 60)}h${String(Math.round(m) % 60).padStart(2, "0")}`;

/* barra empilhada dos estágios + score/eficiência da última noite */
function SleepStages({ day }) {
  const stages = SLEEP_STAGES.map((s) => ({ ...s, min: day[s.key] || 0 }));
  const total = stages.reduce((s, x) => s + x.min, 0);
  if (!total) return null;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <Micro>estágios · {fmtMinutes(total)}</Micro>
        <span className="text-[11px]" style={{ color: C.muted }}>
          {day.sleepScore ? (
            <>
              pontuação <b style={{ color: C.text }}>{Math.round(day.sleepScore)}</b>
            </>
          ) : null}
          {day.sleepEfficiency ? ` · eficiência ${Math.round(day.sleepEfficiency)}%` : ""}
        </span>
      </div>
      <div
        className="mt-1.5 flex h-1.5 overflow-hidden rounded-full"
        style={{ background: C.track }}
        role="img"
        aria-label={stages.map((s) => `${s.label} ${fmtMinutes(s.min)}`).join(", ")}
      >
        {stages
          .filter((s) => s.min > 0)
          .map((s) => (
            <div
              key={s.key}
              style={{ width: `${(s.min / total) * 100}%`, background: s.color }}
              title={`${s.label}: ${fmtMinutes(s.min)}`}
            />
          ))}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
        {stages
          .filter((s) => s.min > 0)
          .map((s) => (
            <span key={s.key} className="flex items-center gap-1 text-[11px]" style={{ color: C.muted }}>
              <span
                className="inline-block h-1.5 w-1.5 rounded-full"
                style={{ background: s.color }}
              />
              {s.label} {fmtMinutes(s.min)}
            </span>
          ))}
      </div>
    </div>
  );
}
import { TYPE_LABEL, TYPE_COLOR, fmtDate, fmtKcal } from "../lib/garmin.js";

export default function OverviewTab({ meals, refreshKey, onOpenTraining }) {
  const [daily, setDaily] = useState(null);
  const [recent, setRecent] = useState([]);
  const [detail, setDetail] = useState(null);
  const [tload, setTload] = useState([]);
  const [planned, setPlanned] = useState([]);
  const [goal, setGoal] = useState(null);
  const [goalInput, setGoalInput] = useState("");

  /* dados "ao vivo": carregar + refrescar a cada 60s e quando o
     separador volta a ficar visível (o sync do Mac corre à hora) */
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const today = new Date();
      const start = addDays(dateKey(today), -90);
      const list = await api.listGarminDaily(start, dateKey(today));
      const mapped = list
        .filter(
          (d) =>
            d.steps || d.sleep_hours || d.hrv || d.vo2max || d.spo2_avg || d.body_resources,
        )
        .map((d) => ({
          label: dayMonth(d.date),
          date: d.date,
          steps: d.steps,
          activeCalories: d.active_kcal,
          sleepHours: d.sleep_hours,
          restingHr: d.resting_hr,
          hrv: d.hrv,
          vo2max: d.vo2max,
          intenseMin: d.intense_min,
          caloriesBurned: d.total_kcal,
          sleepScore: d.sleep_score,
          sleepEfficiency: d.sleep_efficiency,
          deepMin: d.deep_min,
          lightMin: d.light_min,
          remMin: d.rem_min,
          awakeMin: d.awake_min,
          spo2: d.spo2_avg,
          bodyResources: d.body_resources,
        }));
      if (!alive) return;
      setDaily(mapped.slice(-14));
      const acts = await api.listGarminActivities();
      if (alive) setRecent(acts.slice(0, 6));
      // camada analítica (readiness/CTL/TSB/predições) + plano Treinus
      const tl = await api.listTrainingLoad(addDays(dateKey(today), -120), dateKey(today));
      if (alive) setTload(tl);
      const pw = await api.listPlannedWorkouts();
      if (alive) setPlanned(pw);
      const g = await api.getMonthlyGoal();
      if (alive) {
        setGoal(g);
        setGoalInput(g ?? "");
      }
    };
    load();
    const interval = setInterval(load, 60_000);
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refreshKey]);

  const last = daily && daily.length ? daily[daily.length - 1] : null;
  const series = daily || [];
  // o sono de "hoje" só fica registado amanhã: o card mostra a última
  // noite completa (registo mais recente com horas de sono)
  const sleepLast = [...series].reverse().find((d) => d.sleepHours);
  const todayLoad = tload.length ? tload[tload.length - 1] : null;

  const saveGoal = async () => {
    const km = parseFloat(String(goalInput).replace(",", ".")) || 0;
    if (!km) return;
    const ok = await api.setMonthlyGoal(km);
    if (ok) setGoal(km);
  };

  const readiness = todayLoad?.readiness;
  const hrvBase = todayLoad?.hrv_base_avg ? todayLoad : null;
  const hrvColor = (() => {
    if (!last?.hrv || !hrvBase) return METRICS.hrv.color;
    if (last.hrv >= hrvBase.hrv_base_avg) return C.green;
    if (last.hrv >= hrvBase.hrv_base_min) return C.orange;
    return C.red;
  })();
  const todayPlan = planned.find((p) => p.date === dateKey(new Date()));
  const readinessMsg =
    readiness == null ? "" : readiness > 75
      ? "dia para treino forte"
      : readiness >= 50
        ? "treino moderado"
        : "prioriza recuperação";
  const readinessTone =
    readiness == null ? "neutral" : readiness > 75 ? "ok" : readiness >= 50 ? "warn" : "bad";
  const tsbState = (() => {
    const tsb = todayLoad?.tsb;
    if (tsb == null) return null;
    if (tsb > 5) return { txt: "produtivo — fresco", color: C.green };
    if (tsb > -10) return { txt: "neutro — a absorver carga", color: C.text };
    if (tsb > -30) return { txt: "fadiga acumulada", color: C.orange };
    return { txt: "overreaching — recupera", color: C.red };
  })();
  const lastVo2 = [...series].reverse().find((d) => d.vo2max);
  const prevVo2 = lastVo2
    ? series.filter((d) => d.vo2max && d.date < lastVo2.date).slice(-30)
    : [];
  const vo2Prev = prevVo2.length
    ? +(prevVo2.reduce((s, d) => s + d.vo2max, 0) / prevVo2.length).toFixed(0)
    : null;
  const prevWeek = series.slice(-7);
  const avg = (arr, key) => {
    const vals = arr.filter((d) => d[key]);
    return vals.length ? +(vals.reduce((s, d) => s + d[key], 0) / vals.length).toFixed(0) : "—";
  };
  /* série curta para as sparklines dos tiles (sem dias sem valor) */
  const spark = (key) => series.map((d) => d[key]).filter((v) => v != null);
  const readinessSeries = tload.slice(-14).map((r) => r.readiness).filter((v) => v != null);

  const kpis = [
    {
      label: "Prontidão",
      value: readiness ?? "—",
      unit: "/100",
      hint: readinessMsg,
      series: readinessSeries,
      color: readiness == null ? C.muted : readiness > 75 ? C.green : readiness >= 50 ? C.orange : C.red,
      chip: <Chip tone={readinessTone}>{readinessMsg ? readinessMsg.split(" ")[0] : "sem dados"}</Chip>,
    },
    {
      label: "Sono",
      value: sleepLast?.sleepHours ? fmtSleep(sleepLast.sleepHours) : "—",
      unit: "h",
      hint: sleepLast ? fmtDate(sleepLast.date) : "sem registo",
      series: spark("sleepHours"),
      color: C.purple,
      onClick: () => setDetail(METRICS.sleepHours),
      ariaLabel: "Ver evolução de Sono",
    },
    {
      label: "HRV noite",
      value: last?.hrv ?? "—",
      unit: "ms",
      hint: hrvBase ? `base ${Math.round(hrvBase.hrv_base_avg)} ms` : "sem base",
      series: spark("hrv"),
      color: hrvColor,
      onClick: () => setDetail(METRICS.hrv),
      ariaLabel: "Ver evolução de HRV",
    },
    {
      label: "FC repouso",
      value: last?.restingHr ?? "—",
      unit: "bpm",
      hint: last ? `média 7d ${avg(prevWeek, "restingHr")} bpm` : "",
      series: spark("restingHr"),
      color: C.red,
      onClick: () => setDetail(METRICS.restingHr),
      ariaLabel: "Ver evolução de FC de repouso",
    },
    {
      label: "Passos",
      value: last?.steps ? last.steps.toLocaleString("pt-PT") : "—",
      hint: `média 7d ${avg(prevWeek, "steps").toLocaleString("pt-PT")}`,
      series: spark("steps"),
      color: C.blue,
      onClick: () => setDetail(METRICS.steps),
      ariaLabel: "Ver evolução de Passos",
    },
    {
      label: "Calorias ativas",
      value: last?.activeCalories ? last.activeCalories.toLocaleString("pt-PT") : "—",
      unit: "kcal",
      hint: last?.caloriesBurned ? `total ${last.caloriesBurned.toLocaleString("pt-PT")} kcal` : "",
      series: spark("activeCalories"),
      color: C.orange,
      onClick: () => setDetail(METRICS.activeCalories),
      ariaLabel: "Ver evolução de Calorias ativas",
    },
    {
      label: "Pontuação do sono",
      value: last?.sleepScore ? Math.round(last.sleepScore) : "—",
      unit: "/100",
      hint: last?.sleepEfficiency ? `eficiência ${Math.round(last.sleepEfficiency)}%` : "",
      series: spark("sleepScore"),
      color: C.blue,
      onClick: () => setDetail(METRICS.sleepScore),
      ariaLabel: "Ver evolução de Pontuação do sono",
    },
    {
      label: "Recursos corporais",
      value: last?.bodyResources ? Math.round(last.bodyResources) : "—",
      unit: "/100",
      hint: last?.spo2 ? `SpO₂ ${last.spo2.toLocaleString("pt-PT")}%` : "",
      series: spark("bodyResources"),
      color: C.teal,
      onClick: () => setDetail(METRICS.bodyResources),
      ariaLabel: "Ver evolução de Recursos corporais",
    },
  ];

  return (
    <div className="space-y-5">
      {daily === null ? (
        <>
          <Skeleton />
          <Skeleton lines={2} />
        </>
      ) : !last ? (
        <Card className="p-8 text-center text-sm" style={{ color: C.muted }}>
          Sem dados diários no Supabase — corra o import do snapshot.
        </Card>
      ) : (
        <>
          {/* ---- faixa de KPI: numerais + sparkline, sem anéis ---- */}
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-4">
            {kpis.map((k) => (
              <Tile
                key={k.label}
                label={k.label}
                value={k.value}
                unit={k.unit}
                hint={k.hint}
                chip={k.chip}
                series={k.series}
                color={k.color}
                onClick={k.onClick}
                ariaLabel={k.ariaLabel}
              />
            ))}
          </div>

          {/* ---- hoje: narrativa + forma ---- */}
          <div className="grid gap-2.5 lg:grid-cols-3">
            <Card className="p-4 lg:col-span-2">
              <div className="flex items-start justify-between gap-3">
                <Micro>hoje · {fmtDate(last.date)}</Micro>
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  {todayLoad?.acr != null && (
                    <Chip tone={todayLoad.acr <= 1.3 ? "ok" : todayLoad.acr <= 1.5 ? "warn" : "bad"}>
                      agudo:crónico {todayLoad.acr.toFixed(1)}
                      {todayLoad.acr > 1.5 ? " · risco" : ""}
                    </Chip>
                  )}
                  {tsbState && (
                    <Chip tone={tsbState.color === C.green ? "ok" : tsbState.color === C.red ? "bad" : "neutral"}>
                      {tsbState.txt}
                    </Chip>
                  )}
                </div>
              </div>

              <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="numeral" style={{ fontSize: 30, lineHeight: 1 }}>
                  {readiness ?? "—"}
                </span>
                <span className="text-sm" style={{ color: C.muted }}>
                  prontidão — {readinessMsg || "sem leitura"}
                </span>
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  {sleepLast ? <SleepStages day={sleepLast} /> : (
                    <p className="text-[11px]" style={{ color: C.muted }}>sem estágios de sono</p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <Micro>plano de hoje</Micro>
                    <span className="truncate text-[12px]" style={{ color: todayPlan ? C.text : C.muted }}>
                      {todayPlan ? todayPlan.name : "sem treino planeado"}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <Micro>última noite</Micro>
                    <span className="text-[12px]" style={{ color: C.text }}>
                      {sleepLast?.sleepHours ? fmtSleep(sleepLast.sleepHours) : "—"}
                      {last?.restingHr ? ` · FC repouso ${last.restingHr} bpm` : ""}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <Micro>oxigénio</Micro>
                    <span className="text-[12px]" style={{ color: C.text }}>
                      {last?.spo2 ? `SpO₂ ${last.spo2.toLocaleString("pt-PT")}%` : "—"}
                      {last?.bodyResources ? ` · recursos ${Math.round(last.bodyResources)}/100` : ""}
                    </span>
                  </div>
                </div>
              </div>
            </Card>

            {/* forma: CTL/ATL/TSB + sequência + meta mensal */}
            <Card className="p-4">
              <Micro>forma</Micro>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {[
                  { k: "CTL", v: todayLoad?.ctl, c: C.green, t: "42d" },
                  { k: "ATL", v: todayLoad?.atl, c: C.red, t: "7d" },
                  { k: "TSB", v: todayLoad?.tsb, c: C.blue, t: "hoje" },
                ].map((m) => (
                  <div key={m.k}>
                    <span className="numeral" style={{ fontSize: 20 }}>
                      {m.v == null ? "—" : Math.round(m.v)}
                    </span>
                    <p className="micro mt-0.5">{m.k}</p>
                    <p className="text-[11px]" style={{ color: C.muted }}>{m.t}</p>
                  </div>
                ))}
              </div>

              <div className="mt-3 border-t pt-2.5" style={{ borderColor: C.border }}>
                <div className="flex items-baseline justify-between gap-2">
                  <Micro>sequência</Micro>
                  <span className="text-[12px]" style={{ color: C.text }}>
                    {todayLoad?.streak ?? 0} dias
                  </span>
                </div>
                <div className="mt-2 flex items-baseline justify-between gap-2">
                  <Micro>mês</Micro>
                  <span className="text-[12px]" style={{ color: C.text }}>
                    {todayLoad?.month_km ?? 0} km{goal ? ` / ${goal}` : ""}
                  </span>
                </div>
                <div className="mt-1.5">
                  <ProgressTrack
                    pct={goal ? ((todayLoad?.month_km || 0) / goal) * 100 : 0}
                    color={(todayLoad?.month_km || 0) >= goal ? C.teal : C.blue}
                    label="Progresso da meta mensal"
                  />
                </div>
                <div className="mt-2.5 flex items-center gap-2">
                  <input
                    type="number"
                    className="w-20 rounded-md px-2 py-1 text-base outline-none sm:text-xs"
                    placeholder="meta km"
                    value={goalInput}
                    onChange={(e) => setGoalInput(e.target.value)}
                    style={{ background: C.card2, border: `1px solid ${C.border}`, color: C.text }}
                  />
                  <button
                    onClick={saveGoal}
                    className="rounded-md px-2.5 py-1 text-[11px] font-semibold"
                    style={{ background: C.card2, color: C.text, border: `1px solid ${C.border}` }}
                  >
                    definir meta
                  </button>
                </div>
              </div>
            </Card>
          </div>

          {/* ---- plano: calendário de sessões (herói do ecrã) ---- */}
          <PlanCalendar refreshKey={refreshKey} onOpenTraining={onOpenTraining} />

          {/* ---- prova-alvo + carga semanal + corpo ---- */}
          <div className="grid gap-2.5 lg:grid-cols-2 xl:grid-cols-3">
            <RaceCountdownCard refreshKey={refreshKey} />
            <WeeklyLoadCard refreshKey={refreshKey} />
            <BodyLoadCard refreshKey={refreshKey} />
          </div>

          {/* ---- forma (14d) + hidratação ---- */}
          <div className="grid gap-2.5 lg:grid-cols-3">
            <Card className="p-4 lg:col-span-2">
              <SectionHead
                title="Forma (CTL · ATL · TSB, 14d)"
                aside={
                  <div className="flex items-center gap-3">
                    {[
                      { n: "CTL (forma)", c: C.green },
                      { n: "ATL (fadiga)", c: C.red },
                      { n: "TSB", c: C.blue },
                    ].map((l) => (
                      <span key={l.n} className="flex items-center gap-1 text-[11px]" style={{ color: C.muted }}>
                        <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: l.c }} />
                        {l.n}
                      </span>
                    ))}
                  </div>
                }
              />
              {tload.length > 2 ? (
                <ResponsiveContainer width="100%" height={200}>
                  <LineChart data={tload.slice(-14).map((r) => ({ ...r, label: dayMonth(r.date) }))}>
                    <CartesianGrid stroke={C.gridLine} vertical={false} />
                    <XAxis dataKey="label" {...axisProps} interval={tickInterval(tload.length)} minTickGap={28} />
                    <YAxis {...axisProps} width={26} />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      labelFormatter={(_, p) => p?.[0]?.payload?.date || _}
                    />
                    <ReferenceLine y={0} stroke={C.gridLine} />
                    <Line type="monotone" dataKey="ctl" stroke={C.green} strokeWidth={1.6} dot={false} name="CTL (forma)" />
                    <Line type="monotone" dataKey="atl" stroke={C.red} strokeWidth={1.6} dot={false} name="ATL (fadiga)" />
                    <Line type="monotone" dataKey="tsb" stroke={C.blue} strokeWidth={1.6} dot={false} name="TSB" />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <p className="py-6 text-xs" style={{ color: C.muted }}>Sem série de carga suficiente.</p>
              )}
            </Card>

            <HydrationCard refreshKey={refreshKey} />
          </div>

          {/* ---- preditor + atividades recentes ---- */}
          <div className="grid gap-2.5 lg:grid-cols-2">
            {todayLoad?.pred_5k ? (
              <RacePredictorCard todayLoad={todayLoad} />
            ) : (
              <Card className="p-4">
                <SectionHead title="Preditor de prova" />
                <p className="py-4 text-xs" style={{ color: C.muted }}>
                  Sem predições — falta carga corrida suficiente nos últimos meses.
                </p>
              </Card>
            )}

            <Card className="p-4">
              <SectionHead title="Atividades recentes" aside={<Micro>{recent.length} últimas</Micro>} />
              <DataTable
                columns={[
                  { label: "data" },
                  { label: "treino" },
                  { label: "km", align: "right" },
                  { label: "tempo", align: "right" },
                  { label: "kcal", align: "right" },
                ]}
                empty="Sem atividades no Supabase — corra o import."
                rows={(recent || []).map((a) => ({
                  key: a.source_key || a.id,
                  cells: [
                    fmtDate(a.start),
                    <span className="flex items-center gap-1.5">
                      <span
                        className="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ background: TYPE_COLOR[a.type] || C.muted }}
                      />
                      <span className="truncate" style={{ color: C.text }}>
                        {a.name || TYPE_LABEL[a.type] || a.type}
                      </span>
                    </span>,
                    a.distance_km > 0 ? a.distance_km.toFixed(1) : "—",
                    fmtTime(a.duration_s),
                    a.kcal ? fmtKcal(a.kcal) : "—",
                  ],
                }))}
              />
            </Card>
          </div>

          {/* ---- sono vs FC repouso + último percurso ---- */}
          <div className="grid gap-2.5 lg:grid-cols-3">
            <Card className="p-4 lg:col-span-2">
              <SectionHead
                title="Sono vs. FC de repouso (14d)"
                aside={
                  <div className="flex items-center gap-3">
                    {[
                      { n: "sono", c: C.purple },
                      { n: "FC repouso", c: C.red },
                    ].map((l) => (
                      <span key={l.n} className="flex items-center gap-1 text-[11px]" style={{ color: C.muted }}>
                        <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: l.c }} />
                        {l.n}
                      </span>
                    ))}
                  </div>
                }
              />
              <ResponsiveContainer width="100%" height={180}>
                <LineChart data={daily || []}>
                  <CartesianGrid stroke={C.gridLine} vertical={false} />
                  <XAxis dataKey="label" {...axisProps} />
                  <YAxis yAxisId="l" {...axisProps} width={26} domain={[4, 9]} />
                  <YAxis yAxisId="r" orientation="right" {...axisProps} width={26} domain={[45, 70]} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Line yAxisId="l" type="monotone" dataKey="sleepHours" stroke={C.purple} strokeWidth={1.6} dot={false} name="Sono (h)" />
                  <Line yAxisId="r" type="monotone" dataKey="restingHr" stroke={C.red} strokeWidth={1.6} dot={false} name="FC repouso (bpm)" />
                </LineChart>
              </ResponsiveContainer>
            </Card>

            <MapThumbCard refreshKey={refreshKey} />
          </div>

          {/* ---- VO₂ máx (único cartão analítico que fica fora dos tiles) ---- */}
          {lastVo2 && (
            <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <Micro>VO₂ máx · {dayMonth(lastVo2.date)}</Micro>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className="numeral" style={{ fontSize: 26 }}>
                    {lastVo2.vo2max}
                  </span>
                  <span className="text-[11px]" style={{ color: C.muted }}>ml/kg/min</span>
                  {vo2Prev && (
                    <Chip tone={lastVo2.vo2max >= vo2Prev ? "ok" : "bad"}>
                      {lastVo2.vo2max >= vo2Prev ? "+" : ""}
                      {lastVo2.vo2max - vo2Prev} vs. 30d
                    </Chip>
                  )}
                </div>
              </div>
              <div className="w-full sm:w-1/2">
                <SparkVo2 series={spark("vo2max")} />
              </div>
            </Card>
          )}
        </>
      )}

      {detail && <MetricDetail metric={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}

/* sparkline larga do VO₂ máx (usa o primitivo Sparkline através do Tile) */
function SparkVo2({ series }) {
  const data = (series || []).map((v) => ({ v }));
  if (data.length < 2) return null;
  return (
    <ResponsiveContainer width="100%" height={44}>
      <AreaChart data={data} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id="gVo2" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={C.blue} stopOpacity={0.16} />
            <stop offset="100%" stopColor={C.blue} stopOpacity={0} />
          </linearGradient>
        </defs>
        <Area type="monotone" dataKey="v" stroke={C.blue} strokeWidth={1.4} fill="url(#gVo2)" dot={false} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/* Hidratação diária — registo manual, meta 3L. */
const WATER_GOAL = 3000;
function HydrationCard({ refreshKey }) {
  const [ml, setMl] = useState(null);
  const today = dateKey(new Date());

  useEffect(() => {
    api.getHydration(today).then(setMl);
  }, [refreshKey, today]);

  const add = async (delta) => {
    setMl((v) => Math.max(0, (v ?? 0) + delta));
    const total = await api.addWater(today, delta);
    if (total != null) setMl(total);
  };

  const pct = Math.min(100, ((ml || 0) / WATER_GOAL) * 100);
  const goalDone = (ml || 0) >= WATER_GOAL;

  return (
    <Card className="p-4">
      <SectionHead title="Hidratação" aside={<Micro>{dayMonth(today)}</Micro>} />
      <div className="flex items-baseline gap-1.5">
        <span className="numeral" style={{ fontSize: 26 }}>
          {(ml ?? 0).toLocaleString("pt-PT")}
        </span>
        <span className="text-[11px]" style={{ color: C.muted }}>
          / {WATER_GOAL.toLocaleString("pt-PT")} ml
        </span>
      </div>
      <div className="mt-2">
        <ProgressTrack pct={pct} color={goalDone ? C.green : C.teal} height={5} label="Hidratação de hoje" />
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {[250, 500].map((v) => (
          <button
            key={v}
            onClick={() => add(v)}
            className="rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors"
            style={{ background: C.card2, color: C.text, border: `1px solid ${C.border}` }}
          >
            +{v} ml
          </button>
        ))}
        <button
          onClick={() => ml > 0 && add(-ml)}
          className="rounded-md px-2.5 py-1 text-[11px] font-semibold"
          style={{ color: C.muted, border: `1px solid ${C.border}` }}
          title="Zerar o registo de hoje"
        >
          reiniciar
        </button>
      </div>
    </Card>
  );
}

/* Race predictor: Riegel a partir dos PRs oficiais, ajustado pelo VO₂máx. */
const fmtRace = (s) => {
  if (!s) return "—";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.round(s % 60);
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`
    : `${m}:${String(sec).padStart(2, "0")}`;
};

function RacePredictorCard({ todayLoad }) {
  const [evo, setEvo] = useState(null);
  const races = [
    { key: "pred_5k", label: "5 km" },
    { key: "pred_10k", label: "10 km" },
    { key: "pred_half", label: "Meia maratona" },
    { key: "pred_mara", label: "Maratona" },
  ];

  const openEvo = async () => {
    setEvo([]);
    const rows = await api.listTrainingLoad("2025-01-01");
    setEvo(rows.filter((r) => r.pred_5k));
  };

  return (
    <Card className="p-4">
      <SectionHead
        title="Preditor de prova"
        aside={
          <button
            onClick={openEvo}
            className="rounded-md px-2 py-0.5 text-[11px] font-semibold"
            style={{ background: C.card2, color: C.muted }}
          >
            evolução
          </button>
        }
      />
      <DataTable
        columns={[{ label: "distância" }, { label: "previsão", align: "right" }]}
        rows={races.map((r) => ({
          key: r.key,
          cells: [r.label, <span className="numeral">{fmtRace(todayLoad[r.key])}</span>],
        }))}
      />
      <p className="mt-2 text-[11px]" style={{ color: C.muted }}>
        Riegel a partir dos teus PRs, ajustado pelo VO₂máx atual — afina com treinos recentes
      </p>

      {evo && (
        <Modal onClose={() => setEvo(null)} labelledBy="pred-evo-title">
          <h3 id="pred-evo-title" className="mb-3 text-sm font-semibold" style={{ color: C.text }}>
            Evolução das predições
          </h3>
          {evo.length === 0 ? (
            <p className="text-sm" style={{ color: C.muted }}>A carregar…</p>
          ) : (
            <ResponsiveContainer width="100%" height={300}>
              <LineChart
                data={evo
                  .filter((r) => r.date >= "2025-02-01")
                  .filter((r) => r.date.endsWith("-01") || r.date.endsWith("-15"))
                  .map((r) => ({
                    label: dayMonth(r.date),
                    pred_5k: r.pred_5k,
                    pred_10k: r.pred_10k,
                    pred_half: r.pred_half,
                    pred_mara: r.pred_mara,
                  }))}
              >
                <CartesianGrid stroke={C.gridLine} vertical={false} />
                <XAxis dataKey="label" {...axisProps} />
                <YAxis {...axisProps} tickFormatter={(s) => fmtRace(s)} width={44} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v) => [fmtRace(v)]} />
                <Line type="monotone" dataKey="pred_5k" stroke={C.teal} dot={false} name="5 km" />
                <Line type="monotone" dataKey="pred_10k" stroke={C.blue} dot={false} name="10 km" />
                <Line type="monotone" dataKey="pred_half" stroke={C.orange} dot={false} name="Meia" />
                <Line type="monotone" dataKey="pred_mara" stroke={C.purple} dot={false} name="Maratona" />
              </LineChart>
            </ResponsiveContainer>
          )}
          <div className="mt-3 text-right">
            <button
              onClick={() => setEvo(null)}
              className="rounded-md px-3 py-1.5 text-xs font-semibold"
              style={{ background: C.card2, border: `1px solid ${C.border}`, color: C.muted }}
            >
              fechar
            </button>
          </div>
        </Modal>
      )}
    </Card>
  );
}
