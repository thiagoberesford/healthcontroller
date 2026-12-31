import React, { useMemo, useState } from "react";
import {
  addDaysIso,
  daysUntil,
  fmtDatePt,
  makeId,
  tipoLabel,
  todayIso,
  zoteroPull,
  zoteroTest,
  persistLeituras,
} from "../../lib/leituras.js";
import { daysChip } from "./Overview.jsx";
import { LCard, LChip, LEmpty, LModal, lx } from "./shared.jsx";

const PRIORITY_META = {
  alta: { label: "alta", tone: "bad" },
  media: { label: "média", tone: "warn" },
  baixa: { label: "baixa", tone: "neutral" },
};
const STATUS_OPTS = [
  ["todo", "A ler"],
  ["reading", "A ler agora"],
  ["done", "Lido"],
];

const emptyArticle = () => ({
  id: makeId(),
  title: "",
  authors: "",
  source: "",
  link: "",
  deadline: addDaysIso(todayIso(), 3),
  priority: "media",
  status: "todo",
  finishedAt: null,
  notes: "",
  zotero: null,
});

function ArticleForm({ initial, onSave, onClose }) {
  const [f, setF] = useState({ ...emptyArticle(), ...initial });
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const save = () => {
    if (!f.title.trim()) return;
    onSave({ ...f, title: f.title.trim(), authors: f.authors.trim(), source: f.source.trim(), link: f.link.trim(), notes: f.notes.trim() });
    onClose();
  };
  return (
    <div className="space-y-2.5">
      <input className={`${lx.input} w-full`} placeholder="Título *" value={f.title} onChange={set("title")} autoFocus />
      <input className={lx.input} placeholder="Autores" value={f.authors} onChange={set("authors")} />
      <div className="grid grid-cols-2 gap-2">
        <input className={lx.input} placeholder="Fonte (revista/site)" value={f.source} onChange={set("source")} />
        <input className={lx.input} placeholder="Link" value={f.link} onChange={set("link")} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <input className={lx.input} type="date" value={f.deadline || ""} onChange={set("deadline")} title="Prazo (AAAA-MM-DD)" />
        <select className={lx.input} value={f.priority} onChange={set("priority")} title="Prioridade">
          <option value="alta">alta</option>
          <option value="media">média</option>
          <option value="baixa">baixa</option>
        </select>
      </div>
      <textarea className={`${lx.input} w-full`} rows={2} placeholder="Notas" value={f.notes} onChange={set("notes")} />
      <div className="flex justify-end gap-2 pt-1">
        <button className={lx.btnGhost} onClick={onClose}>
          Cancelar
        </button>
        <button className={lx.btnPrimary} onClick={save} disabled={!f.title.trim()}>
          Guardar
        </button>
      </div>
    </div>
  );
}

function BulkArticles({ onAdd, onClose }) {
  const [text, setText] = useState("");
  const [erro, setErro] = useState(null);
  const parse = () => {
    const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
    const arts = [];
    for (const l of lines) {
      const parts = l.split("|").map((p) => p.trim());
      const [title, authors = "", fonte = "", prazo = "", prio = ""] = parts;
      if (!title) {
        setErro(`Linha sem título: "${l}"`);
        return;
      }
      arts.push({
        ...emptyArticle(),
        id: makeId(),
        title,
        authors,
        source: fonte,
        deadline: prazo || addDaysIso(todayIso(), 3), // prazo vazio = hoje + 3 dias
        priority: /alta/i.test(prio) ? "alta" : /baixa/i.test(prio) ? "baixa" : "media",
      });
    }
    onAdd(arts);
    onClose();
  };
  return (
    <div className="space-y-2.5">
      <textarea
        className={`${lx.input} w-full font-mono text-xs`}
        rows={8}
        placeholder={"Um por linha: Título | Autores | Fonte | Prazo AAAA-MM-DD | Prioridade\nEx.: Artigo X | Silva, A. | Nature | 2027-02-15 | alta"}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setErro(null);
        }}
        autoFocus
      />
      <p className="text-[11px] text-slate-500">Só o título é obrigatório. Prazo vazio = hoje + 3 dias.</p>
      {erro && <p className="text-xs font-medium text-rose-700">{erro}</p>}
      <div className="flex justify-end gap-2">
        <button className={lx.btnGhost} onClick={onClose}>
          Cancelar
        </button>
        <button className={lx.btnPrimary} onClick={parse} disabled={!text.trim()}>
          Adicionar
        </button>
      </div>
    </div>
  );
}

