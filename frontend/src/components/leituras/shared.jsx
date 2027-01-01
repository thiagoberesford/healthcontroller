import React from "react";
import { createPortal } from "react-dom";
import { C } from "../../theme.js";

/* Secção "Leituras 2027" — regra visual: no tema claro, fundos claros
   (branco/slate-100) com texto escuro; no tema escuro a secção segue os tokens
   da app (via .leituras-scope em index.css), nunca texto escuro sobre fundo
   escuro. Os gráficos usam os tokens C.* (lidos em cada render) para contraste
   alto em ambos os temas. */

export const lx = {
  card: "rounded-xl border border-slate-200 bg-white shadow-sm",
  well: "rounded-lg bg-slate-100",
  text: "text-slate-900",
  muted: "text-slate-500",
  faint: "text-slate-400",
  /* altura fixa (h-9 = 36px) partilhada por TODOS os controlos da secção —
     botões, pills de filtro, selects e inputs ficam exatamente iguais */
  input:
    "h-9 rounded-lg border border-slate-300 bg-white px-3 text-[13px] text-slate-900 outline-none placeholder:text-slate-400 focus:border-[#c2410c]",
  btnPrimary:
    "inline-flex h-9 items-center justify-center rounded-lg bg-[#c2410c] px-3.5 text-[13px] font-semibold text-white hover:bg-[#9a3412]",
  btnGhost:
    "inline-flex h-9 items-center justify-center rounded-lg border border-slate-300 bg-white px-3.5 text-[13px] font-semibold text-slate-700 hover:bg-slate-50",
  btnDanger:
    "inline-flex h-9 items-center justify-center rounded-lg border border-rose-200 bg-white px-3.5 text-[13px] font-semibold text-rose-700 hover:bg-rose-50",
  /* pill de filtro (estado/pasta): mesma altura dos botões */
  pill: "inline-flex h-9 items-center justify-center rounded-lg px-3 text-[13px] font-semibold",
};

const CHIP_TONES = {
  ok: "bg-emerald-100 text-emerald-800",
  warn: "bg-amber-100 text-amber-800",
  bad: "bg-rose-100 text-rose-800",
  accent: "bg-[#ffedd5] text-[#9a3412]",
  info: "bg-[#e0f2fe] text-[#075985]",
  purple: "bg-violet-100 text-violet-800",
  neutral: "bg-slate-100 text-slate-600",
};

export function LChip({ tone = "neutral", children, title }) {
  return (
    <span
      title={title}
      className={`inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${CHIP_TONES[tone] || CHIP_TONES.neutral}`}
    >
      {children}
    </span>
  );
}

export function LCard({ children, className = "", style }) {
  return (
    <div className={`${lx.card} ${className}`} style={style}>
      {children}
    </div>
  );
}

export function LSectionTitle({ children, aside }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-3">
      <h2 className="text-[13px] font-semibold text-slate-900">{children}</h2>
      {aside}
    </div>
  );
}

