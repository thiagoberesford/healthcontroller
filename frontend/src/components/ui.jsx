import React from "react";
import { createPortal } from "react-dom";
import { Area, AreaChart, ResponsiveContainer } from "recharts";
import { C, fmtTime } from "../theme.js";

/* Superfície base de vidro: translúcida + blur + hairline + sombra suave
   (classe .tile em index.css; hover levanta 2px). */
/* tilt 3D leve por ponteiro (estilo vanilla-tilt, sem dep): só com transform */
export function Card({ children, style, className = "", tilt = false, onClick }) {
  const ref = React.useRef(null);
  const onMove = (e) => {
    if (!tilt) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = `perspective(900px) rotateX(${(-py * 4).toFixed(2)}deg) rotateY(${(px * 5).toFixed(2)}deg) translateY(-2px)`;
  };
  const onLeave = () => {
    const el = ref.current;
    if (el) el.style.transform = "";
  };
  return (
    <div
      ref={ref}
      className={`tile ${className}`}
      style={style}
      onClick={onClick}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
    >
      {children}
    </div>
  );
}

/* count-up do numeral herói (só quando o valor muda; respeita reduced-motion) */
export function useCountUp(target, ms = 700) {
  const [val, setVal] = React.useState(target ?? 0);
  const prev = React.useRef(target ?? 0);
  React.useEffect(() => {
    const from = prev.current;
    const to = target ?? 0;
    prev.current = to;
    if (from === to) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || ms <= 0) {
      setVal(to);
      return;
    }
    let raf;
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / ms);
      const eased = 1 - Math.pow(1 - k, 3);
      setVal(Math.round(from + (to - from) * eased));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return val;
}

/* etiqueta micro em caixa alta — 11px, tracking largo, cor mutada */
export function Micro({ children, className = "", style }) {
  return (
    <span className={`micro ${className}`} style={style}>
      {children}
    </span>
  );
}

/* chip de estado: a única forma de cor "cheia" permitida em texto */
export function Chip({ tone = "neutral", children }) {
  const map = {
    ok: [C.greenSoft, C.greenInk],
    warn: [C.orangeSoft, C.orangeInk],
    bad: [C.redSoft, C.redInk],
    accent: [C.tealSoft, C.tealInk],
    cyan: [C.cyanSoft, C.cyanInk],
    sky: [C.skySoft, C.skyInk],
    pink: [C.pinkSoft, C.pinkInk],
    neutral: [C.card2, C.muted],
  };
  const [bg, fg] = map[tone] || map.neutral;
  return (
    <span
      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold"
      style={{ background: bg, color: fg }}
    >
      {children}
    </span>
  );
}

/* Barra de progresso fina: poço "track" + preenchimento que anima por
   scaleX (nunca width — regra Hallmark), com glow suave da cor. */
export function ProgressTrack({ pct, color = C.teal, height = 4, label, glow }) {
  const p = Math.min(100, Math.max(0, pct || 0));
  return (
    <div
      className="w-full overflow-hidden rounded-full"
      style={{ background: C.track, height }}
      role={label ? "img" : undefined}
      aria-label={label ? `${label}: ${Math.round(p)}%` : undefined}
      aria-hidden={label ? undefined : "true"}
    >
      <div
        className="h-full w-full rounded-full"
        style={{
          background: color,
          transform: `scaleX(${p / 100})`,
          transformOrigin: "left",
          transition: "transform .45s ease",
          filter: glow ? `drop-shadow(0 0 6px ${glow})` : undefined,
        }}
      />
    </div>
  );
}

/* <defs> reutilizável: gradiente vertical translúcido para fills de Area.
   Cores sempre tokens (C.*) — o id tem de ser único por gráfico. */
export function AreaGradient({ id, color, from = 0.3, to = 0 }) {
  return (
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={color} stopOpacity={from} />
        <stop offset="100%" stopColor={color} stopOpacity={to} />
      </linearGradient>
    </defs>
  );
}

/* Anel de progresso com glow (herói do ecrã, ex.: prontidão "84" do reel).
   O arco anima por stroke-dashoffset (transform/opacity não se aplicam a
   SVG — a regra de reduced-motion global cobre a transição na mesma). */