function ZoteroPanel({ state, update, flash }) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const testar = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await zoteroTest();
      setMsg({ ok: r.ok, text: r.msg });
    } catch (e) {
      setMsg({ ok: false, text: `erro: ${e?.message || e}` });
    } finally {
      setBusy(false);
    }
  };

  const sync = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await zoteroPull(state);
      if (r.ok) {
        update(() => r.state);
        await persistLeituras(r.state);
        setMsg({ ok: true, text: r.msg });
        flash(r.msg);
      } else {
        setMsg({ ok: false, text: r.msg });
      }
    } catch (e) {
      setMsg({ ok: false, text: `erro ao sincronizar: ${e?.message || e}` });
    } finally {
      setBusy(false);
    }
  };

  return (
    <LCard className="overflow-hidden">
      <button
        className="flex w-full items-center justify-between px-4 py-3 text-left"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span className="text-[13px] font-semibold text-slate-900">Sincronização Zotero</span>
        <span className={`text-xs font-medium text-slate-500`}>{open ? "fechar ▲" : "abrir ▼"}</span>
      </button>
      {open && (
        <div className="space-y-2.5 border-t border-slate-200 px-4 py-3">
          <p className="text-[11px] text-slate-500">
            A chave da API fica só no servidor (backend/.env) — nunca nesta página. O pull junta os itens da tua
            biblioteca (ou collection) como artigos; a etiqueta "lido" no Zotero marca o artigo como lido aqui.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button className={lx.btnGhost} onClick={testar} disabled={busy}>
              Testar ligação
            </button>
            <button className={lx.btnPrimary} onClick={sync} disabled={busy}>
              Sincronizar agora
            </button>
            {msg && (
              <LChip tone={msg.ok ? "ok" : "bad"}>{msg.text}</LChip>
            )}
          </div>
        </div>
      )}
    </LCard>
  );
}

