import React, { useEffect, useMemo, useState } from "react";
import { C } from "../theme.js";
import { api } from "../lib/api.js";
import { addDays, dateKey, dayMonth } from "../lib/garmin.js";
import { Card, Chip, Micro, ProgressTrack, SectionHead } from "./ui.jsx";
import { activityIndex, plannedIsDone } from "./BentoCards.jsx";
import { PLAN_TYPES, planType, planTypeMeta } from "../lib/planTypes.js";

/* Calendário do plano: colunas = semanas, linhas = dias, pílulas = sessões
   planeadas (cor por tipo). Espelha a grelha de sessões do painel de treino:
   lê-se o plano como um mapa, não como uma lista. */

const WEEKDAYS = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];
const WEEKS = 6; // colunas visíveis
const PAST_WEEKS = 2; // quantas antes da semana de hoje

const mondayOf = (iso) => {
  const d = new Date(`${iso}T12:00:00`);
  const shift = (d.getDay() + 6) % 7; // 0 = segunda
  return addDays(iso, -shift);
};

const solid = (token) => `var(${token})`;

/* nome sem o sufixo "sáb 12/12" — \w não apanha acentos, daí [a-zà-ú]{3} */
const cleanName = (n) => n?.replace(/\s+(?:[a-zà-ú]{3}\s+)?\d{2}\/\d{2}$/i, "") || "";

/* barra de sessão — largura total da célula, label + minutos; contorno quando
   feita ou em atraso (laranja) */
function SessionPill({ workout, done, late }) {
  const meta = planTypeMeta(workout);
  const color = late ? C.orangeInk : solid(meta.ink);
  const bg = late ? C.orangeSoft : solid(meta.soft);
  const label = cleanName(workout.name) || PLAN_TYPES[planType(workout)].label;
  const mins = workout.data?.time_min;
  return (
    <div
      className="rounded-lg px-2.5 py-1.5"
      style={{
        background: bg,
        color,
        border: `1px solid ${done || late ? color : "transparent"}`,
        opacity: done ? 1 : 0.95,
      }}
      title={`${workout.name}${mins ? ` · ${mins} min` : ""}${done ? " · feito" : late ? " · em atraso" : ""}`}
    >
      <div className="truncate text-[12px] font-semibold leading-tight">{label}</div>
      <div className="mt-0.5 flex items-center justify-between gap-1">
        <span className="truncate text-[10px] font-medium opacity-80">
          {mins ? `${mins} min` : PLAN_TYPES[planType(workout)].label}
        </span>
        {done && (
          <svg
            width="11"
            height="11"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="shrink-0"
            aria-hidden="true"
          >
            <path d="M4 12.5l5 5L20 6.5" />
          </svg>
        )}
      </div>
    </div>
  );
}

/* painel lateral: "well" translúcido, sem segunda moldura */
function RailPanel({ title, aside, children, className = "" }) {
  return (
    <div className={`well p-2.5 ${className}`}>
      <div className="flex items-baseline justify-between gap-2">
        <Micro>{title}</Micro>
        {aside}
      </div>
      {children}
    </div>
  );
}

