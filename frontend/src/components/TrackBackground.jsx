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

/* corredor com ciclo de corrida real: 3 poses (tronco, 2 braços, 2 pernas —
   todas com a mesma estrutura M/L/M/L/...) animadas por SMIL no atributo `d`,
   sincronizadas com o bob (0.5s). Com lean de 8º para a frente. O glow usa um
   filtro SVG com região explícita — drop-shadow CSS num elemento SVG é
   cortado à filter region (bbox +10%) e deixava um quadrado à volta. */
const RUN_POSES = [
  "M12.4 6.8 L11.8 12.6 M11.9 8.2 L8.2 10.8 M11.9 8.2 L15.8 9.2 M11.8 12.6 L15.4 15.2 M11.8 12.6 L8.6 17.2",
  "M12.2 6.8 L12.1 12.6 M12.1 8.2 L9.6 11.4 M12.1 8.2 L14.8 11.0 M12.1 12.6 L12.4 17.6 M12.1 12.6 L14.6 15.8",
  "M12.4 6.8 L12.6 12.6 M12.5 8.2 L16.2 10.8 M12.5 8.2 L8.6 9.2 M12.6 12.6 L9.0 15.2 M12.6 12.6 L15.8 17.2",
];

function Runner({ color, animate = true }) {
  return (
    <g className="runner-bob" filter="url(#runner-glow)">
      <g transform="scale(1.7) translate(-12 -12)">
        <g transform="rotate(8 12 12)">
          <circle cx="12.6" cy="4.4" r="2.1" fill={color} />
          <path
            d={RUN_POSES[0]}
            fill="none"
            stroke={color}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {animate && (
              <animate
                attributeName="d"
                values={`${RUN_POSES[0]};${RUN_POSES[1]};${RUN_POSES[2]};${RUN_POSES[0]}`}
                dur="0.5s"
                repeatCount="indefinite"
              />
            )}
          </path>
        </g>
      </g>
    </g>
  );
}

export default function TrackBackground() {
  const [reduced, setReduced] = React.useState(false);
  const pathRef = React.useRef(null);
  const ghostRefs = React.useRef([]);

  React.useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);

  /* o avatar percorre a pista por getPointAtLength (e não por animateMotion):
     roda com a tangente — acompanha a direção da pista nas curvas — e
     espelha no eixo vertical quando o movimento é para a esquerda, para
     nunca ficar de cabeça para baixo na reta de baixo. Os ghosts (frações
     de volta atrás) fazem o rasto de movimento. */
  React.useEffect(() => {
    if (reduced) return;
    const path = pathRef.current;
    if (!path || !path.getTotalLength) return;
    const len = path.getTotalLength();
    const DUR = 32000; // ms por volta (mais lento: 32s)
    const GHOSTS = [0, 0.045, 0.09]; // rasto: frações de volta atrás do líder
    let raf;
    const t0 = performance.now();
    const tick = (now) => {
      const t = ((now - t0) / DUR) % 1;
      GHOSTS.forEach((dt, i) => {
        const el = ghostRefs.current[i];
        if (!el) return;
        const tt = (((t - dt) % 1) + 1) % 1;
        const d = len * tt;
        const p = path.getPointAtLength(d);
        const q = path.getPointAtLength(Math.min(len - 0.5, d + 1));
        const ang = (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
        const flip = Math.cos((ang * Math.PI) / 180) < 0 ? -1 : 1;
        el.setAttribute(
          "transform",
          `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${ang.toFixed(1)}) scale(1 ${flip})`,
        );
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [reduced]);

  const lanes = [0, 26, 52, 78, 104, 130];
  const runPath = lanePath(52); // avatar corre na 3.ª pista

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      style={{ opacity: 0.6 }}
    >
      {/* camada da pista: máscara radial que escurece o centro (zona do texto)
          para as linhas ficarem ainda mais claras onde há conteúdo por cima;
          o corredor corre numa camada à parte, sem máscara, para não esmorecer */}
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full"
        style={{
          WebkitMaskImage:
            "radial-gradient(135% 110% at 50% 46%, rgba(0,0,0,.18) 22%, rgba(0,0,0,.9) 74%)",
          maskImage:
            "radial-gradient(135% 110% at 50% 46%, rgba(0,0,0,.18) 22%, rgba(0,0,0,.9) 74%)",
        }}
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
      </svg>
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 h-full w-full"
      >
        <defs>
          <filter id="runner-glow" x="-150%" y="-150%" width="400%" height="400%">
            <feDropShadow dx="0" dy="0" stdDeviation="3" floodColor={C.orange} floodOpacity="0.85" />
          </filter>
        </defs>
        {/* caminho de medição do avatar (invisível) */}
        <path ref={pathRef} d={runPath} fill="none" stroke="none" />
        {reduced ? (
          <g transform={`translate(${TRACK.x + TRACK.r} ${TRACK.y})`}>
            <Runner color={C.orange} animate={false} />
          </g>
        ) : (
          [1, 0.14, 0.06].map((opacity, i) => (
            <g
              key={opacity}
              opacity={opacity}
              ref={(el) => {
                ghostRefs.current[i] = el;
              }}
            >
              <Runner color={C.orange} animate />
            </g>
          ))
        )}
      </svg>
      {/* véu para o conteúdo assentar bem por cima do vidro */}
      <div
        className="absolute inset-0"
        style={{ background: "radial-gradient(120% 90% at 50% 8%, transparent 40%, var(--bg) 100%)" }}
      />
    </div>
  );
}
