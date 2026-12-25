import React from "react";
import { C } from "../theme.js";

/* Fundo animado do site: pista de atletismo laranja (estádio) com um avatar
   a correr uma volta, em SVG. Fica fixo atrás de tudo (z -1) — é por isso que
   os cartões são de vidro: dejan ver o fundo desfocado por detrás.
   Com prefers-reduced-motion o avatar fica parado. */

/* pista em forma de estádio (retângulo arredondado) centrada em (720, 470) */
const TRACK = {
  x: 180,
  y: 170,
  w: 1080,
  h: 600,
  r: 300, // raio das curvas = h/2
};

const lanePath = (inset) => {
  const x = TRACK.x + inset;
  const y = TRACK.y + inset;
  const w = TRACK.w - inset * 2;
  const h = TRACK.h - inset * 2;
  const r = Math.max(0, TRACK.r - inset);
  return `M ${x + r} ${y} H ${x + w - r} A ${r} ${r} 0 0 1 ${x + w - r} ${y + h} H ${x + r} A ${r} ${r} 0 0 1 ${x + r} ${y} Z`;
};

/* corredor simples (silhueta) — sem emoji, só formas */
function Runner({ color }) {
  return (
    <g fill={color} stroke={color} strokeLinecap="round">
      <circle cx="0" cy="-14" r="4.2" stroke="none" />
      <path d="M-1 -9 L3 -2 L-2 6" fill="none" strokeWidth="3.4" />
      <path d="M3 -2 L9 2 M3 -2 L-4 0" fill="none" strokeWidth="3" />
      <path d="M-2 6 L-7 13 M-2 6 L4 12" fill="none" strokeWidth="3" />
    </g>
  );
}

export default function TrackBackground() {
  const [reduced, setReduced] = React.useState(false);
  React.useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);

  const lanes = [0, 26, 52, 78, 104, 130];
  const runPath = lanePath(52); // avatar corre na 3.ª pista

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      style={{ opacity: 0.9 }}
    >
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full"
      >
        {/* enchimento da pista */}
        <path d={lanePath(0)} fill={C.trackBg} stroke="none" />
        {/* linhas das pistas */}
        {lanes.map((inset, i) => (
          <path
            key={inset}
            d={lanePath(inset)}
            fill="none"
            stroke={i % 2 === 0 ? C.trackLine : C.trackLineSoft}
            strokeWidth={i === 0 ? 2 : 1.2}
          />
        ))}
        {/* avatar a correr a pista toda */}
        <g>
          {!reduced && (
            <animateMotion dur="22s" repeatCount="indefinite" rotate="auto" path={runPath} />
          )}
          {reduced ? (
            <g transform={`translate(${TRACK.x + TRACK.r}, ${TRACK.y})`}>
              <Runner color={C.orange} />
            </g>
          ) : (
            <Runner color={C.orange} />
          )}
        </g>
      </svg>
      {/* véu para o conteúdo assentar bem por cima do vidro */}
      <div
        className="absolute inset-0"
        style={{ background: "radial-gradient(120% 90% at 50% 8%, transparent 40%, var(--bg) 100%)" }}
      />
    </div>
  );
}
