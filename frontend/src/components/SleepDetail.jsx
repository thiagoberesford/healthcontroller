import React from "react";
import { C } from "../theme.js";
import { Modal, Ring } from "./ui.jsx";
import { fmtDate } from "../lib/garmin.js";

const fmtSleep = (h) => {
  const m = Math.round(h * 60);
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
};
const fmtMinutes = (m) =>
  `${Math.floor(m / 60)}h${String(Math.round(m) % 60).padStart(2, "0")}`;

/* estágios = os intervalos da noite (minutos) — ordem do mais profundo ao acordado */
const STAGES = [
  { key: "deepMin", label: "profundo", color: C.blue },
  { key: "lightMin", label: "leve", color: C.teal },
  { key: "remMin", label: "REM", color: C.purple },
  { key: "awakeMin", label: "acordado", color: C.orange },
];

/* Detalhe do sono ao clicar no card: anéis (horas + nota), horas por intervalo
   (estágio), outros dados da noite e as últimas noites acumuladas. */
export default function SleepDetail({ day, series, onClose }) {
  const stages = STAGES.map((s) => ({ ...s, min: day[s.key] || 0 })).filter((s) => s.min > 0);
  const stageTotal = stages.reduce((s, x) => s + x.min, 0);
  const hoursPct = day.sleepHours ? Math.min(100, (day.sleepHours / 9) * 100) : 0;
  const score = day.sleepScore ?? null;
  const nights = [...(series || [])]
    .reverse()
    .filter((d) => d.sleepHours)
    .slice(0, 10);

  return (
    <Modal onClose={onClose} labelledBy="sleep-detail-title" maxW="max-w-lg">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h2 id="sleep-detail-title" className="text-lg font-bold" style={{ color: C.text }}>
            Sono · {fmtDate(day.date)}
          </h2>
          <p className="text-xs" style={{ color: C.muted }}>
            última noite completa registada
          </p>
        </div>
        <button
          onClick={onClose}
          className="rounded-lg px-3 py-1.5 text-sm font-semibold"
          style={{ background: C.card2, border: `1px solid ${C.border}`, color: C.muted }}
        >
          Fechar
        </button>
      </div>

      <div className="flex items-center gap-4">
        <Ring size={92} stroke={8} value={hoursPct} color={C.purple} glow={C.glowPurple} label="horas de sono">
          <span className="numeral" style={{ fontSize: 17, lineHeight: 1 }}>
            {day.sleepHours ? fmtSleep(day.sleepHours) : "—"}
          </span>
          <span className="mt-0.5 text-[9px]" style={{ color: C.muted }}>horas</span>
        </Ring>
        <Ring size={92} stroke={8} value={score ?? 0} color={C.blue} glow={C.glowBlue} label="pontuação do sono">
          <span className="numeral" style={{ fontSize: 17, lineHeight: 1 }}>
            {score != null ? Math.round(score) : "—"}
          </span>
          <span className="mt-0.5 text-[9px]" style={{ color: C.muted }}>/100</span>
        </Ring>
        <div className="min-w-0 flex-1">
          {day.sleepEfficiency != null && (
            <p className="text-[12px]" style={{ color: C.text }}>
              eficiência <b>{Math.round(day.sleepEfficiency)}%</b>
            </p>
          )}
          {day.sleepOnsetMin != null && (
            <p className="mt-0.5 text-[11px]" style={{ color: C.muted }}>
              adormeceu em {Math.round(day.sleepOnsetMin)} min
            </p>
          )}
          {day.hrv != null && (
            <p className="mt-0.5 text-[11px]" style={{ color: C.muted }}>
              HRV noite {Math.round(day.hrv)} ms
            </p>
          )}
          {day.restingHr != null && (
            <p className="mt-0.5 text-[11px]" style={{ color: C.muted }}>
              FC repouso {Math.round(day.restingHr)} bpm
            </p>
          )}
        </div>
      </div>

      {stageTotal > 0 && (
        <div className="mt-4 border-t pt-3" style={{ borderColor: C.hair }}>
          <p className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: C.muted }}>
            horas em cada intervalo · {fmtMinutes(stageTotal)}
          </p>
          <div className="mt-2 space-y-2">
            {stages.map((s) => (
              <div key={s.key}>
                <div className="flex items-baseline justify-between gap-2 text-[12px]">
                  <span className="flex items-center gap-1.5" style={{ color: C.text }}>
                    <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: s.color }} />
                    {s.label}
                  </span>
                  <span style={{ color: C.muted }}>
                    {fmtMinutes(s.min)} · {Math.round((s.min / stageTotal) * 100)}%
                  </span>
                </div>
                <div
                  className="mt-1 h-1.5 overflow-hidden rounded-full"
                  style={{ background: C.track }}
                  role="img"
                  aria-label={`${s.label}: ${fmtMinutes(s.min)}`}
                >
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${(s.min / stageTotal) * 100}%`, background: s.color }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {nights.length > 1 && (
        <div className="mt-4 border-t pt-3" style={{ borderColor: C.hair }}>
          <p className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: C.muted }}>
            últimas noites
          </p>
          <div className="mt-2 space-y-1">
            {nights.map((n) => (
              <div
                key={n.date}
                className="flex items-center justify-between rounded-lg px-2 py-1.5 text-[12px]"
                style={{ background: n.date === day.date ? C.glassStrong : "transparent" }}
              >
                <span style={{ color: C.text }}>{fmtDate(n.date)}</span>
                <span style={{ color: C.muted }}>
                  {fmtSleep(n.sleepHours)} h
                  {n.sleepScore != null && (
                    <span style={{ color: C.blue }}> · nota {Math.round(n.sleepScore)}</span>
                  )}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}
