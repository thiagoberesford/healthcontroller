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

/* corredor: silhueta Material "directions_run", centrada no ponto da
   animação e sempre direita (sem rotate="auto" — nas curvas o boneco
   tombava e parecia estranho). Inclina 8º para a frente (lean de corrida)
   e o bob dá o ressalto do passo. Os "ghosts" atrás (mesma trajetória com
   begin negativo) fazem o rasto de movimento. */
const RUN_PATH =
  "M13.49 5.48c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm-3.6 13.9l1-4.4 2.1 2v6h2v-7.5l-2.1-2 .6-3c1.3 1.5 3.3 2.5 5.5 2.5v-2c-1.9 0-3.5-1-4.3-2.4l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.5.1-.8.1l-5.2 2.2v4.7h2v-3.4l1.8-.7-1.6 8.1-4.9-1-.4 2 7 1.4z";

function Runner({ color }) {
  return (
    <g className="runner-bob">
      <g transform="scale(1.5) translate(-12 -12)">
        <g transform="rotate(-8 12 12)">
          <path
            d={RUN_PATH}
            fill={color}
            style={{ filter: "drop-shadow(0 0 6px var(--glow-orange))" }}
          />
        </g>
      </g>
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
        {/* avatar a correr a pista toda — na reta inferior faz flip horizontal
            (keyTimes 0.5→0.669 = reta de baixo) para não andar "de costas"; nos
            pontos de flip a velocidade é horizontal, por isso não se nota.
            begin negativo = rasto de movimento (motion trail) */}
        {reduced ? (
          <g transform={`translate(${TRACK.x + TRACK.r}, ${TRACK.y})`}>
            <Runner color={C.orange} />
          </g>
        ) : (
          <>
            {[
              { begin: "-0.9s", opacity: 0.06 },
              { begin: "-0.45s", opacity: 0.14 },
              { begin: "0s", opacity: 1 },
            ].map((ghost) => (
              <g key={ghost.begin} opacity={ghost.opacity}>
                <animateMotion dur="22s" begin={ghost.begin} repeatCount="indefinite" path={runPath} />
                <g>
                  <animateTransform
                    attributeName="transform"
                    type="scale"
                    values="1 1; 1 1; -1 1; -1 1; 1 1"
                    keyTimes="0; 0.4999; 0.5; 0.6686; 0.6687"
                    dur="22s"
                    begin={ghost.begin}
                    repeatCount="indefinite"
                  />
                  <Runner color={C.orange} />
                </g>
              </g>
            ))}
          </>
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