export function Ring({
  size = 140,
  stroke = 10,
  value = 0,
  color = C.teal,
  glow,
  label,
  children,
}) {
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const p = Math.min(100, Math.max(0, value ?? 0));
  return (
    <div
      style={{ position: "relative", width: size, height: size, flexShrink: 0 }}
      role="img"
      aria-label={label ? `${label}: ${Math.round(p)} de 100` : undefined}
    >
      {/* o glow fica num wrapper HTML: um filtro CSS aplicado a um elemento SVG
          interno é cortado à filter region (bbox +10%) e deixava ver um
          quadrado atrás do anel */}
      <div
        style={{
          width: size,
          height: size,
          filter: glow ? `drop-shadow(0 0 12px ${glow})` : undefined,
        }}
      >
        <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }} aria-hidden="true">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={C.track}
            strokeWidth={stroke}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={circ * (1 - p / 100)}
            style={{ transition: "stroke-dashoffset .6s ease, stroke .3s ease" }}
          />
        </svg>
      </div>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {children}
      </div>
    </div>
  );
}

/* Sparkline decorativa (o valor já está escrito no tile): linha fina vívida
   sobre preenchimento em gradiente translúcido (look do reel). */
export function Sparkline({ series, color = C.teal, height = 30, fill = true }) {
  const gid = `sp${String(React.useId()).replace(/:/g, "")}`;
  const data = (series || []).map((v) => ({ v }));
  if (data.length < 2) return <div style={{ height }} aria-hidden="true" />;
  return (
    <div aria-hidden="true">
      <ResponsiveContainer width="100%" height={height}>
        <AreaChart data={data} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
          <AreaGradient id={gid} color={color} from={0.32} to={0} />
          <Area
            type="monotone"
            dataKey="v"
            stroke={color}
            strokeWidth={1.5}
            fill={fill ? `url(#${gid})` : "none"}
            dot={false}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/* Tile denso: etiqueta micro, numeral grande, unidade discreta e hint.
   É o bloco de construção de toda a visão geral (sem sparklines — os gráficos
   grandes vivem nos cartões próprios). */
export function Tile({
  label,
  value,
  unit,
  hint,
  chip,
  glow,
  valueSize = 28,
  onClick,
  ariaLabel,
  children,
  className = "",
  bodyClass = "px-3 pb-2 pt-2.5",
  style,
}) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      onClick={onClick}
      aria-label={ariaLabel}
      title={onClick ? ariaLabel : undefined}
      style={style}
      className={`tile group flex flex-col text-left ${
        onClick ? "hover:bg-[var(--glass-strong)]" : ""
      } ${className}`}
    >
      <div className={`flex flex-col ${bodyClass}`}>
        <div className="flex items-start justify-between gap-2">
          <Micro className="truncate">{label}</Micro>
          {chip}
        </div>
        {value !== undefined && (
          <div className="mt-1.5 flex items-baseline gap-1">
            <span
              className="numeral"
              style={{
                fontSize: valueSize,
                lineHeight: 1,
                filter: glow ? `drop-shadow(0 0 10px ${glow})` : undefined,
              }}
            >
              {value}
            </span>
            {unit && (
              <span className="text-[11px]" style={{ color: C.muted }}>
                {unit}
              </span>
            )}
          </div>
        )}
        {hint && (
          <p className="mt-1 truncate text-[11px]" style={{ color: C.muted }}>
            {hint}
          </p>
        )}
        {children}
      </div>
    </Tag>
  );
}

/* Cabeçalho de secção: título 13px + ação à direita. Usado para agrupar
   tiles sem os embrulhar noutro cartão. */
export function SectionHead({ title, aside, className = "" }) {
  return (
    <div className={`mb-2 flex items-baseline justify-between gap-3 ${className}`}>
      <h2 className="text-[13px] font-semibold" style={{ color: C.text }}>
        {title}
      </h2>
      {aside}
    </div>
  );
}

/* Tabela de dados: cabeçalho micro, hairline entre linhas, números
   tabulares alinhados à direita. Substitui as grelhas de cartõezinhos. */
