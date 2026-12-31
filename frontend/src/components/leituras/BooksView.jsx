import React, { useMemo, useState } from "react";
import { MESES, makeId, todayIso } from "../../lib/leituras.js";
import { BookCoverImg, LCard, LChip, LEmpty, LModal, LProgress, Stars, lx } from "./shared.jsx";

const STATUS_META = {
  todo: { label: "na Fila", tone: "warn" },
  reading: { label: "Lendo", tone: "info" },
  done: { label: "Lido", tone: "ok" },
};
const SOURCE_META = {
  kobo: { label: "Kobo", tone: "purple" },
  papel: { label: "Papel", tone: "accent" },
  outro: { label: "Outro", tone: "neutral" },
};

const emptyBook = () => ({
  id: makeId(),
  title: "",
  author: "",
  year: null,
  source: "outro",
  status: "todo",
  pages: 0,
  pagesRead: 0,
  plannedMonth: null,
  rating: 0,
  finishedAt: null,
  notes: "",
});

function BookForm({ initial, onSave, onClose }) {
  const [f, setF] = useState({ ...emptyBook(), ...initial });
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e?.target ? e.target.value : e }));
  const num = (k) => (e) => {
    const v = e.target.value === "" ? null : Number(e.target.value);
    setF((p) => ({ ...p, [k]: v }));
  };
  const save = () => {
    if (!f.title.trim()) return;
    onSave({
      ...f,
      title: f.title.trim(),
      author: f.author.trim(),
      year: f.year || null,
      plannedMonth: f.plannedMonth || null,
      pages: Number(f.pages) || 0,
      pagesRead: Number(f.pagesRead) || 0,
      rating: Number(f.rating) || 0,
    });
    onClose();
  };
  return (
    <div className="space-y-2.5">
      <input className={`${lx.input} w-full`} placeholder="Título *" value={f.title} onChange={set("title")} autoFocus />
      <div className="grid grid-cols-2 gap-2">
        <input className={lx.input} placeholder="Autor" value={f.author} onChange={set("author")} />
        <input className={lx.input} type="number" placeholder="Ano" value={f.year ?? ""} onChange={num("year")} />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <select className={lx.input} value={f.source} onChange={set("source")} title="Origem">
          <option value="kobo">Kobo</option>
          <option value="papel">Papel</option>
          <option value="outro">Outro</option>
        </select>
        <select className={lx.input} value={f.status} onChange={set("status")} title="Estado">
          <option value="todo">na Fila</option>
          <option value="reading">Lendo</option>
          <option value="done">Lido</option>
        </select>
        <select
          className={lx.input}
          value={f.plannedMonth ?? ""}
          onChange={(e) => setF((p) => ({ ...p, plannedMonth: e.target.value === "" ? null : Number(e.target.value) }))}
          title="Mês planejado (2027)"
        >
          <option value="">Sem mês</option>
          {MESES.map((m, i) => (
            <option key={m} value={i + 1}>
              {m}
            </option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <input className={lx.input} type="number" min="0" placeholder="Páginas" value={f.pages ?? 0} onChange={num("pages")} />
        <input className={lx.input} type="number" min="0" placeholder="Páginas lidas" value={f.pagesRead ?? 0} onChange={num("pagesRead")} />
      </div>
      <div className="flex items-center gap-2">
        <span className="text-xs text-slate-500">Classificação</span>
        <Stars value={Number(f.rating) || 0} onChange={(v) => setF((p) => ({ ...p, rating: v }))} />
      </div>
      <textarea className={`${lx.input} w-full`} rows={2} placeholder="Notas" value={f.notes} onChange={set("notes")} />
      <div className="sticky bottom-0 flex justify-end gap-2 bg-white pb-1 pt-2">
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

function BulkAdd({ onAdd, onClose }) {
  const [text, setText] = useState("");
  const [erro, setErro] = useState(null);
  const parse = () => {
    const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
    const books = [];
    for (const l of lines) {
      const parts = l.split("|").map((p) => p.trim());
      const [title, author = "", ano = "", origem = ""] = parts;
      if (!title) {
        setErro(`Linha sem título: "${l}"`);
        return;
      }
      const src = /^kobo$/i.test(origem) ? "kobo" : /^papel$/i.test(origem) ? "papel" : origem ? "outro" : "outro";
      books.push({
        ...emptyBook(),
        id: makeId(),
        title,
        author,
        year: ano && /^\d{4}$/.test(ano) ? Number(ano) : null,
        source: src,
      });
    }
    onAdd(books);
    onClose();
  };
  return (
    <div className="space-y-2.5">
      <textarea
        className={`${lx.input} w-full font-mono text-xs`}
        rows={8}
        placeholder={"Um por linha: Título | Autor | Ano | Kobo/Papel\nEx.: Ensaio sobre a Cegueira | José Saramago | 1995 | Papel"}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setErro(null);
        }}
        autoFocus
      />
      <p className="text-[11px] text-slate-500">Só o título é obrigatório. Origem: Kobo, Papel ou outra (vazio = Outro).</p>
      {erro && <p className="text-xs font-medium text-rose-700">{erro}</p>}
      <div className="sticky bottom-0 flex justify-end gap-2 bg-white pb-1 pt-2">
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

function BookCard({ book, onAction, onEdit, onDelete }) {
  const st = STATUS_META[book.status] || STATUS_META.todo;
  const src = SOURCE_META[book.source] || SOURCE_META.outro;
  const pct = book.pages > 0 ? (book.pagesRead / book.pages) * 100 : 0;
  return (
    <LCard className="flex flex-col gap-2.5 p-3">
      <BookCoverImg title={book.title} author={book.author} className="h-28 w-full rounded-lg" />
      <div>
        <p className="break-words text-[13px] font-semibold leading-snug text-slate-900">
          {book.title}
        </p>
        {book.author && <p className="mt-0.5 break-words text-[11px] text-slate-500">{book.author}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <LChip tone={st.tone}>{st.label}</LChip>
        <LChip tone={src.tone}>{src.label}</LChip>
        {book.year && <LChip tone="neutral">{book.year}</LChip>}
        {book.plannedMonth && <LChip tone="info">{MESES[book.plannedMonth - 1]}</LChip>}
        {book.status === "done" && book.rating > 0 && <Stars value={book.rating} />}
      </div>
      {(book.pages > 0 || book.pagesRead > 0) && (
        <div>
          <div className="mb-1 flex items-center justify-between text-[11px] text-slate-500">
            <span>
              {book.pagesRead}/{book.pages} páginas
            </span>
            <span>{Math.round(pct)}%</span>
          </div>
          <LProgress pct={pct} color="#0d9488" label={`Progresso de ${book.title}`} />
        </div>
      )}
      <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
        {book.status === "todo" && (
          <button className={lx.btnGhost} onClick={() => onAction(book, "reading")}>
            Começar
          </button>
        )}
        {book.status !== "done" && (
          <button className={lx.btnGhost} onClick={() => onAction(book, "done")}>
            Marcar como lido
          </button>
        )}
        {book.status === "done" && (
          <button className={lx.btnGhost} onClick={() => onAction(book, "reading")}>
            Reabrir
          </button>
        )}
        <button className={lx.btnGhost} onClick={() => onEdit(book)}>
          editar
        </button>
        <button className={lx.btnDanger} onClick={() => onDelete(book)}>
          apagar
        </button>
      </div>
    </LCard>
  );
}

export default function BooksView({ state, update }) {
  const [q, setQ] = useState("");
  const [filtro, setFiltro] = useState("todos");
  const [novo, setNovo] = useState(false);
  const [bulk, setBulk] = useState(false);
  const [edit, setEdit] = useState(null);
  const [apagar, setApagar] = useState(null);

  const books = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return state.books
      .filter((b) => (filtro === "todos" ? true : b.status === filtro))
      .filter((b) => !needle || `${b.title} ${b.author}`.toLowerCase().includes(needle))
      .sort((a, b) => a.title.localeCompare(b.title, "pt"));
  }, [state.books, q, filtro]);

  const onAction = (book, status) =>
    update((s) => ({
      ...s,
      books: s.books.map((b) =>
        b.id === book.id
          ? { ...b, status, finishedAt: status === "done" ? todayIso() : b.status === "done" ? null : b.finishedAt }
          : b,
      ),
    }));

  const saveBook = (b) =>
    update((s) => ({
      ...s,
      books: s.books.some((x) => x.id === b.id)
        ? s.books.map((x) => (x.id === b.id ? b : x))
        : [...s.books, b],
    }));

  const addBulk = (list) =>
    update((s) => ({ ...s, books: [...s.books, ...list] }));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          className={`${lx.input} min-w-48 flex-1`}
          placeholder="Pesquisar por título ou autor…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {[
          ["todos", "Todos"],
          ["todo", "na Fila"],
          ["reading", "Lendo"],
          ["done", "Lidos"],
        ].map(([id, label]) => (
          <button
            key={id}
            onClick={() => setFiltro(id)}
            className={`${lx.pill} ${
              filtro === id ? "bg-[#ffedd5] text-[#9a3412]" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {/* ações numa linha própria: nunca ficam cortadas à direita */}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button className={lx.btnGhost} onClick={() => setBulk(true)}>
          Adicionar vários
        </button>
        <button className={lx.btnPrimary} onClick={() => setNovo(true)}>
          Novo livro
        </button>
      </div>

      {books.length === 0 ? (
        <LCard className="p-4">
          <LEmpty>Nenhum livro neste filtro.</LEmpty>
        </LCard>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {books.map((b) => (
            <BookCard key={b.id} book={b} onAction={onAction} onEdit={setEdit} onDelete={setApagar} />
          ))}
        </div>
      )}

      {novo && (
        <LModal maxW="max-w-2xl" title="Novo livro" onClose={() => setNovo(false)}>
          <BookForm initial={emptyBook()} onSave={saveBook} onClose={() => setNovo(false)} />
        </LModal>
      )}
      {edit && (
        <LModal maxW="max-w-2xl" title="Editar livro" onClose={() => setEdit(null)}>
          <BookForm initial={edit} onSave={saveBook} onClose={() => setEdit(null)} />
        </LModal>
      )}
      {bulk && (
        <LModal maxW="max-w-2xl" title="Adicionar vários livros" onClose={() => setBulk(false)}>
          <BulkAdd onAdd={addBulk} onClose={() => setBulk(false)} />
        </LModal>
      )}
      {apagar && (
        <LModal title="Apagar livro?" onClose={() => setApagar(null)}>
          <p className="text-sm text-slate-700">
            Queres apagar <strong>{apagar.title}</strong>? Esta ação não se desfaz.
          </p>
          <div className="sticky bottom-0 mt-4 flex justify-end gap-2 bg-white pb-1 pt-2">
            <button className={lx.btnGhost} onClick={() => setApagar(null)}>
              Cancelar
            </button>
            <button
              className="inline-flex h-9 items-center justify-center rounded-lg bg-rose-600 px-3.5 text-[13px] font-semibold text-white hover:bg-rose-700"
              onClick={() => {
                update((s) => ({ ...s, books: s.books.filter((b) => b.id !== apagar.id) }));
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
