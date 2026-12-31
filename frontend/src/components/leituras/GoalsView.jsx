import React, { useState } from "react";
import { diasCorridos2027, makeId, pace, todayIso } from "../../lib/leituras.js";
import { LCard, LChip, LModal, LProgress, LSectionTitle, lx } from "./shared.jsx";

const META_ANUAL = 52; // livros em 2027
const META_DIAS_POR_LIVRO = 7; // 1 livro por semana
const META_DIAS_POR_ARTIGO = 3; // 1 artigo a cada 3 dias

/* sem dados suficientes ainda → neutro; dentro da meta → ok; perto → warn; fora → bad */
function paceTone(p, meta, warn) {
  if (p == null) return "neutral";
  if (p <= meta) return "ok";
  if (p <= warn) return "warn";
  return "bad";
}
const PACE_LABEL = { ok: "na meta", warn: "perto", bad: "fora da meta", neutral: "sem dados" };

/* cartão de ritmo: dias corridos de 2027 / nº lido, comparado com a meta em
   dias por item (ex.: até 25/02 → 55 dias corridos; 6 livros → 55/6 ≈ 9,2
   dias/livro vs meta de 7) */
function PaceCard({ title, p, meta, warn, unit, hint }) {
  const tone = paceTone(p, meta, warn);
  /* barra: 100% = mesmo no limiar da meta; menos é melhor */
  const pct = p == null ? 0 : Math.min(100, (meta / p) * 100);
  return (
    <LCard className="p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[13px] font-semibold text-slate-900">{title}</p>
        <LChip tone={tone}>{PACE_LABEL[tone]}</LChip>
      </div>
      <div className="mt-2 flex items-baseline gap-1">
        <span className="font-mono text-[22px] font-semibold leading-none text-slate-900">
          {p == null ? "—" : p.toFixed(1)}
        </span>
        <span className="text-[11px] text-slate-500">{unit}</span>
      </div>
      <div className="mt-2">
        <LProgress pct={pct} color={tone === "ok" ? "#059669" : tone === "warn" ? "#d97706" : tone === "bad" ? "#e11d48" : "#ea580c"} label={title} />
      </div>
      {hint && <p className="mt-1.5 text-[11px] text-slate-500">{hint}</p>}
    </LCard>
  );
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

  const doneLivros2027 = state.books.filter((b) => b.status === "done" && (b.finishedAt || "").startsWith("2027")).length;
  const doneArtigos2027 = state.articles.filter((a) => a.status === "done" && (a.finishedAt || "").startsWith("2027")).length;
  /* ritmo real: dias corridos de 2027 / nº lido (25/02/2027 → 55 dias) */
  const dias = diasCorridos2027();
  const paceLivros = pace(dias, doneLivros2027);
  const paceArtigos = pace(dias, doneArtigos2027);

  const custom = state.goals.filter((g) => g.kind === "custom");

  const bump = (g, delta) =>
    update((s) => ({
      ...s,
      goals: s.goals.map((x) => (x.id === g.id ? { ...x, current: Math.max(0, Math.min(x.target, x.current + delta)) } : x)),
    }));

  return (
    <div className="space-y-5">
      <div>
        <LSectionTitle aside={<LChip tone="neutral">{dias} dias corridos em 2027</LChip>}>
          Automáticas (calculadas a partir das leituras)
        </LSectionTitle>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <GoalCard
            title="Livros lidos em 2027"
            current={doneLivros2027}
            target={META_ANUAL}
            hint="meta anual: 1 livro por semana (52)"
          />
          <PaceCard
            title="Ritmo de livros"
            p={paceLivros}
            meta={META_DIAS_POR_LIVRO}
            warn={10}
            unit={`dias/livro · meta ${META_DIAS_POR_LIVRO}`}
            hint={`${dias} dias corridos / ${doneLivros2027} livro(s) lido(s)`}
          />
          <PaceCard
            title="Ritmo de artigos"
            p={paceArtigos}
            meta={META_DIAS_POR_ARTIGO}
            warn={5}
            unit={`dias/artigo · meta ${META_DIAS_POR_ARTIGO}`}
            hint={`${dias} dias corridos / ${doneArtigos2027} artigo(s) lido(s)`}
          />
          <GoalCard
            title="Artigos lidos em 2027"
            current={doneArtigos2027}
            target={Math.max(1, Math.round(dias / META_DIAS_POR_ARTIGO))}
            hint="referência: 1 artigo a cada 3 dias desde 1 de jan"
            tone="info"
          />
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
