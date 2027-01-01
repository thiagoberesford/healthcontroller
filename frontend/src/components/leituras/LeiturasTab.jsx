import React, { useEffect, useRef, useState } from "react";
import {
  fetchLeituras,
  persistLeituras,
  resetLeiturasSeed,
  zoteroPushRead,
  todayIso,
} from "../../lib/leituras.js";
import { sbReady } from "../../lib/api.js";
import { LChip, lx } from "./shared.jsx";
import Overview from "./Overview.jsx";
import BooksView from "./BooksView.jsx";
import ArticlesView from "./ArticlesView.jsx";
import GoalsView from "./GoalsView.jsx";
import CronogramaView from "./CronogramaView.jsx";

const VIEWS = [
  { id: "overview", label: "Visão geral" },
  { id: "leituras", label: "Leituras" },
  { id: "metas", label: "Metas" },
  { id: "cronograma", label: "Cronograma 2027" },
];

export default function LeiturasTab({ mode }) {
  const [state, setState] = useState(null);
  /* ref com o estado atual: permite aplicar updates sequenciais sem depender do
     setState updater (que o StrictMode invoca 2x e onde não deve haver efeitos) */
  const stateRef = useRef(null);
  /* deep-link da sub-vista: ?lview=leituras&lsub=livros (ou artigos) */
  const [view, setView] = useState(() => {
    const v = new URLSearchParams(window.location.search).get("lview");
    return ["overview", "leituras", "metas", "cronograma"].includes(v) ? v : "overview";
  });
  const [sub, setSub] = useState(() => {
    const s = new URLSearchParams(window.location.search).get("lsub");
    return s === "artigos" ? "artigos" : "livros";
  }); // dentro de "leituras": livros | artigos
  const [msg, setMsg] = useState(null);
  const [sbOn, setSbOn] = useState(false); // sessão Supabase ativa (Edge Functions em produção)

  useEffect(() => {
    sbReady().then((sb) => setSbOn(!!sb));
  }, []);

  const sincronizado = sbOn || mode === "backend";

  useEffect(() => {
    let alive = true;
    fetchLeituras().then((s) => {
      if (!alive) return;
      /* não deixar um load inicial tardio sobrescrever um estado mais recente
         (ex.: o utilizador já fez sync antes do GET inicial terminar) */
      const cur = stateRef.current;
      if (cur && (cur.updatedAt || "") >= (s.updatedAt || "")) return;
      stateRef.current = s;
      setState(s);
    });
    return () => {
      alive = false;
    };
  }, []);

  const flash = (m) => {
    setMsg(m);
    setTimeout(() => setMsg(null), 4000);
  };

  /* aplica um mutator ao estado e persiste (localStorage + PUT no backend) */
  const update = (mutator) => {
    const prev = stateRef.current;
    if (!prev) return;
    const next = mutator(prev);
    stateRef.current = next;
    setState(next);
    persistLeituras(next);
  };

  /* mudança de estado de um artigo → push para o Zotero (se houver key);
     se falhar, o artigo fica "Zotero (pendente)" e a mudança local mantém-se */
  const setArticleStatus = async (article, status) => {
    const finishedAt = status === "done" ? todayIso() : null;
    update((s) => ({
      ...s,
      articles: s.articles.map((a) => (a.id === article.id ? { ...a, status, finishedAt } : a)),
    }));
    if (!article.zotero?.key) return;
    const res = await zoteroPushRead(article, status === "done");
    if (!res.ok) {
      update((s) => ({
        ...s,
        articles: s.articles.map((a) =>
          a.id === article.id && a.zotero ? { ...a, zotero: { ...a.zotero, pushed: false } } : a,
        ),
      }));
      flash("Push para o Zotero falhou — ficou pendente (chip no artigo).");
    } else if (res.version != null) {
      update((s) => ({
        ...s,
        articles: s.articles.map((a) =>
          a.id === article.id && a.zotero
            ? { ...a, zotero: { ...a.zotero, pushed: true, version: res.version } }
            : a,
        ),
      }));
    }
  };

  const exportJson = () => {
    if (!state) return;
    const stamp = todayIso();
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `leituras-2027-${stamp}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const repor = () => {
    const seed = resetLeiturasSeed();
    persistLeituras(seed);
    setState(seed);
    flash("Dados de exemplo repostos.");
  };

  if (!state) {
    return <p className="py-6 text-sm text-slate-500">A carregar leituras…</p>;
  }

  return (
    <div className="leituras-scope min-w-0 space-y-5">
      {/* navegação própria da secção + badge de modo */}
      <div className="flex flex-wrap items-center gap-2">
        <nav className="flex flex-wrap gap-1.5" aria-label="Subsecções de Leituras 2027">
          {VIEWS.map((v) => {
            const on = view === v.id;
            return (
              <button
                key={v.id}
                onClick={() => setView(v.id)}
                aria-current={on ? "page" : undefined}
                className={`inline-flex h-9 items-center rounded-full border px-3 text-[12px] transition-colors sm:px-3.5 sm:text-[13px] ${
                  on
                    ? "border-slate-900 bg-slate-900 font-semibold text-white"
                    : "border-slate-300 bg-white font-medium text-slate-600 hover:bg-slate-50"
                }`}
              >
                {v.label}
              </button>
            );
          })}
        </nav>
        <span className="flex-1" />
        <LChip tone={sincronizado ? "ok" : "neutral"}>
          {sincronizado ? "sincronizado" : "local"}
        </LChip>
      </div>

      {view === "leituras" && (
        <div className="flex gap-1.5" role="tablist" aria-label="Tipo de leituras">
          {[
            { id: "livros", label: "Livros" },
            { id: "artigos", label: "Artigos" },
          ].map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={sub === t.id}
              onClick={() => setSub(t.id)}
              className={`inline-flex h-9 items-center rounded-lg px-3 text-[13px] font-semibold ${
                sub === t.id ? "bg-[#ffedd5] text-[#9a3412]" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      {msg && <p className="text-xs font-medium text-amber-700">{msg}</p>}

      {view === "overview" && <Overview state={state} onMarkArticleRead={setArticleStatus} />}
      {view === "leituras" && sub === "livros" && <BooksView state={state} update={update} />}
      {view === "leituras" && sub === "artigos" && (
        <ArticlesView state={state} update={update} onSetStatus={setArticleStatus} flash={flash} />
      )}
      {view === "metas" && <GoalsView state={state} update={update} />}
      {view === "cronograma" && <CronogramaView state={state} update={update} />}

      {/* rodapé da secção */}
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4">
        <button onClick={exportJson} className={lx.btnGhost}>
          Exportar dados (JSON)
        </button>
        <button onClick={repor} className={lx.btnGhost}>
          Repor dados de exemplo
        </button>
      </div>
    </div>
  );
}
