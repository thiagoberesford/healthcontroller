import React, { useMemo, useState } from "react";
import { MESES, daysUntil, fmtDatePt, makeId, todayIso } from "../../lib/leituras.js";
import { daysChip } from "./Overview.jsx";
import { LCard, LChip, LEmpty, LModal, LSectionTitle, lx } from "./shared.jsx";

const KIND_META = {
  prazo: { label: "prazo", tone: "bad" },
  meta: { label: "meta", tone: "accent" },
  evento: { label: "evento", tone: "info" },
};

function EventForm({ initial, onSave, onClose }) {
  const [f, setF] = useState({ title: "", date: todayIso(), kind: "evento", ...initial });
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  return (
    <div className="space-y-2.5">
      <input className={`${lx.input} w-full`} placeholder="Título *" value={f.title} onChange={set("title")} autoFocus />
      <div className="grid grid-cols-2 gap-2">
        <input className={lx.input} type="date" value={f.date} onChange={set("date")} />
        <select className={lx.input} value={f.kind} onChange={set("kind")}>
          <option value="prazo">prazo</option>
          <option value="meta">meta</option>
          <option value="evento">evento</option>
        </select>
      </div>
      <div className="flex justify-end gap-2 pt-1">
        <button className={lx.btnGhost} onClick={onClose}>
          Cancelar
        </button>
        <button
          className={lx.btnPrimary}
          disabled={!f.title.trim() || !f.date}
          onClick={() => {
            onSave({ id: initial?.id || makeId(), title: f.title.trim(), date: f.date, kind: f.kind });
            onClose();
          }}
        >
          Guardar
        </button>
      </div>
    </div>
  );
}

export default function CronogramaView({ state, update }) {
  const [edit, setEdit] = useState(null);
  const [apagar, setApagar] = useState(null);

  // 12 cartões de meses: livros planejados + prazos de artigos desse mês
  const meses = useMemo(
    () =>
      MESES.map((nome, i) => {
        const m = String(i + 1).padStart(2, "0");
        const livros = state.books.filter((b) => b.plannedMonth === i + 1);
        const prazos = state.articles.filter((a) => (a.deadline || "").startsWith(`2027-${m}`));
        return { nome, livros, prazos };
      }),
    [state.books, state.articles],
  );

  // linha do tempo vertical: prazos de artigos pendentes + marcos personalizados
  const timeline = useMemo(() => {
    const itens = [
      ...state.articles
        .filter((a) => a.status !== "done")
        .map((a) => ({ key: `art-${a.id}`, date: a.deadline, title: a.title, kind: "prazo", artigo: a })),
      ...state.timeline.map((e) => ({ key: `ev-${e.id}`, date: e.date, title: e.title, kind: e.kind, evento: e })),
    ];
    return itens.sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  }, [state.articles, state.timeline]);

  const saveEvent = (e) =>
    update((s) => ({
      ...s,
      timeline: s.timeline.some((x) => x.id === e.id)
        ? s.timeline.map((x) => (x.id === e.id ? e : x))
        : [...s.timeline, e],
    }));

  return (
    <div className="space-y-5">
      {/* 12 meses */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {meses.map((mes, i) => (
          <LCard key={mes.nome} className="p-3.5">
            <div className="flex items-center justify-between">
              <p className="text-[13px] font-semibold capitalize text-slate-900">{mes.nome}</p>
              <span className="font-mono text-[11px] text-slate-400">{String(i + 1).padStart(2, "0")}</span>
            </div>
            <div className="mt-2 flex gap-1.5">
              <LChip tone={mes.livros.length ? "info" : "neutral"}>
                {mes.livros.length} livro{mes.livros.length === 1 ? "" : "s"} planejado{mes.livros.length === 1 ? "" : "s"}
              </LChip>
              <LChip tone={mes.prazos.length ? "warn" : "neutral"}>
                {mes.prazos.length} prazo{mes.prazos.length === 1 ? "" : "s"}
              </LChip>
            </div>
            {(mes.livros.length > 0 || mes.prazos.length > 0) && (
              <ul className="mt-2 space-y-1">
                {mes.livros.slice(0, 3).map((b) => (
                  <li key={b.id} className="truncate text-[11px] text-slate-600" title={b.title}>
                    · {b.title}
                  </li>
                ))}
                {mes.prazos.slice(0, 3).map((a) => (
                  <li key={a.id} className="truncate text-[11px] text-slate-600" title={a.title}>
                    · prazo: {a.title}
                  </li>
                ))}
                {mes.livros.length + mes.prazos.length > 6 && (
                  <li className="text-[11px] text-slate-400">+ {mes.livros.length + mes.prazos.length - 6} …</li>
                )}
              </ul>
            )}
          </LCard>
        ))}
      </div>

      {/* linha do tempo vertical */}
      <LCard className="p-4">
        <LSectionTitle aside={<button className={lx.btnPrimary} onClick={() => setEdit({})}>Novo marco</button>}>
          Linha do tempo
        </LSectionTitle>
        {timeline.length === 0 ? (
          <LEmpty>Sem prazos pendentes nem marcos — adiciona um marco personalizado.</LEmpty>
        ) : (
          <ol className="relative ml-2 space-y-3 border-l-2 border-slate-200 pl-4">
            {timeline.map((it) => {
              const meta = KIND_META[it.kind] || KIND_META.evento;
              const chip = it.artigo ? daysChip(daysUntil(it.date)) : null;
              return (
                <li key={it.key} className="relative">
                  <span
                    className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white"
                    style={{ background: it.artigo ? "#dc2626" : it.kind === "meta" ? "#ea580c" : "#0284c7" }}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="w-24 shrink-0 font-mono text-[11px] text-slate-500">{fmtDatePt(it.date)}</span>
                    <LChip tone={meta.tone}>{meta.label}</LChip>
                    {chip && <LChip tone={chip.tone}>{chip.label}</LChip>}
                    <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-slate-900" title={it.title}>
                      {it.title}
                    </span>
                    {it.evento && (
                      <>
                        <button className={lx.btnGhost} onClick={() => setEdit(it.evento)}>
                          editar
                        </button>
                        <button className={lx.btnDanger} onClick={() => setApagar(it.evento)}>
                          apagar
                        </button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </LCard>

      {edit !== null && (
        <LModal title={edit.id ? "Editar marco" : "Novo marco"} onClose={() => setEdit(null)}>
          <EventForm initial={edit.id ? edit : undefined} onSave={saveEvent} onClose={() => setEdit(null)} />
        </LModal>
      )}
      {apagar && (
        <LModal title="Apagar marco?" onClose={() => setApagar(null)}>
          <p className="text-sm text-slate-700">
            Queres apagar <strong>{apagar.title}</strong>?
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <button className={lx.btnGhost} onClick={() => setApagar(null)}>
              Cancelar
            </button>
            <button
              className="rounded-lg bg-rose-600 px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-rose-700"
              onClick={() => {
                update((s) => ({ ...s, timeline: s.timeline.filter((e) => e.id !== apagar.id) }));
                setApagar(null);
              }}
            >
              Apagar
            </button>
          </div>
        </LModal>
      )}
    </div>
  );
}
