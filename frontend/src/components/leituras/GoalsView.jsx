import React, { useState } from "react";
import { addDaysIso, daysUntil, isoWeekOf, makeId, todayIso } from "../../lib/leituras.js";
import { LCard, LChip, LModal, LProgress, LSectionTitle, lx } from "./shared.jsx";

const META_ANUAL = 52;
const META_SEMANAL = 1;
const META_TOTAL_ARTIGOS = 122; // ~1 a cada 3 dias
const META_RITMO_30D = 10; // 30 dias / 3

function mondayOfWeek() {
  const t = todayIso();
  const [y, m, d] = t.split("-").map(Number);
  const dow = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
  return addDaysIso(t, -dow);
}

function GoalCard({ title, current, target, hint, tone = "accent" }) {
  const pct = target > 0 ? (current / target) * 100 : 0;
  return (
    <LCard className="p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[13px] font-semibold text-slate-900">{title}</p>
        <LChip tone={pct >= 100 ? "ok" : tone}>{Math.round(Math.min(100, pct))}%</LChip>
      </div>
      <div className="mt-2 flex items-baseline gap-1">
        <span className="font-mono text-[22px] font-semibold leading-none text-slate-900">{current}</span>
        <span className="text-[11px] text-slate-500">/ {target}</span>
      </div>
      <div className="mt-2">
        <LProgress pct={pct} color={pct >= 100 ? "#059669" : "#ea580c"} label={title} />
      </div>
      {hint && <p className="mt-1.5 text-[11px] text-slate-500">{hint}</p>}
    </LCard>
  );
}

function CustomGoalEditor({ goal, onSave, onClose }) {
  const [f, setF] = useState({ title: goal?.title || "", target: goal?.target ?? 1 });
  return (
    <div className="space-y-2.5">
      <input
        className={`${lx.input} w-full`}
        placeholder="Título da meta *"
        value={f.title}
        onChange={(e) => setF((p) => ({ ...p, title: e.target.value }))}
        autoFocus
      />
      <input
        className={lx.input}
        type="number"
        min="1"
        step="1"
        value={f.target}
        onChange={(e) => setF((p) => ({ ...p, target: Number(e.target.value) || 1 }))}
        title="Objetivo"
      />
      <div className="flex justify-end gap-2 pt-1">
        <button className={lx.btnGhost} onClick={onClose}>
          Cancelar
        </button>
        <button
          className={lx.btnPrimary}
          disabled={!f.title.trim()}
          onClick={() => {
            onSave({ ...(goal || { id: makeId(), kind: "custom" }), title: f.title.trim(), target: Number(f.target) || 1 });
            onClose();
          }}
        >
          Guardar
        </button>
      </div>
    </div>
  );
}

export default function GoalsView({ state, update }) {
  const [edit, setEdit] = useState(null); // null | {} (nova) | goal
  const today = todayIso();
  const weekStart = mondayOfWeek();
  const week = isoWeekOf(today);
  const d30 = addDaysIso(today, -30);

  const auto = [
    {
      title: "Livros esta semana (ISO)",
      current: state.books.filter((b) => b.status === "done" && b.finishedAt && b.finishedAt >= weekStart && b.finishedAt <= today).length,
      target: META_SEMANAL,
      hint: `semana ISO ${week} de 2027 · começou a ${weekStart}`,
    },
    {
      title: "Total de livros no ano",
      current: state.books.filter((b) => b.status === "done" && (b.finishedAt || "").startsWith("2027")).length,
      target: META_ANUAL,
      hint: "livros terminados em 2027",
    },
    {
      title: "Artigos lidos no total",
      current: state.articles.filter((a) => a.status === "done").length,
      target: META_TOTAL_ARTIGOS,
      hint: "todos os artigos alguma vez marcados como lidos",
    },
    {
      title: "Ritmo: 1 artigo a cada 3 dias",
      current: state.articles.filter((a) => a.status === "done" && a.finishedAt && a.finishedAt >= d30 && a.finishedAt <= today).length,
      target: META_RITMO_30D,
      hint: `artigos lidos nos últimos 30 dias (desde ${d30})`,
    },
  ];

  const custom = state.goals.filter((g) => g.kind === "custom");

  const bump = (g, delta) =>
    update((s) => ({
      ...s,
      goals: s.goals.map((x) => (x.id === g.id ? { ...x, current: Math.max(0, Math.min(x.target, x.current + delta)) } : x)),
    }));

  return (
    <div className="space-y-5">
      <div>
        <LSectionTitle>Automáticas (calculadas a partir das leituras)</LSectionTitle>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {auto.map((g) => (
            <GoalCard key={g.title} {...g} />
          ))}
        </div>
      </div>

      <div>
        <LSectionTitle aside={<button className={lx.btnPrimary} onClick={() => setEdit({})}>Nova meta</button>}>
          Personalizadas (progresso manual)
        </LSectionTitle>
        {custom.length === 0 ? (
          <LCard className="p-4">
            <p className="py-1 text-xs text-slate-500">Sem metas personalizadas — cria uma com "Nova meta".</p>
          </LCard>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {custom.map((g) => (
              <LCard key={g.id} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[13px] font-semibold text-slate-900">{g.title}</p>
                  <LChip tone="neutral">manual</LChip>
                </div>
                <div className="mt-2 flex items-baseline gap-1">
                  <span className="font-mono text-[22px] font-semibold leading-none text-slate-900">{g.current}</span>
                  <span className="text-[11px] text-slate-500">/ {g.target}</span>
                </div>
                <div className="mt-2">
                  <LProgress pct={g.target > 0 ? (g.current / g.target) * 100 : 0} color="#0d9488" label={g.title} />
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <button className={lx.btnGhost} onClick={() => bump(g, -1)} disabled={g.current <= 0}>
                    −1
                  </button>
                  <button className={lx.btnGhost} onClick={() => bump(g, 1)} disabled={g.current >= g.target}>
                    +1
                  </button>
                  <button className={lx.btnGhost} onClick={() => setEdit(g)}>
                    editar
                  </button>
                  <button
                    className={lx.btnDanger}
                    onClick={() => update((s) => ({ ...s, goals: s.goals.filter((x) => x.id !== g.id) }))}
                  >
                    apagar
                  </button>
                </div>
              </LCard>
            ))}
          </div>
        )}
      </div>

      {edit !== null && (
        <LModal title={edit.id ? "Editar meta" : "Nova meta"} onClose={() => setEdit(null)}>
          <CustomGoalEditor
            goal={edit.id ? edit : null}
            onSave={(g) =>
              update((s) => ({
                ...s,
                goals: s.goals.some((x) => x.id === g.id)
                  ? s.goals.map((x) => (x.id === g.id ? { ...x, title: g.title, target: g.target } : x))
                  : [...s.goals, g],
              }))
            }
            onClose={() => setEdit(null)}
          />
        </LModal>
      )}
    </div>
  );
}
