import React from "react";
import { Area, AreaChart, ResponsiveContainer } from "recharts";
import { C, fmtTime } from "../theme.js";

export function Card({ children, style, className = "" }) {
  return (
    <div
      className={`${className}`}
      style={{
        background: C.card,
        border: `1px solid ${C.border}`,
        borderRadius: "var(--radius-card)",
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/* skeleton pulsante para estados de loading (D2) */
export function Skeleton({ lines = 3, className = "" }) {
  return (
    <Card className={`p-5 ${className}`}>
      <div className="animate-pulse space-y-3">
        {Array.from({ length: lines }).map((_, i) => (
          <div
            key={i}
            className="rounded-lg"
            style={{
              height: 14,
              width: `${i === 0 ? 40 : 65 + ((i * 13) % 30)}%`,
              background: C.card2,
            }}
          />
        ))}
        <div className="grid grid-cols-2 gap-3 pt-2 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-16 rounded-xl" style={{ background: C.card2 }} />
          ))}
        </div>
      </div>
    </Card>
  );
}

/* Modal / bottom sheet (mobile): role=dialog, Escape, foco no painel e
   devolução do foco ao fechar — antes disto os modais eram divs clicáveis,
   inacessíveis por teclado. */
export function Modal({ onClose, labelledBy, children }) {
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
        className="max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-50 max-sm:max-h-[92vh] max-sm:overflow-y-auto max-sm:rounded-b-none mx-auto w-full max-w-4xl p-5 outline-none sm:p-6"
        style={{
          background: C.card,
          border: `1px solid ${C.border}`,
          borderRadius: "var(--radius-card)",
        }}
      >
        <div
          className="mx-auto mb-1 h-1 w-10 shrink-0 rounded-full sm:hidden"
          style={{ background: C.border }}
        />
        {children}
      </div>
    </div>
  );
}

/* Anel de progresso. O numeral cresce com o anel (2026-10: 20px era pequeno
   demais nos anéis de 120px) e usa numerais tabulares para não "dançar". */
export function Ring({ value, max, label, unit, color, size = 120, icon, display }) {
  const safeMax = max || 1;
  const pct = Math.min(1, Math.max(0, (value || 0) / safeMax));
  const r = size / 2 - 9;
  const circ = 2 * Math.PI * r;
  const numeralSize = Math.round(Math.min(34, Math.max(15, size * 0.26)));
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }} aria-hidden="true">
          <circle cx={size / 2} cy={size / 2} r={r} stroke={C.border} strokeWidth="9" fill="none" />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={color}
            strokeWidth="9"
            fill="none"
            strokeDasharray={circ}
            strokeDashoffset={circ * (1 - pct)}
            strokeLinecap="round"
            style={{ transition: "stroke-dashoffset .8s ease" }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span
            className="font-bold leading-none"
            style={{
              color: C.text,
              fontSize: numeralSize,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {display ?? Math.round(value || 0).toLocaleString("pt-PT")}
          </span>
          {unit && (
            <span className="mt-0.5 text-xs" style={{ color: C.muted }}>
              {unit}
            </span>
          )}
          {icon}
        </div>
      </div>
      <span className="text-xs font-medium" style={{ color: C.muted }}>
        {label}
      </span>
    </div>
  );
}

/* Cartão de estatística com sparkline opcional (últimos 14 dias).
   A sparkline é decorativa: os valores já estão no cartão, por isso
   aria-hidden e sem eixos nem tooltip. */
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
  const gid = `spark${String(React.useId()).replace(/:/g, "")}`;
  const data = (series || []).map((v) => ({ v }));
  return (
    <div
      className="p-4"
      style={{
        background: C.card,
        border: `1px solid ${C.border}`,
        borderRadius: "var(--radius-card)",
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium" style={{ color: C.muted }}>
          {label}
        </span>
        {icon && <span style={{ color }}>{icon}</span>}
      </div>
      <div className="mt-2 flex items-baseline gap-1">
        <span
          className="text-2xl font-bold leading-none"
          style={{ color: C.text, fontVariantNumeric: "tabular-nums" }}
        >
          {value}
        </span>
        {unit && (
          <span className="text-xs" style={{ color: C.muted }}>
            {unit}
          </span>
        )}
      </div>
      {delta && (
        <div className="mt-1 text-xs">
          <span style={{ color: positive ? C.green : C.red }}>{delta}</span>{" "}
          <span style={{ color: C.muted }}>{deltaLabel}</span>
        </div>
      )}
      {data.length > 1 && (
        <div className="mt-2" aria-hidden="true">
          <ResponsiveContainer width="100%" height={30}>
            <AreaChart data={data} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={color} stopOpacity={0.35} />
                  <stop offset="100%" stopColor={color} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <Area
                type="monotone"
                dataKey="v"
                stroke={color}
                strokeWidth={1.5}
                fill={`url(#${gid})`}
                dot={false}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

export { fmtTime };