export default function ArticlesView({ state, update, onSetStatus, flash }) {
  const [q, setQ] = useState("");
  const [filtro, setFiltro] = useState("pendentes"); // pendentes | todos | todo | reading | done
  const [prio, setPrio] = useState("todas");
  const [pasta, setPasta] = useState("todas"); // subdivisões (pastas/collections do Zotero)
  const [novo, setNovo] = useState(false);
  const [bulk, setBulk] = useState(false);
  const [edit, setEdit] = useState(null);
  const [apagar, setApagar] = useState(null);

  /* pastas existentes nos artigos — novas pastas criadas no Zotero aparecem
     aqui automaticamente depois do próximo sync (campo pasta = 1.ª collection) */
  const pastas = useMemo(() => {
    const set = new Set();
    for (const a of state.articles) {
      const p = a.pasta || a.zotero?.collections?.[0];
      if (p) set.add(p);
    }
    return [...set].sort((x, y) => x.localeCompare(y, "pt"));
  }, [state.articles]);

  const artigos = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return state.articles
      .filter((a) => {
        if (filtro === "pendentes") return a.status !== "done";
        if (filtro === "todos") return true;
        return a.status === filtro;
      })
      .filter((a) => (prio === "todas" ? true : a.priority === prio))
      .filter((a) => {
        if (pasta === "todas") return true;
        if (pasta === "(sem pasta)") return !(a.pasta || a.zotero?.collections?.[0]);
        return (a.pasta || a.zotero?.collections?.[0]) === pasta;
      })
      .filter((a) => !needle || `${a.title} ${a.authors} ${a.source}`.toLowerCase().includes(needle))
      .sort((a, b) => (a.deadline || "").localeCompare(b.deadline || ""));
  }, [state.articles, q, filtro, prio, pasta]);

  const saveArticle = (a) =>
    update((s) => ({
      ...s,
      articles: s.articles.some((x) => x.id === a.id)
        ? s.articles.map((x) => (x.id === a.id ? a : x))
        : [...s.articles, a],
    }));

  return (
    <div className="space-y-3">
      <ZoteroPanel state={state} update={update} flash={flash} />

      <div className="flex flex-wrap items-center gap-2">
        <input
          className={`${lx.input} min-w-48 flex-1`}
          placeholder="Pesquisar artigos…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {[
          ["pendentes", "Pendentes"],
          ["todos", "Todos"],
          ["todo", "A ler"],
          ["reading", "A ler agora"],
          ["done", "Lidos"],
        ].map(([id, label]) => (
          <button
            key={id}
            onClick={() => setFiltro(id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              filtro === id ? "bg-[#ffedd5] text-[#9a3412]" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            {label}
          </button>
        ))}
        <select className={`${lx.input} w-32`} value={prio} onChange={(e) => setPrio(e.target.value)} title="Prioridade">
          <option value="todas">Todas as prioridades</option>
          <option value="alta">alta</option>
          <option value="media">média</option>
          <option value="baixa">baixa</option>
        </select>
        <span className="flex-1" />
        <button className={lx.btnGhost} onClick={() => setBulk(true)}>
          Adicionar vários
        </button>
        <button className={lx.btnPrimary} onClick={() => setNovo(true)}>
          Novo artigo
        </button>
      </div>

      {/* subdivisões por pasta (collections do Zotero) — geradas a partir dos artigos */}
      {pastas.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Filtrar por pasta">
          <span className="text-[11px] font-medium text-slate-500">Pastas:</span>
          {["todas", ...pastas, "(sem pasta)"].map((p) => {
            const label = p === "todas" ? "Todas" : p === "(sem pasta)" ? "Sem pasta" : p;
            const on = pasta === p;
            return (
              <button
                key={p}
                onClick={() => setPasta(p)}
                aria-pressed={on}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                  on ? "bg-[#ffedd5] text-[#9a3412]" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}

      {artigos.length === 0 ? (
        <LCard className="p-4">
          <LEmpty>Nenhum artigo neste filtro.</LEmpty>
        </LCard>
      ) : (
        <div className="space-y-2">
          {artigos.map((a) => {
            const pr = PRIORITY_META[a.priority] || PRIORITY_META.media;
            const chip = daysChip(daysUntil(a.deadline));
            return (
              <LCard key={a.id} className="flex flex-wrap items-center gap-2.5 px-3.5 py-2.5">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="truncate text-[13px] font-semibold text-slate-900" title={a.title}>
                    {a.link ? (
                      <a className="hover:underline" href={a.link} target="_blank" rel="noreferrer">
                        {a.title}
                      </a>
                    ) : (
                      a.title
                    )}
                  </p>
                  <p className="truncate text-[11px] text-slate-500">
                    {a.authors}
                    {a.authors && a.source ? " · " : ""}
                    {a.source} · prazo {fmtDatePt(a.deadline)}
                  </p>
                </div>
                <LChip tone={pr.tone}>{pr.label}</LChip>
                <LChip tone={chip.tone}>{chip.label}</LChip>
                {(a.pasta || a.zotero?.collections?.[0]) && (
                  <LChip tone="purple" title="Pasta no Zotero">
                    {a.pasta || a.zotero.collections[0]}
                  </LChip>
                )}
                {a.type && a.type !== "artigo" && <LChip tone="info">{tipoLabel(a.type)}</LChip>}
                <select
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700"
                  value={a.status}
                  onChange={(e) => onSetStatus(a, e.target.value)}
                  title="Estado"
                  aria-label={`Estado de ${a.title}`}
                >
                  {STATUS_OPTS.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
                {a.zotero?.key && (
                  <LChip tone={a.zotero.pushed === false ? "warn" : "info"} title={a.zotero.key}>
                    {a.zotero.pushed === false ? "Zotero (pendente)" : "Zotero"}
                  </LChip>
                )}
                <button className={lx.btnGhost} onClick={() => setEdit(a)}>
                  editar
                </button>
                <button className={lx.btnDanger} onClick={() => setApagar(a)}>
                  apagar
                </button>
              </LCard>
            );
          })}
        </div>
      )}

      {novo && (
        <LModal title="Novo artigo" onClose={() => setNovo(false)}>
          <ArticleForm initial={emptyArticle()} onSave={saveArticle} onClose={() => setNovo(false)} />
        </LModal>
      )}
      {edit && (
        <LModal title="Editar artigo" onClose={() => setEdit(null)}>
          <ArticleForm initial={edit} onSave={saveArticle} onClose={() => setEdit(null)} />
        </LModal>
      )}
      {bulk && (
        <LModal title="Adicionar vários artigos" onClose={() => setBulk(false)}>
          <BulkArticles
            onAdd={(list) => update((s) => ({ ...s, articles: [...s.articles, ...list] }))}
            onClose={() => setBulk(false)}
          />
        </LModal>
      )}
      {apagar && (
        <LModal title="Apagar artigo?" onClose={() => setApagar(null)}>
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
                update((s) => ({ ...s, articles: s.articles.filter((a) => a.id !== apagar.id) }));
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