/* modal claro, via portal, com Escape — mesmo padrão de acessibilidade do ui.jsx */
export function LModal({ onClose, title, children, maxW = "max-w-lg" }) {
  const panelRef = React.useRef(null);
  const closeRef = React.useRef(onClose);
  closeRef.current = onClose;
  React.useEffect(() => {
    const onKey = (e) => e.key === "Escape" && closeRef.current?.();
    document.addEventListener("keydown", onKey);
    const prev = document.activeElement;
    panelRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      if (prev instanceof HTMLElement) prev.focus();
    };
  }, []);
  /* portal para o body: o modal nunca fica dentro de um contentor com
     overflow/transform da secção (o que partia o sticky do rodapé e cortava o
     painel) — fica sempre fixed ao viewport inteiro */
  return createPortal(
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/40 p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={`mx-auto flex max-h-[calc(100vh-1rem)] w-full ${maxW} flex-col overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 shadow-xl outline-none sm:p-6`}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="text-[15px] font-semibold text-slate-900">{title}</h3>
          <button onClick={onClose} className={lx.btnGhost} aria-label="Fechar">
            fechar
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/* estrelas 0-5 (rating) — cor explícita para contraste sobre branco */
export function Stars({ value = 0, onChange, size = 15 }) {
  return (
    <span className="inline-flex items-center gap-0.5" role="radiogroup" aria-label="Classificação">
      {[1, 2, 3, 4, 5].map((i) => (
        <button
          key={i}
          type="button"
          role="radio"
          aria-checked={value === i}
          aria-label={`${i} estrela${i > 1 ? "s" : ""}`}
          onClick={() => onChange?.(i === value ? 0 : i)}
          className="leading-none"
        >
          <svg width={size} height={size} viewBox="0 0 24 24" fill={i <= value ? "#f59e0b" : "none"} stroke={i <= value ? "#f59e0b" : "#94a3b8"} strokeWidth="1.6">
            <path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z" />
          </svg>
        </button>
      ))}
    </span>
  );
}

/* ---- capas automáticas (Open Library) ----
   Procura a capa por título+autor na API pública da Open Library e guarda o
   resultado em localStorage (chave por título) para não repetir pedidos.
   useBookCoverUrl devolve: undefined = a procurar, null = sem capa, string = URL. */
/* v3: a v2 guardava null em cache por falhas de rede/rate-limit, o que bloqueava
   capas para sempre nesse browser — com a v3 esses nulls antigos são ignorados */
const COVER_CACHE_KEY = "hc-book-covers-v3";
function coverCacheGet(title) {
  try {
    const c = JSON.parse(localStorage.getItem(COVER_CACHE_KEY) || "{}");
    return Object.prototype.hasOwnProperty.call(c, title) ? c[title] : undefined;
  } catch {
    return undefined;
  }
}
function coverCacheSet(title, url) {
  try {
    const c = JSON.parse(localStorage.getItem(COVER_CACHE_KEY) || "{}");
    c[title] = url;
    localStorage.setItem(COVER_CACHE_KEY, JSON.stringify(c));
  } catch {}
}

export function useBookCoverUrl(title, author) {
  const [url, setUrl] = React.useState(() => coverCacheGet(title));
  React.useEffect(() => {
    if (url !== undefined) return;
    let alive = true;
    const ctrl = new AbortController();
    const pick = (j) => {
      /* primeiro resultado COM capa (nem todos os resultados têm cover_i) */
      const doc = (j?.docs || []).find((d) => d.cover_i) || null;
      return doc ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg` : null;
    };
    const q = (withAuthor) =>
      `https://openlibrary.org/search.json?title=${encodeURIComponent(title)}${
        withAuthor && author ? `&author=${encodeURIComponent(author)}` : ""
      }&limit=10&fields=cover_i,title,author_name`;
    /* só①: lança em erro HTTP para o catch (não gravar "sem capa" em cache por
       falha de rede/rate-limit — isso era permanente); só②: devolve null quando
       a API respondeu OK mas não há capa (esse sim é definitivo) */
    const getJson = (url) =>
      fetch(url, { signal: ctrl.signal }).then((r) => {
        if (!r.ok) throw new Error(`http ${r.status}`);
        return r.json();
      });
    getJson(q(true))
      .then((j) => pick(j) || getJson(q(false)).then((j2) => pick(j2)))
      .then((u) => {
        coverCacheSet(title, u); // u = url ou null definitivo (API OK, sem capa)
        if (alive) setUrl(u);
      })
      .catch(() => {
        /* rede/rate-limit: mostra gradiente agora, mas NÃO cacheia — tenta outra vez no próximo mount */
        if (alive) setUrl(null);
      });
    return () => {
      alive = false;
      ctrl.abort();
    };
  }, [title, author, url]);
  return url;
}

/* capa real (Open Library) quando existe; senão, o gradiente determinístico */
export function BookCoverImg({ title, author, className = "", style }) {
  const url = useBookCoverUrl(title, author);
  const [erro, setErro] = React.useState(false);
  if (url && !erro) {
    return (
      <img
        src={url}
        alt={`Capa de ${title}`}
        className={`object-cover ${className}`}
        style={style}
        loading="lazy"
        onError={() => setErro(true)}
      />
    );
  }
  return <BookCover title={title} author={author} className={className} style={style} />;
}

/* capa em gradiente derivada do hash do título (determinística) */
export function hashHue(str) {
  let h = 0;
  for (const c of String(str || "")) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 360;
}

export function BookCover({ title, author, className = "", style }) {
  const h = hashHue(title);
  return (
    <div
      className={`flex flex-col justify-between overflow-hidden rounded-lg p-2.5 ${className}`}
      style={{
        background: `linear-gradient(140deg, hsl(${h} 48% 34%), hsl(${(h + 45) % 360} 58% 20%))`,
        ...style,
      }}
      aria-hidden="true"
    >
      <p className="line-clamp-3 text-[12px] font-bold leading-snug text-white">{title}</p>
      {author && <p className="mt-1 truncate text-[10px] font-medium text-white/80">{author}</p>}
    </div>
  );
}

/* barra de progresso fina em fundo claro */
export function LProgress({ pct, color = "#ea580c", height = 5, label }) {
  const p = Math.min(100, Math.max(0, pct || 0));
  return (
    <div
      className="w-full overflow-hidden rounded-full bg-slate-200"
      style={{ height }}
      role={label ? "img" : undefined}
      aria-label={label ? `${label}: ${Math.round(p)}%` : undefined}
    >
      <div
        className="h-full rounded-full"
        style={{ width: `${p}%`, background: color, transition: "width .4s ease" }}
      />
    </div>
  );
}

/* tokens dos gráficos (Recharts) — lidos via C.* em cada render: contraste alto
   nos dois temas (eixos, grelha, tooltip, legendas) */
export const CHART = {
  get tick() { return { fill: C.muted, fontSize: 11 }; },
  get grid() { return C.gridLine; },
  get tooltip() {
    return {
      contentStyle: {
        get backgroundColor() { return C.pop; },
        get border() { return `1px solid ${C.glassBorder}`; },
        borderRadius: 8,
        get color() { return C.text; },
        fontSize: 12,
        get boxShadow() { return "var(--shadow-lift)"; },
      },
      get labelStyle() { return { color: C.text, fontWeight: 600 }; },
      get itemStyle() { return { color: C.text }; },
      cursor: { get fill() { return C.glassStrong; } },
    };
  },
};

export const BAR_COLORS = {
  get livros() { return C.teal; },
  get prazos() { return C.cyan; },
};
export const PIE_COLORS = {
  get reading() { return C.teal; },
  get todo() { return C.orange; },
  get done() { return C.muted; },
};

export function LEmpty({ children }) {
  return <p className="py-3 text-xs text-slate-500">{children}</p>;
}
