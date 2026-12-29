import React, { useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AreaGradient,
  Card,
  Chip,
  useCountUp,
  DataTable,
  Micro,
  Modal,
  ProgressTrack,
  Ring,
  SectionHead,
  Skeleton,
  Sparkline,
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
  activityIndex,
  plannedIsDone,
} from "./BentoCards.jsx";
import { CorrelationsCard, InsightCard, RemindersCard } from "./AnalysisViews.jsx";
import { planTypeMeta } from "../lib/planTypes.js";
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
import SleepDetail from "./SleepDetail.jsx";

export default function OverviewTab({ meals, refreshKey, onOpenTraining }) {
  const [daily, setDaily] = useState(null);
  const [recent, setRecent] = useState([]);
  const [actIndex, setActIndex] = useState(() => new Map());
  const [detail, setDetail] = useState(null);
  const [sleepOpen, setSleepOpen] = useState(false);
  const [tload, setTload] = useState([]);
  const [planned, setPlanned] = useState([]);
  const [goal, setGoal] = useState(null);
  const [goalInput, setGoalInput] = useState("");
  /* dashboard personalizável: cartões ocultos (localStorage) */
  const [hiddenCards, setHiddenCards] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("hc-hidden-cards") || "[]");
    } catch {
      return [];
    }
  });
  const [custOpen, setCustOpen] = useState(false);
  const toggleCard = (id) => {
    setHiddenCards((h) => {
      const nh = h.includes(id) ? h.filter((x) => x !== id) : [...h, id];
      try {
        localStorage.setItem("hc-hidden-cards", JSON.stringify(nh));
      } catch {}
      return nh;
    });
  };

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
          sleepOnsetMin: d.sleep_onset_min,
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
      if (alive) {
        setRecent(acts.slice(0, 6));
        setActIndex(activityIndex(acts));
      }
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
  const readinessUp = useCountUp(readiness ?? 0, 800);
  const readinessMsg =
    readiness == null ? "" : readiness > 75
      ? "dia para treino forte"
      : readiness >= 50
        ? "treino moderado"
        : "prioriza recuperação";
  /* cor/glow do anel herói consoante o estado (verde/âmbar/vermelho) */
  const readinessColor =
    readiness == null ? C.muted : readiness > 75 ? C.green : readiness >= 50 ? C.orange : C.red;
  const readinessGlow =
    readiness == null ? null : readiness > 75 ? C.glowGreen : readiness >= 50 ? C.glowOrange : C.glowRed;
  /* progresso do plano (X de Y sessões) — mesma regra do PlanCalendar */
  /* progresso do plano NO MÊS CORRENTE (quando começar o bloco específico de
     maratona, trocar para contar os treinos acumulados de corrida) */
  const monthPrefix = dateKey(new Date()).slice(0, 7);
  const monthLabel = new Date().toLocaleDateString("pt-PT", { month: "long" });
  const plannedMonth = planned.filter((p) => String(p.date || "").startsWith(monthPrefix));
  const planDone = plannedMonth.filter((p) => plannedIsDone(p, actIndex)).length;
  const planTotal = plannedMonth.length;
  const planPct = planTotal ? (planDone / planTotal) * 100 : 0;
  /* anel do sono: horas dormidas sobre meta de 9h */
  const sleepPct = sleepLast?.sleepHours ? Math.min(100, (sleepLast.sleepHours / 9) * 100) : 0;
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
  const avgKey = (arr, key) => {
    const vals = arr.filter((d) => d[key] != null).map((d) => d[key]);
    return vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
  };
  /* delta % no tile: média dos últimos 7d vs. média dos 7d anteriores */
  const delta7 = (key) => {
    const cur = avgKey(series.slice(-7), key);
    const prev = avgKey(series.slice(-14, -7), key);
    if (cur == null || !prev) return null;
    const p = Math.round(((cur - prev) / prev) * 100);
    return `${p >= 0 ? "+" : ""}${p}%`;
  };
  const d7 = (key) => {
    const d = delta7(key);
    return d ? ` · ${d} vs. 7d antes` : "";
  };
  /* dívida de sono acumulada nos últimos 7d (meta 8h) */
  const sleepDebt7 = +series
    .slice(-7)
    .reduce((s, d) => s + Math.max(0, 8 - (d.sleepHours || 0)), 0)
    .toFixed(1);
  /* série curta para as sparklines dos tiles (sem dias sem valor) */
  const spark = (key) => series.map((d) => d[key]).filter((v) => v != null);
  const readinessSeries = tload.slice(-14).map((r) => r.readiness).filter((v) => v != null);

  /* faixa de métricas: numeral grande + hint (sem sparklines nos tiles) */
  const kpis = [
    {
      label: "Passos",
      value: last?.steps ? last.steps.toLocaleString("pt-PT") : "—",
      hint: `média 7d ${avg(prevWeek, "steps").toLocaleString("pt-PT")}${d7("steps")}`,
      onClick: () => setDetail(METRICS.steps),
      ariaLabel: "Ver evolução de Passos",
    },
    {
      label: "Calorias ativas",
      value: last?.activeCalories ? last.activeCalories.toLocaleString("pt-PT") : "—",
      unit: "kcal",
      hint: `${last?.caloriesBurned ? `total ${last.caloriesBurned.toLocaleString("pt-PT")} kcal` : ""}${d7("activeCalories")}`,
      onClick: () => setDetail(METRICS.activeCalories),
      ariaLabel: "Ver evolução de Calorias ativas",
    },
    {
      label: "HRV noite",
      value: last?.hrv ?? "—",
      unit: "ms",
      hint: `${hrvBase ? `base ${Math.round(hrvBase.hrv_base_avg)} ms` : "sem base"}${d7("hrv")}`,
      onClick: () => setDetail(METRICS.hrv),
      ariaLabel: "Ver evolução de HRV",
    },
    {
      label: "FC repouso",
      value: last?.restingHr ?? "—",
      unit: "bpm",
      hint: last ? `média 7d ${avg(prevWeek, "restingHr")} bpm${d7("restingHr")}` : "",
      onClick: () => setDetail(METRICS.restingHr),
      ariaLabel: "Ver evolução de FC de repouso",
    },
    {
      label: "SpO₂",
      value: last?.spo2 ? Math.round(last.spo2).toLocaleString("pt-PT") : "—",
      unit: "%",
      hint: `${last?.sleepScore ? `sono ${Math.round(last.sleepScore)}/100` : ""}${d7("spo2")}`,
      onClick: () => setDetail(METRICS.spo2),
      ariaLabel: "Ver evolução de SpO2",
    },
    {
      label: "Recursos corporais",
      value: last?.bodyResources ? Math.round(last.bodyResources) : "—",
      unit: "/100",
      hint: `${last?.sleepEfficiency ? `eficiência sono ${Math.round(last.sleepEfficiency)}%` : ""}${d7("bodyResources")}`,
      onClick: () => setDetail(METRICS.bodyResources),
      ariaLabel: "Ver evolução de Recursos corporais",
    },
  ];

  /* domínio Y do gráfico de forma: ajustado aos dados (com padding de 18%)
     para as linhas ocuparem o espaço vertical todo em vez de ficarem
     achatadas numa faixa estreita */
  const formVals = tload.flatMap((r) => [r.ctl, r.atl, r.tsb]).filter((v) => v != null);
  const formDomain = (() => {
    if (!formVals.length) return [0, 10];
    const lo = Math.min(...formVals, 0);
    const hi = Math.max(...formVals, 0);
    const pad = (hi - lo) * 0.18 || 1;
    return [Math.floor((lo - pad) * 10) / 10, Math.ceil((hi + pad) * 10) / 10];
  })();

  /* domínios dinâmicos para o eixo duplo sono vs FC (nunca fixos: os dados
     é que mandam no espaço vertical) */
  const dom = (vals, dflt) => {
    const v = vals.filter((x) => x != null);
    if (!v.length) return dflt;
    const lo = Math.min(...v);
    const hi = Math.max(...v);
    const pad = (hi - lo) * 0.2 || 1;
    return [Math.floor((lo - pad) * 10) / 10, Math.ceil((hi + pad) * 10) / 10];
  };
  const sleepDomain = dom((daily || []).map((d) => d.sleepHours), [0, 10]);
  const hrDomain = dom((daily || []).map((d) => d.restingHr), [40, 80]);

  return (
    <div className="space-y-5">
      {daily === null ? (
        <>
          <Skeleton />
          <Skeleton lines={2} />
        </>
      ) : !last ? (
        <Card className="p-8 text-center text-sm" style={{ color: C.muted }}>
          Ainda sem dados — corre o import do snapshot Garmin no menu (Definições → Importar CSV).
        </Card>
      ) : (
        <>
          <InsightCard refreshKey={refreshKey} />

          {/* ---- herói único por ecrã: prontidão (2 colunas, com o plano do dia
                dentro) + sono na coluna da direita ---- */}
          <div className="grid gap-2 lg:grid-cols-3">
            {/* prontidão: anel grande com glow por estado + plano de hoje */}
            <Card className="anim-rise p-4 lg:col-span-2" style={{ animationDelay: "0ms" }}>
              <div className="flex items-start justify-between gap-2">
                <Micro>prontidão · {fmtDate(last.date)}</Micro>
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
              <div className="mt-3 flex flex-wrap items-center gap-4">
                <Ring
                  size={132}
                  stroke={11}
                  value={readiness ?? 0}
                  color={readinessColor}
                  glow={readinessGlow}
                  label="Prontidão"
                >
                  <span
                    className="numeral"
                    style={{
                      fontSize: 38,
                      lineHeight: 1,
                      filter: readinessGlow ? `drop-shadow(0 0 14px ${readinessGlow})` : undefined,
                    }}
                  >
                    {readiness == null ? "—" : readinessUp}
                  </span>
                  <span className="mt-0.5 text-[11px]" style={{ color: C.muted }}>/100</span>
                </Ring>
                <div className="min-w-0 flex-1 basis-60">
                  <p className="text-[13px] font-semibold" style={{ color: readinessColor }}>
                    {readinessMsg || "sem leitura"}
                  </p>
                  <p className="mt-1 text-[11px]" style={{ color: C.muted }}>
                    TSB {todayLoad?.tsb != null ? Math.round(todayLoad.tsb) : "—"} · sequência{" "}
                    {todayLoad?.streak ?? 0} dias
                  </p>
                  {readinessSeries.length > 1 && (
                    <div className="mt-2">
                      <Sparkline series={readinessSeries} color={readinessColor} height={34} />
                    </div>
                  )}
                  {/* plano de hoje, dentro do cartão herói */}
                  <div className="mt-3 border-t pt-2.5" style={{ borderColor: C.hair }}>
                    <Micro>plano de hoje</Micro>
                    {todayPlan ? (
                      <>
                        <div className="mt-1 flex items-center gap-2">
                          <span
                            className="inline-block h-2 w-2 shrink-0 rounded-full"
                            style={{ background: `var(${planTypeMeta(todayPlan).solid})` }}
                          />
                          <span className="truncate text-[13px] font-semibold" style={{ color: C.text }}>
                            {todayPlan.name}
                          </span>
                          {plannedIsDone(todayPlan, actIndex) && <Chip tone="ok">feito</Chip>}
                        </div>
                        <p className="mt-1 text-[11px]" style={{ color: C.muted }}>
                          {[
                            todayPlan.data?.time_min ? `${todayPlan.data.time_min} min` : "",
                            todayPlan.data?.distance
                              ? `${todayPlan.data.distance} ${todayPlan.data.distance_unit || "km"}`
                              : "",
                          ].filter(Boolean).join(" · ") || "—"}
                        </p>
                      </>
                    ) : (
                      <p className="mt-1 text-[12px]" style={{ color: C.muted }}>sem treino planeado</p>
                    )}
                    <div className="mt-2.5 flex items-baseline justify-between gap-2">
                      <Micro>plano · {monthLabel}</Micro>
                      <span className="text-[12px]" style={{ color: C.muted }}>
                        <span className="numeral" style={{ fontSize: 16, color: C.text }}>{planDone}</span>
                        {" de "}{planTotal} sessões feitas
                      </span>
                    </div>
                    <div className="mt-1.5">
                      <ProgressTrack pct={planPct} color={C.teal} label="Progresso do plano" />
                    </div>
                  </div>
                </div>
              </div>
            </Card>

            {/* sono: card clicável -> detalhe; anéis de horas + nota + estágios */}
            <Card
              className="anim-rise cursor-pointer p-4"
              style={{ animationDelay: "40ms" }}
              onClick={() => sleepLast && setSleepOpen(true)}
            >
              <SectionHead
                title="Sono · última noite"
                aside={
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setDetail(METRICS.sleepHours);
                    }}
                    className="rounded-md px-2 py-0.5 text-[11px] font-semibold"
                    style={{ background: C.glassStrong, color: C.text, border: `1px solid ${C.hair}` }}
                  >
                    evolução
                  </button>
                }
              />
              <div className="mt-2 flex items-center gap-3">
                <Ring
                  size={84}
                  stroke={8}
                  value={sleepPct}
                  color={C.purple}
                  label="horas de sono"
                >
                  <span className="numeral" style={{ fontSize: 16, lineHeight: 1 }}>
                    {sleepLast?.sleepHours ? fmtSleep(sleepLast.sleepHours) : "—"}
                  </span>
                  <span className="mt-0.5 text-[11px]" style={{ color: C.muted }}>horas</span>
                </Ring>
                <Ring
                  size={84}
                  stroke={8}
                  value={sleepLast?.sleepScore ?? 0}
                  color={C.blue}
                  label="pontuação do sono"
                >
                  <span className="numeral" style={{ fontSize: 16, lineHeight: 1 }}>
                    {sleepLast?.sleepScore ? Math.round(sleepLast.sleepScore) : "—"}
                  </span>
                  <span className="mt-0.5 text-[11px]" style={{ color: C.muted }}>/100</span>
                </Ring>
                <div className="min-w-0 flex-1">
                  <p className="text-[12px]" style={{ color: C.text }}>
                    {sleepLast ? fmtDate(sleepLast.date) : "sem registo de sono esta noite — o relógio sincroniza de manhã"}
                  </p>
                  <p className="mt-0.5 text-[11px]" style={{ color: C.muted }}>
                    {sleepLast?.sleepEfficiency ? `eficiência ${Math.round(sleepLast.sleepEfficiency)}%` : ""}
                  </p>
                  {last?.restingHr && (
                    <p className="mt-0.5 text-[11px]" style={{ color: C.muted }}>
                      FC repouso {last.restingHr} bpm
                    </p>
                  )}
                  {sleepDebt7 > 0 && (
                    <p className="mt-0.5 text-[11px]" style={{ color: C.orange }}>
                      dívida de sono 7d: {sleepDebt7.toFixed(1)}h
                    </p>
                  )}
                </div>
              </div>
              <div className="mt-3 border-t pt-2.5" style={{ borderColor: C.hair }}>
                {sleepLast ? <SleepStages day={sleepLast} /> : (
                  <p className="text-[11px]" style={{ color: C.muted }}>sem estágios de sono</p>
                )}
              </div>
            </Card>

          </div>

          {/* ---- faixa de métricas: numeral grande + sparkline em gradiente ---- */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
            {kpis.map((k, i) => (
              <Tile
                key={k.label}
                label={k.label}
                value={k.value}
                unit={k.unit}
                hint={k.hint}
                chip={k.chip}
                onClick={k.onClick}
                ariaLabel={k.ariaLabel}
                className="anim-rise"
                style={{ animationDelay: `${i * 40}ms` }}
              />
            ))}
          </div>

          {/* ---- plano: calendário de sessões (herói do ecrã) ---- */}
          <PlanCalendar refreshKey={refreshKey} onOpenTraining={onOpenTraining} />

          {/* ---- hidratação + check-in: em cima, fáceis de usar ---- */}
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {!hiddenCards.includes("hyd") && <HydrationCard refreshKey={refreshKey} />}
            {!hiddenCards.includes("checkin") && <CheckinCard refreshKey={refreshKey} />}
          </div>

          {/* ---- personalizar dashboard ---- */}
          <div className="flex justify-end">
            <div className="relative">
              <button
                onClick={() => setCustOpen((v) => !v)}
                className="rounded-lg px-3 py-1.5 text-xs font-semibold"
                style={{ background: custOpen ? C.teal : C.card, color: custOpen ? C.accentInk : C.muted, border: `1px solid ${custOpen ? C.teal : C.border}` }}
              >
                Personalizar
              </button>
              {custOpen && (
                <div
                  className="absolute right-0 z-20 mt-1 w-56 rounded-xl p-3 shadow-xl"
                  style={{ background: C.card, border: `1px solid ${C.border}` }}
                >
                  <p className="mb-2 text-[11px] font-semibold" style={{ color: C.muted }}>
                    Mostrar no painel
                  </p>
                  {[
                    ["race", "Provas-alvo"],
                    ["load", "Carga semanal"],
                    ["body", "Carga corporal"],
                    ["corr", "Correlações"],
                    ["rem", "Lembretes"],
                    ["forma", "Forma (14d)"],
                    ["hyd", "Hidratação"],
                    ["checkin", "Check-in"],
                  ].map(([id, label]) => (
                    <label key={id} className="flex cursor-pointer items-center gap-2 py-1 text-xs" style={{ color: C.text }}>
                      <input
                        type="checkbox"
                        checked={!hiddenCards.includes(id)}
                        onChange={() => toggleCard(id)}
                        style={{ accentColor: C.teal }}
                      />
                      {label}
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* ---- prova-alvo + carga semanal + correlações + corpo + lembretes ---- */}
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {!hiddenCards.includes("race") && <RaceCountdownCard refreshKey={refreshKey} />}
            {!hiddenCards.includes("load") && <WeeklyLoadCard refreshKey={refreshKey} />}
            {!hiddenCards.includes("corr") && <CorrelationsCard refreshKey={refreshKey} />}
            {!hiddenCards.includes("body") && <BodyLoadCard refreshKey={refreshKey} />}
            {!hiddenCards.includes("rem") && <RemindersCard refreshKey={refreshKey} />}
          </div>

          {/* ---- forma (14d, áreas em gradiente) + coluna forma/hidratação ---- */}
          {!hiddenCards.includes("forma") && (
          <Card className="flex flex-col p-4">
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
                <ResponsiveContainer width="100%" height={250}>
                  <AreaChart data={tload.slice(-14).map((r) => ({ ...r, label: dayMonth(r.date) }))} margin={{ top: 6, right: 2, bottom: 0, left: 0 }}>
                    <AreaGradient id="gCtl" color={C.green} from={0.3} to={0} />
                    <AreaGradient id="gAtl" color={C.red} from={0.28} to={0} />
                    <AreaGradient id="gTsb" color={C.blue} from={0.4} to={0} />
                    <CartesianGrid stroke={C.gridLine} vertical={false} />
                    <XAxis dataKey="label" {...axisProps} interval={tickInterval(tload.length)} minTickGap={28} />
                    <YAxis {...axisProps} width={30} domain={formDomain} tickCount={5} />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      labelFormatter={(_, p) => p?.[0]?.payload?.date || _}
                    />
                    <ReferenceLine y={0} stroke={C.gridLine} />
                    <Area type="monotone" dataKey="ctl" stroke={C.green} strokeWidth={1.6} fill="url(#gCtl)" dot={false} name="CTL (forma)" isAnimationActive={false} />
                    <Area type="monotone" dataKey="atl" stroke={C.red} strokeWidth={1.6} fill="url(#gAtl)" dot={false} name="ATL (fadiga)" isAnimationActive={false} />
                    <Area type="monotone" dataKey="tsb" stroke={C.blue} strokeWidth={1.6} fill="url(#gTsb)" dot={false} name="TSB" isAnimationActive={false} />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <p className="py-6 text-xs" style={{ color: C.muted }}>Sem série de carga suficiente.</p>
              )}
          </Card>
          )}

          {/* ---- forma (números) + hidratação + check-in, sem sobras de altura ---- */}
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {/* forma: CTL/ATL/TSB + meta mensal */}
            <Card className="p-4">
                <Micro>forma</Micro>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {[
                    { k: "CTL", v: todayLoad?.ctl, c: C.green, t: "42d" },
                    { k: "ATL", v: todayLoad?.atl, c: C.red, t: "7d" },
                    { k: "TSB", v: todayLoad?.tsb, c: C.blue, t: "hoje" },
                  ].map((m) => (
                    <div key={m.k}>
                      <span className="numeral" style={{ fontSize: 20, color: m.c }}>
                        {m.v == null ? "—" : Math.round(m.v)}
                      </span>
                      <p className="micro mt-0.5">{m.k}</p>
                      <p className="text-[11px]" style={{ color: C.muted }}>{m.t}</p>
                    </div>
                  ))}
                </div>

                <div className="mt-3 border-t pt-2.5" style={{ borderColor: C.hair }}>
                  <div className="flex items-baseline justify-between gap-2">
                    <Micro>sequência</Micro>
                    <span className="text-[12px]" style={{ color: C.text }}>
                      {todayLoad?.streak ?? 0} dias
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline justify-between gap-2">
                    <Micro>monotonia · strain</Micro>
                    <span className="text-[12px]" style={{ color: C.text }}>
                      {todayLoad?.monotonia != null ? todayLoad.monotonia : "—"} ·{" "}
                      {todayLoad?.strain != null ? Math.round(todayLoad.strain) : "—"}
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline justify-between gap-2">
                    <Micro>mês</Micro>
                    <span className="text-[12px]" style={{ color: C.text }}>
                      {Math.round(todayLoad?.month_km ?? 0)} km{goal ? ` / ${goal}` : ""}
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
                      style={{ background: C.glassStrong, border: `1px solid ${C.hair}`, color: C.text }}
                    />
                    <button
                      onClick={saveGoal}
                      className="rounded-md px-2.5 py-1 text-[11px] font-semibold"
                      style={{ background: C.glassStrong, color: C.text, border: `1px solid ${C.hair}` }}
                    >
                      definir meta
                    </button>
                  </div>
                </div>
          </Card>
          </div>

          {/* ---- preditor + atividades recentes ---- */}
          <div className="grid gap-2 lg:grid-cols-2">
            {todayLoad?.pred_5k ? (
              <RacePredictorCard todayLoad={todayLoad} />
            ) : (
              <Card className="p-4">
                <SectionHead title="Preditor de prova" />
                <p className="py-4 text-xs" style={{ color: C.muted }}>
                  Ainda sem predições — acumula carga de corrida nos próximos treinos e a previsão aparece aqui.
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
          <div className="grid gap-2 lg:grid-cols-3">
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
                <AreaChart data={daily || []}>
                  <AreaGradient id="gSl" color={C.purple} from={0.25} to={0} />
                  <AreaGradient id="gHr" color={C.red} from={0.25} to={0} />
                  <CartesianGrid stroke={C.gridLine} vertical={false} />
                  <XAxis dataKey="label" {...axisProps} />
                  <YAxis yAxisId="l" {...axisProps} width={26} domain={sleepDomain} tickCount={5} />
                  <YAxis yAxisId="r" orientation="right" {...axisProps} width={26} domain={hrDomain} tickCount={5} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Area yAxisId="l" type="monotone" dataKey="sleepHours" stroke={C.purple} strokeWidth={1.6} fill="url(#gSl)" dot={false} name="Sono (h)" isAnimationActive={false} />
                  <Area yAxisId="r" type="monotone" dataKey="restingHr" stroke={C.red} strokeWidth={1.6} fill="url(#gHr)" dot={false} name="FC repouso (bpm)" isAnimationActive={false} />
                </AreaChart>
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
                    {Math.round(lastVo2.vo2max)}
                  </span>
                  <span className="text-[11px]" style={{ color: C.muted }}>ml/kg/min</span>
                  {vo2Prev && (
                    <Chip tone={lastVo2.vo2max >= vo2Prev ? "ok" : "bad"}>
                      {lastVo2.vo2max >= vo2Prev ? "+" : ""}
                      {Math.round(lastVo2.vo2max - vo2Prev)} vs. 30d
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
      {sleepOpen && sleepLast && (
        <SleepDetail day={sleepLast} series={series} onClose={() => setSleepOpen(false)} />
      )}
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
        <AreaGradient id="gVo2" color={C.blue} from={0.3} to={0} />
        <Area type="monotone" dataKey="v" stroke={C.blue} strokeWidth={1.6} fill="url(#gVo2)" dot={false} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/* Hidratação diária — registo manual, meta 3L. */
const WATER_GOAL = 3000;
function HydrationCard({ refreshKey, bare = false }) {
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

  const Wrap = bare ? "div" : Card;
  return (
    <Wrap className={bare ? "well h-full p-3" : "p-4"}>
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
        <ProgressTrack
          pct={pct}
          color={goalDone ? C.green : C.blue}
          height={5}
          label="Hidratação de hoje"
        />
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {[250, 500].map((v) => (
          <button
            key={v}
            onClick={() => add(v)}
            className="rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors"
            style={{ background: C.glassStrong, color: C.text, border: `1px solid ${C.hair}` }}
          >
            +{v} ml
          </button>
        ))}
        <button
          onClick={() => ml > 0 && add(-ml)}
          className="rounded-md px-2.5 py-1 text-[11px] font-semibold"
          style={{ color: C.muted, border: `1px solid ${C.hair}` }}
          title="Zerar o registo de hoje"
        >
          reiniciar
        </button>
      </div>
    </Wrap>
  );
}

/* Check-in diário: disposição 1-5 + nota; mostra os últimos 7 dias. */
const MOOD_COLORS = [null, C.red, C.orange, C.blue, C.teal, C.green];
const MOOD_LABELS = [null, "muito má", "má", "neutra", "boa", "ótima"];

function CheckinCard({ refreshKey, bare = false }) {
  const today = dateKey(new Date());
  const [todayRow, setTodayRow] = useState(null);
  const [note, setNote] = useState("");
  const [week, setWeek] = useState([]);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    const start = addDays(today, -6);
    api.listCheckins(start, today).then((rows) => {
      setWeek(rows);
      const t = rows.find((r) => r.date === today) || null;
      setTodayRow(t);
      setNote(t?.note || "");
    });
  }, [refreshKey, today]);

  const save = async (mood, noteVal) => {
    const ok = await api.setCheckin(today, mood, noteVal);
    setMsg(ok ? "guardado" : "falhou");
    setTimeout(() => setMsg(null), 2000);
    if (ok) {
      setTodayRow({ date: today, mood, note: noteVal?.trim() || null });
      setWeek((w) => {
        const rest = w.filter((r) => r.date !== today);
        return [{ date: today, mood, note: noteVal?.trim() || null }, ...rest];
      });
    }
  };

  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(addDays(today, -6), i));
  const byDate = new Map(week.map((r) => [r.date, r]));

  const Wrap = bare ? "div" : Card;
  return (
    <Wrap className={bare ? "well h-full p-3" : "p-4"}>
      <SectionHead
        title="Check-in diário"
        aside={
          <Micro>
            {dayMonth(today)}
            {msg ? ` · ${msg}` : ""}
          </Micro>
        }
      />
      <p className="-mt-1.5 mb-2 text-[11px]" style={{ color: C.muted }}>
        disposição de hoje, de 1 (péssima) a 5 (ótima) — histórico dos últimos 7 dias abaixo
      </p>
      <div className="mt-2 flex gap-1.5" role="group" aria-label="Disposição de hoje (1 a 5)">
        {[1, 2, 3, 4, 5].map((m) => {
          const on = todayRow?.mood === m;
          return (
            <button
              key={m}
              onClick={() => save(m, note)}
              title={MOOD_LABELS[m]}
              aria-pressed={on}
              className="flex h-11 flex-1 items-center justify-center rounded-md text-[13px] font-semibold transition-transform"
              style={{
                background: on ? MOOD_COLORS[m] : C.glassStrong,
                color: on ? C.accentInk : C.muted,
                border: `1px solid ${on ? MOOD_COLORS[m] : C.hair}`,
                transform: on ? "translateY(-1px)" : "none",
              }}
            >
              {m}
            </button>
          );
        })}
      </div>
      <input
        type="text"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onBlur={() => todayRow && note !== (todayRow.note || "") && save(todayRow.mood, note)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && todayRow) save(todayRow.mood, note);
        }}
        placeholder="nota do dia (opcional)"
        className="mt-2.5 w-full rounded-md px-2 py-1.5 text-xs outline-none"
        style={{ background: C.glassStrong, border: `1px solid ${C.hair}`, color: C.text }}
      />
      <div className="mt-3 flex items-center gap-1.5">
        <Micro>7 dias</Micro>
        <div className="flex flex-1 items-center justify-end gap-1">
          {weekDays.map((d) => {
            const r = byDate.get(d);
            return (
              <span
                key={d}
                title={`${dayMonth(d)}: ${r ? MOOD_LABELS[r.mood] : "sem registo"}`}
                className="h-2 w-2 rounded-full"
                style={{
                  background: r ? MOOD_COLORS[r.mood] : C.track,
                  opacity: r ? 0.9 : 1,
                }}
              />
            );
          })}
        </div>
      </div>
    </Wrap>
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

/* eixo do gráfico de predições: compacto ("6:40", "1h23") e sem risco de corte */
const fmtRaceAxis = (s) => {
  if (!s) return "0";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.round(s % 60);
  if (h) return `${h}h${String(m).padStart(2, "0")}`;
  return `${m}:${String(sec).padStart(2, "0")}`;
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
              <AreaChart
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
                <AreaGradient id="gP5" color={C.teal} from={0.22} to={0} />
                <AreaGradient id="gP10" color={C.blue} from={0.18} to={0} />
                <AreaGradient id="gPH" color={C.orange} from={0.14} to={0} />
                <AreaGradient id="gPM" color={C.purple} from={0.12} to={0} />
                <CartesianGrid stroke={C.gridLine} vertical={false} />
                <XAxis dataKey="label" {...axisProps} />
                <YAxis {...axisProps} tickFormatter={fmtRaceAxis} width={40} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v) => [fmtRace(v)]} />
                <Area type="monotone" dataKey="pred_5k" stroke={C.teal} strokeWidth={1.6} fill="url(#gP5)" dot={false} name="5 km" isAnimationActive={false} />
                <Area type="monotone" dataKey="pred_10k" stroke={C.blue} strokeWidth={1.6} fill="url(#gP10)" dot={false} name="10 km" isAnimationActive={false} />
                <Area type="monotone" dataKey="pred_half" stroke={C.orange} strokeWidth={1.6} fill="url(#gPH)" dot={false} name="Meia" isAnimationActive={false} />
                <Area type="monotone" dataKey="pred_mara" stroke={C.purple} strokeWidth={1.6} fill="url(#gPM)" dot={false} name="Maratona" isAnimationActive={false} />
              </AreaChart>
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
