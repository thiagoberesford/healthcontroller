import React from "react";

/* Secção "Leituras 2027" — regra visual própria: fundos claros (branco/slate-100)
   com texto escuro, sempre, independentemente do tema da app (dark por defeito).
   Por isso usamos classes Tailwind explícitas (slate) em vez dos tokens C.*
   (que no tema escuro dariam texto claro sobre cartão escuro). Nos gráficos,
   ticks/grelha/tooltip também são cores explícitas escuras sobre claro. */

export const lx = {
  card: "rounded-xl border border-slate-200 bg-white shadow-sm",
  well: "rounded-lg bg-slate-100",
  text: "text-slate-900",
  muted: "text-slate-500",
  faint: "text-slate-400",
  input:
    "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-[#c2410c]",
  btnPrimary: "rounded-lg bg-[#c2410c] px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-[#9a3412]",
  btnGhost:
    "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50",
  btnDanger:
    "rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50",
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
  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/40 p-4 sm:p-8"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={`mx-auto w-full ${maxW} rounded-xl border border-slate-200 bg-white p-5 shadow-xl outline-none sm:p-6`}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="text-[15px] font-semibold text-slate-900">{title}</h3>
          <button onClick={onClose} className={lx.btnGhost} aria-label="Fechar">
            fechar
          </button>
        </div>
        {children}
      </div>
    </div>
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

/* tokens dos gráficos (Recharts) — texto escuro sobre fundo claro, sempre */
export const CHART = {
  tick: { fill: "#475569", fontSize: 11 },
  grid: "#e2e8f0",
  tooltip: {
    contentStyle: {
      backgroundColor: "#ffffff",
      border: "1px solid #e2e8f0",
      borderRadius: 8,
      color: "#0f172a",
      fontSize: 12,
      boxShadow: "0 8px 24px -12px rgba(15,23,42,.35)",
    },
    labelStyle: { color: "#0f172a", fontWeight: 600 },
    itemStyle: { color: "#334155" },
  },
};

export const BAR_COLORS = { livros: "#0d9488", prazos: "#ea580c" };
export const PIE_COLORS = { reading: "#0d9488", todo: "#f59e0b", done: "#64748b" };

export function LEmpty({ children }) {
  return <p className="py-3 text-xs text-slate-500">{children}</p>;
}