export function DataTable({ columns, rows, empty = "sem dados" }) {
  if (!rows || !rows.length) {
    return (
      <p className="py-3 text-xs" style={{ color: C.muted }}>
        {empty}
      </p>
    );
  }
  return (
    <div className="-mx-1 overflow-x-auto">
      <table className="w-full min-w-full border-collapse text-xs">
        <thead>
          <tr>
            {columns.map((c) => (
              <th
                key={c.label}
                scope="col"
                className="micro whitespace-nowrap px-1 pb-1.5 font-semibold"
                style={{ textAlign: c.align || "left", width: c.width }}
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} style={{ borderTop: `1px solid ${C.border}` }}>
              {r.cells.map((cell, i) => (
                <td
                  key={i}
                  className="whitespace-nowrap px-1 py-2"
                  style={{
                    textAlign: columns[i]?.align || "left",
                    color: i === 0 ? C.text : C.muted,
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* skeleton pulsante para estados de loading (D2) */
export function Skeleton({ lines = 3, className = "" }) {
  return (
    <Card className={`p-4 ${className}`}>
      <div className="animate-pulse space-y-3">
        {Array.from({ length: lines }).map((_, i) => (
          <div
            key={i}
            className="rounded-md"
            style={{
              height: 12,
              width: `${i === 0 ? 40 : 65 + ((i * 13) % 30)}%`,
              background: C.card2,
            }}
          />
        ))}
        <div className="grid grid-cols-2 gap-2 pt-2 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-20 rounded-md" style={{ background: C.card2 }} />
          ))}
        </div>
      </div>
    </Card>
  );
}

/* Portal para document.body: qualquer ancestral com backdrop-filter/transform
   (ex.: .tile) torna-se containing block de position:fixed e prende o overlay
   dentro do card — o portal repõe o overlay no viewport. */
export function Portal({ children }) {
  return createPortal(children, document.body);
}

/* Modal / bottom sheet (mobile): role=dialog, Escape, foco no painel e
   devolução do foco ao fechar — antes disto os modais eram divs clicáveis,
   inacessíveis por teclado. Renderizado via Portal (ver acima). */
export function Modal({ onClose, labelledBy, children, maxW = "max-w-4xl" }) {
  const panelRef = React.useRef(null);
  const closeRef = React.useRef(onClose);
  closeRef.current = onClose;

  // deps vazias: os pais passam arrow inline e re-renderizam (auto-refresh de
  // 60 s) — com [onClose] o foco saltava para fora dos inputs a meio da edição
  React.useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") closeRef.current?.();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.activeElement;
    panelRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);

  return (
    <Portal>
    <div
      className="fixed inset-0 z-50 overflow-y-auto p-4 sm:p-8"
      style={{ background: "var(--overlay)", backdropFilter: "blur(4px)" }}
      onClick={onClose}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        onClick={(e) => e.stopPropagation()}
        className={`anim-pop max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-50 max-sm:max-h-[92vh] max-sm:overflow-y-auto max-sm:rounded-b-none mx-auto w-full ${maxW} p-5 outline-none sm:p-6`}
        style={{
          background: C.pop,
          border: `1px solid ${C.glassBorder}`,
          borderRadius: "var(--radius-card)",
          backdropFilter: "var(--glass-blur)",
          WebkitBackdropFilter: "var(--glass-blur)",
          boxShadow: "var(--shadow-lift)",
        }}
      >
        <div
          className="mx-auto mb-1 h-1 w-10 shrink-0 rounded-full sm:hidden"
          style={{ background: C.border }}
        />
        {children}
      </div>
    </div>
    </Portal>
  );
}

/* Compatibilidade: cartão de estatística = tile. Mantido com o mesmo nome
   porque BodyTab/TrainingTab ainda o usam em grelhas de 4. */
export function StatCard({
  label,
  value,
  unit,
  delta,
  deltaLabel = "vs. semana anterior",
  color = C.teal,
  icon,
  series,
}) {
  const positive = delta ? delta.startsWith("+") : false;
  return (
    <Tile
      label={label}
      value={value}
      unit={unit}
      series={series}
      color={color}
      chip={icon}
      hint={
        delta ? (
          <>
            <span style={{ color: positive ? C.green : C.red }}>{delta}</span>{" "}
            {deltaLabel}
          </>
        ) : null
      }
    />
  );
}

export { fmtTime };