export default function PlanCalendar({ refreshKey, onOpenTraining }) {
  const [planned, setPlanned] = useState(null);
  const [actIndex, setActIndex] = useState(() => new Map());
  const [suggestions, setSuggestions] = useState([]);

  useEffect(() => {
    let alive = true;
    const today = dateKey(new Date());
    Promise.all([
      api.listPlannedWorkouts(),
      api.listGarminActivities(addDays(today, -70), today),
      api.listPlannedSuggestions(),
    ]).then(([pw, acts, sug]) => {
      if (!alive) return;
      setPlanned(pw || []);
      setActIndex(activityIndex(acts));
      setSuggestions(sug || []);
    });
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  const today = dateKey(new Date());

  const model = useMemo(() => {
    const start = addDays(mondayOf(today), -7 * PAST_WEEKS);
    const weeks = Array.from({ length: WEEKS }, (_, i) => {
      const from = addDays(start, i * 7);
      return {
        from,
        to: addDays(from, 6),
        days: Array.from({ length: 7 }, (_, d) => addDays(from, d)),
      };
    });
    const end = weeks[weeks.length - 1].to;

    const byDate = new Map();
    for (const p of planned || []) {
      if (!byDate.has(p.date)) byDate.set(p.date, []);
      byDate.get(p.date).push(p);
    }

    const inWindow = (planned || []).filter((p) => p.date >= start && p.date <= end);
    const done = inWindow.filter((p) => plannedIsDone(p, actIndex));
    const late = inWindow.filter((p) => p.date < today && !plannedIsDone(p, actIndex));
    return {
      weeks,
      byDate,
      start,
      end,
      total: inWindow.length,
      done: done.length,
      late: late.sort((a, b) => (a.date < b.date ? 1 : -1)),
    };
  }, [planned, actIndex, today]);

  /* próximos 7 dias: tipo de sessão por dia (para a faixa inferior) */
  const next7 = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const date = addDays(today, i);
        return { date, sessions: model.byDate.get(date) || [] };
      }),
    [model, today],
  );

  const upcoming = useMemo(
    () =>
      (planned || [])
        .filter((p) => p.date >= today && !plannedIsDone(p, actIndex))
        .sort((a, b) => (a.date > b.date ? 1 : -1)),
    [planned, actIndex, today],
  );

  if (planned === null) {
    return (
      <Card className="p-4">
        <div className="h-28 animate-pulse rounded-md" style={{ background: C.card2 }} />
      </Card>
    );
  }

  const suggestion =
    suggestions.find((s) => (planned || []).some((p) => p.id === s.id)) || null;
  const suggestionName = suggestion
    ? (planned || []).find((p) => p.id === suggestion.id)?.name
    : null;
  const pct = model.total ? (model.done / model.total) * 100 : 0;
  const typesShown = [...new Set((planned || []).map(planType))];

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Micro>
            {dayMonth(model.start)} — {dayMonth(model.end)} · plano Treinus
          </Micro>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
            <span className="numeral" style={{ fontSize: 34, lineHeight: 1 }}>
              {model.done}
            </span>
            <span className="text-sm" style={{ color: C.muted }}>
              de {model.total} sessões planeadas feitas
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {model.late.length > 0 && (
            <Chip tone="warn">
              {model.late.length} {model.late.length === 1 ? "em atraso" : "em atraso"}
            </Chip>
          )}
          {suggestion && <Chip tone="accent">sugestão de troca</Chip>}
          {onOpenTraining && (
            <button
              onClick={onOpenTraining}
              className="rounded-md px-2 py-0.5 text-[11px] font-semibold"
              style={{ background: C.glassStrong, color: C.text, border: `1px solid ${C.hair}` }}
            >
              ver plano
            </button>
          )}
        </div>
      </div>

      <div className="mt-2.5">
        <ProgressTrack
          pct={pct}
          color={model.late.length ? C.orange : C.teal}
          glow={model.late.length ? C.glowOrange : C.glowTeal}
          label="Progresso do plano"
        />
      </div>

      <div className="mt-3 grid gap-2.5 xl:relative xl:grid-cols-[minmax(0,1fr)_188px]">
        {/* ---- grelha de sessões: estica até à altura da linha (rail) ---- */}
        <div className="flex min-w-0 flex-col">
          <div className="flex-1 overflow-x-auto pb-1">
            <div className="grid h-full min-w-[780px] grid-cols-6 items-stretch gap-2.5">
              {model.weeks.map((w) => {
                const count = w.days.reduce((n, d) => n + (model.byDate.get(d)?.length || 0), 0);
                return (
                  <div key={w.from} className="well flex h-full flex-col p-2">
                    <div className="flex items-baseline justify-between gap-1">
                      <Micro className="whitespace-nowrap">{dayMonth(w.from)} – {dayMonth(w.to)}</Micro>
                      <span className="text-[11px]" style={{ color: C.muted }}>
                        {count || "—"}
                      </span>
                    </div>
                    <div className="mt-2 flex-1 space-y-2">
                      {w.days.map((d) => {
                        const sessions = model.byDate.get(d) || [];
                        const isToday = d === today;
                        return (
                          <div
                            key={d}
                            className="rounded-[6px] px-1.5 py-0.5"
                            style={{
                              border: `1px solid ${isToday ? C.teal : "transparent"}`,
                              background: isToday ? C.tealSoft : "transparent",
                            }}
                          >
                            <div className="flex h-[18px] items-center justify-between gap-1">
                              <span
                                className="text-[10px] font-semibold uppercase"
                                style={{ color: isToday ? C.teal : C.muted, letterSpacing: ".04em" }}
                              >
                                {WEEKDAYS[(new Date(`${d}T12:00:00`).getDay() + 6) % 7]}
                              </span>
                              <span
                                className="text-[10px]"
                                style={{ color: C.muted, fontVariantNumeric: "tabular-nums" }}
                              >
                                {d.slice(8, 10)}
                              </span>
                            </div>
                            {sessions.length === 0 ? (
                              <div className="mb-1.5 mt-1.5 h-[3px] rounded-full" style={{ background: C.hair }} />
                            ) : (
                              <div className="mb-1.5 mt-2 space-y-2">
                                {sessions.map((p) => (
                                  <SessionPill
                                    key={p.id}
                                    workout={p}
                                    done={plannedIsDone(p, actIndex)}
                                    late={p.date < today && !plannedIsDone(p, actIndex)}
                                  />
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

        </div>

        {/* ---- rail: absolute no track dos 188px — não define a altura da linha,
               cola à altura exata dos cards da semana (clipa o que exceder) ---- */}
        <div
          className="grid gap-2.5 overflow-hidden max-xl:mt-2.5 xl:absolute xl:inset-y-0 xl:right-0 xl:w-[188px]"
          style={{ gridTemplateRows: suggestion ? "auto minmax(0,1fr) auto" : "auto minmax(0,1fr)" }}
        >
          <RailPanel
            title="em atraso"
            aside={<span className="numeral" style={{ fontSize: 16 }}>{model.late.length}</span>}
          >
            {model.late.length === 0 ? (
              <p className="mt-1 text-[11px]" style={{ color: C.muted }}>nada em atraso</p>
            ) : (
              <ul className="mt-1.5 min-h-0 flex-1 space-y-1 overflow-hidden">
                {model.late.slice(0, 6).map((p) => (
                  <li key={p.id} className="flex items-baseline justify-between gap-1">
                    <span className="min-w-0 flex-1 truncate text-[11px]" style={{ color: C.text }}>
                      {cleanName(p.name)}
                    </span>
                    <span className="shrink-0 text-[10px]" style={{ color: C.muted }}>
                      {dayMonth(p.date)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </RailPanel>

          <RailPanel title="próximo treino" className="flex h-full min-h-0 flex-col">
            {upcoming.length === 0 ? (
              <p className="mt-1 text-[11px]" style={{ color: C.muted }}>sem treinos futuros</p>
            ) : (
              <ul className="mt-1.5 flex-1 space-y-1 overflow-hidden">
                {upcoming.slice(0, 6).map((p) => (
                  <li key={p.id} className="flex items-baseline justify-between gap-1">
                    <span className="min-w-0 flex-1 truncate text-[11px]" style={{ color: C.text }}>
                      {cleanName(p.name)}
                    </span>
                    <span className="shrink-0 text-[10px]" style={{ color: C.muted }}>
                      {dayMonth(p.date)}
                      {p.data?.time_min ? ` · ${p.data.time_min} min` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </RailPanel>

          {suggestion && (
            <RailPanel title="sugestão do sync">
              <p className="mt-1 text-[11px]" style={{ color: C.text }}>
                {suggestionName
                  ? `${cleanName(suggestionName)} → fácil`
                  : "trocar por um treino fácil"}
              </p>
              <p className="mt-0.5 text-[10px]" style={{ color: C.muted }}>
                {suggestion.reason || "prontidão baixa hoje"}
              </p>
            </RailPanel>
          )}
        </div>
      </div>

      {/* legenda por tipo (fora da grelha, para alinhar com os cards da semana) */}
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        {typesShown.map((t) => (
          <span key={t} className="flex items-center gap-1 text-[11px]" style={{ color: C.muted }}>
            <span
              className="inline-block h-1.5 w-1.5 rounded-full"
              style={{ background: solid(PLAN_TYPES[t].solid) }}
            />
            {PLAN_TYPES[t].label}
          </span>
        ))}
        <span className="flex items-center gap-1 text-[11px]" style={{ color: C.muted }}>
          <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: C.orangeInk }} />
          em atraso
        </span>
      </div>

      {/* ---- faixa dos próximos 7 dias ---- */}
      <div className="mt-3 border-t pt-2.5" style={{ borderColor: C.hair }}>
        <SectionHead title="Próximos 7 dias" />
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
          {next7.map(({ date, sessions }) => {
            const isToday = date === today;
            const first = sessions[0];
            const meta = first ? planTypeMeta(first) : null;
            return (
              <div
                key={date}
                className="well p-2"
                style={{
                  border: `1px solid ${isToday ? C.teal : "transparent"}`,
                  background: isToday ? C.tealSoft : C.glassStrong,
                }}
              >
                <div className="flex items-baseline justify-between gap-1">
                  <span className="text-[10px] font-semibold uppercase" style={{ color: isToday ? C.teal : C.muted, letterSpacing: ".04em" }}>
                    {WEEKDAYS[(new Date(`${date}T12:00:00`).getDay() + 6) % 7]}
                  </span>
                  <span className="text-[10px]" style={{ color: C.muted }}>{date.slice(8, 10)}</span>
                </div>
                <p className="mt-1.5 truncate text-[11px] font-semibold" style={{ color: meta ? solid(meta.ink) : C.muted }}>
                  {first ? PLAN_TYPES[planType(first)].label : "—"}
                </p>
                <div className="mt-1.5 h-[3px] rounded-full" style={{ background: meta ? solid(meta.soft) : C.hair }} />
              </div>
            );
          })}
        </div>
      </div>
    </Card>
  );
}
