import React, { useEffect, useRef, useState } from "react";
import { Card, Micro, Modal } from "./ui.jsx";
import { C } from "../theme.js";
import { api } from "../lib/api.js";
import { searchExercises, exercisesByCategory, listCategories } from "../lib/wger.js";

/* Biblioteca de exercícios wger (API pública, PT) + "os meus exercícios" guardados. */
export default function ExerciseLibrary({ onClose, refreshKey }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState(null);
  const [sel, setSel] = useState(null);
  const [mine, setMine] = useState([]);
  const [msg, setMsg] = useState(null);
  const [tab, setTab] = useState("pesquisar"); // pesquisar | meus
  const [cats, setCats] = useState([]);
  const timer = useRef(null);

  useEffect(() => {
    api.listCustomExercises().then(setMine);
    listCategories().then(setCats).catch(() => {});
  }, [refreshKey]);

  const run = (term) => {
    if (!term.trim()) {
      setResults(null);
      return;
    }
    setLoading(true);
    setErr(null);
    searchExercises(term.trim())
      .then((r) => {
        setResults(r);
        setLoading(false);
      })
      .catch((e) => {
        setErr(`wger indisponível (${e.message})`);
        setLoading(false);
      });
  };

  const onQ = (v) => {
    setQ(v);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => run(v), 350);
  };

  const byCat = (id) => {
    setLoading(true);
    exercisesByCategory(id)
      .then((r) => {
        setResults(r);
        setLoading(false);
      })
      .catch((e) => {
        setErr(`wger indisponível (${e.message})`);
        setLoading(false);
      });
  };

  const saveMine = async (ex) => {
    if (mine.some((m) => m.wger_id === ex.id)) {
      setMsg("já está nos teus exercícios");
      setTimeout(() => setMsg(null), 2000);
      return;
    }
    const saved = await api.addCustomExercise({
      wger_id: ex.id,
      name: ex.name,
      category: ex.category,
      muscles: ex.musclesPt || ex.muscles,
      equipment: ex.equipment,
      description: ex.description,
      image_url: ex.image,
    });
    if (saved) {
      setMine((m) => [saved, ...m]);
      setMsg("guardado nos teus exercícios");
    } else setMsg("falhou ao guardar");
    setTimeout(() => setMsg(null), 2200);
  };

  const delMine = async (id) => {
    const ok = await api.deleteCustomExercise(id);
    if (ok) setMine((m) => m.filter((x) => x.id !== id));
  };

  const list = tab === "meus" ? mine : results;

  return (
    <Modal onClose={onClose} labelledBy="ex-lib-title">
      <div className="flex max-h-[70vh] flex-col">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 id="ex-lib-title" className="text-base font-semibold" style={{ color: C.text }}>
            Biblioteca de exercícios
          </h3>
          <button onClick={onClose} className="text-lg leading-none" style={{ color: C.muted }} aria-label="Fechar">×</button>
        </div>

        <div className="mb-2 flex gap-1.5">
          {[
            { id: "pesquisar", label: "Pesquisar (wger PT)" },
            { id: "meus", label: `Os meus (${mine.length})` },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className="rounded-lg px-3 py-1.5 text-xs font-semibold"
              style={{
                background: tab === t.id ? C.teal : C.glassStrong,
                color: tab === t.id ? C.accentInk : C.muted,
                border: `1px solid ${tab === t.id ? C.teal : C.hair}`,
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === "pesquisar" && (
          <>
            <input
              autoFocus
              value={q}
              onChange={(e) => onQ(e.target.value)}
              placeholder="Ex: agachamento, remada, prancha…"
              className="mb-2 w-full rounded-lg px-3 py-2 text-sm outline-none"
              style={{ background: C.glassStrong, border: `1px solid ${C.hair}`, color: C.text }}
            />
            {cats.length > 0 && !q.trim() && (
              <div className="mb-2 flex flex-wrap gap-1.5">
                {cats.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => byCat(c.id)}
                    className="rounded-md px-2 py-1 text-[11px]"
                    style={{ background: C.glassStrong, color: C.muted, border: `1px solid ${C.hair}` }}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {msg && <p className="mb-2 text-[11px]" style={{ color: C.teal }}>{msg}</p>}
        {err && <p className="mb-2 text-[11px]" style={{ color: C.orange }}>{err}</p>}

        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          {loading && <p className="py-4 text-xs" style={{ color: C.muted }}>A pesquisar…</p>}
          {!loading && list === null && tab === "pesquisar" && (
            <p className="py-4 text-xs" style={{ color: C.muted }}>
              Pesquisa na wger (989+ exercícios em português) ou filtra por categoria.
            </p>
          )}
          {!loading && tab === "meus" && mine.length === 0 && (
            <p className="py-4 text-xs" style={{ color: C.muted }}>
              Ainda não guardaste exercícios. Pesquisa e toca em "guardar" num resultado.
            </p>
          )}
          <div className="space-y-1.5">
            {(list || []).map((ex) => (
              <button
                key={ex.id ?? ex.wger_id}
                onClick={() => setSel(ex)}
                className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors"
                style={{ background: sel?.id === (ex.id ?? ex.wger_id) ? C.glassStrong : "transparent", border: `1px solid ${sel?.id === (ex.id ?? ex.wger_id) ? C.hair : "transparent"}` }}
              >
                {ex.image || ex.image_url ? (
                  <img src={ex.image || ex.image_url} alt="" loading="lazy" className="h-10 w-10 shrink-0 rounded-md object-cover" style={{ border: `1px solid ${C.hair}` }} />
                ) : (
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-[11px] font-semibold" style={{ background: C.glassStrong, color: C.teal, border: `1px solid ${C.hair}` }}>
                    {ex.name.slice(0, 2).toUpperCase()}
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold" style={{ color: C.text }}>{ex.name}</span>
                  <span className="block truncate text-[11px]" style={{ color: C.muted }}>
                    {[ex.category, ex.muscles || ex.musclesPt, ex.equipment].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="text-[11px]" style={{ color: C.muted }}>ver</span>
              </button>
            ))}
          </div>
        </div>

        {sel && (
          <div className="mt-3 rounded-xl p-3" style={{ background: C.glassStrong, border: `1px solid ${C.hair}` }}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-semibold" style={{ color: C.text }}>{sel.name}</p>
                <Micro>{[sel.category, sel.muscles || sel.musclesPt, sel.equipment].filter(Boolean).join(" · ")}</Micro>
              </div>
              <div className="flex shrink-0 gap-1.5">
                {tab === "pesquisar" && (
                  <button
                    onClick={() => saveMine(sel)}
                    className="rounded-md px-2.5 py-1 text-[11px] font-semibold"
                    style={{ background: C.teal, color: C.accentInk }}
                  >
                    guardar
                  </button>
                )}
                {tab === "meus" && (
                  <button
                    onClick={() => {
                      delMine(sel.id);
                      setSel(null);
                    }}
                    className="rounded-md px-2.5 py-1 text-[11px] font-semibold"
                    style={{ color: C.red, border: `1px solid ${C.hair}` }}
                  >
                    remover
                  </button>
                )}
                <button onClick={() => setSel(null)} className="rounded-md px-2 py-1 text-[11px]" style={{ color: C.muted, border: `1px solid ${C.hair}` }}>
                  fechar
                </button>
              </div>
            </div>
            {sel.description && (
              <p className="mt-2 max-h-32 overflow-y-auto text-xs leading-relaxed" style={{ color: C.muted }}>
                {sel.description}
              </p>
            )}
            {(sel.images?.length > 1 || (sel.image && sel.images?.length > 1)) && (
              <div className="mt-2 flex gap-1.5 overflow-x-auto">
                {(sel.images || [sel.image]).map((src) => (
                  <img key={src} src={src} alt="" loading="lazy" className="h-20 rounded-md object-cover" style={{ border: `1px solid ${C.hair}` }} />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
