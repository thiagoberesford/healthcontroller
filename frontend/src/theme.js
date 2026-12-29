/* Paleta via CSS vars (ver index.css) — o toggle light/dark muda a
   classe 'light' no <html> e os getters releem os valores em cada render. */
const cssVar = (name) =>
  typeof document === "undefined"
    ? ""
    : getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export const C = {
  get bg() { return cssVar("--bg"); },
  get card() { return cssVar("--card"); },
  get card2() { return cssVar("--card2"); },
  get border() { return cssVar("--border"); },
  get text() { return cssVar("--text"); },
  get muted() { return cssVar("--muted"); },
  get cyan() { return cssVar("--cyan"); },
  /* acento de marca único (laranja pista) e linha de rota no mapa */
  get accent() { return cssVar("--accent"); },
  get route() { return cssVar("--route"); },
  get teal() { return cssVar("--teal"); },
  get sky() { return cssVar("--sky"); },
  get blue() { return cssVar("--blue"); },
  get orange() { return cssVar("--orange"); },
  get green() { return cssVar("--green"); },
  get purple() { return cssVar("--purple"); },
  get pink() { return cssVar("--pink"); },
  get red() { return cssVar("--red"); },
  /* texto por cima de um preenchimento de acento vívido (teal, green, …) */
  get accentInk() { return cssVar("--accent-ink"); },
  /* fundos suaves das etiquetas de estado */
  get cyanSoft() { return cssVar("--cyan-soft"); },
  get tealSoft() { return cssVar("--teal-soft"); },
  get skySoft() { return cssVar("--sky-soft"); },
  get greenSoft() { return cssVar("--green-soft"); },
  get orangeSoft() { return cssVar("--orange-soft"); },
  get redSoft() { return cssVar("--red-soft"); },
  get blueSoft() { return cssVar("--blue-soft"); },
  get purpleSoft() { return cssVar("--purple-soft"); },
  get pinkSoft() { return cssVar("--pink-soft"); },
  /* tinta de acento sobre fundos tingidos (chips/pílulas) — par por acento */
  get cyanInk() { return cssVar("--cyan-ink"); },
  get tealInk() { return cssVar("--teal-ink"); },
  get skyInk() { return cssVar("--sky-ink"); },
  get blueInk() { return cssVar("--blue-ink"); },
  get greenInk() { return cssVar("--green-ink"); },
  get orangeInk() { return cssVar("--orange-ink"); },
  get purpleInk() { return cssVar("--purple-ink"); },
  get pinkInk() { return cssVar("--pink-ink"); },
  get redInk() { return cssVar("--red-ink"); },
  /* glow (drop-shadow) de anéis e numerais herói — par por acento */
  get glowCyan() { return cssVar("--glow-cyan"); },
  get glowTeal() { return cssVar("--glow-teal"); },
  get glowSky() { return cssVar("--glow-sky"); },
  get glowBlue() { return cssVar("--glow-blue"); },
  get glowGreen() { return cssVar("--glow-green"); },
  get glowOrange() { return cssVar("--glow-orange"); },
  get glowPink() { return cssVar("--glow-pink"); },
  get glowRed() { return cssVar("--glow-red"); },
  /* camada de vidro */
  get glass() { return cssVar("--glass"); },
  get glassStrong() { return cssVar("--glass-strong"); },
  get glassBorder() { return cssVar("--glass-border"); },
  get hair() { return cssVar("--glass-hair"); },
  /* superfície pop (tooltip, menu, modal) */
  get pop() { return cssVar("--pop"); },
  /* grelha dos gráficos e fundo das barras de progresso */
  get gridLine() { return cssVar("--grid-line"); },
  get track() { return cssVar("--track"); },
  /* pista de corrida do fundo animado */
  get trackBg() { return cssVar("--track-bg"); },
  get trackLine() { return cssVar("--track-line"); },
  get trackLineSoft() { return cssVar("--track-line-soft"); },
};

/* glow de um acento por nome ("green" -> C.glowGreen), para anéis/numerais */
export const glowOf = (name) =>
  C[`glow${name[0].toUpperCase()}${name.slice(1)}`] || C.glowTeal;

export const axisProps = {
  fontSize: 11,
  /* sem linhas de eixo pesadas: só os ticks, a muted, em mono de instrumento */
  axisLine: false,
  tickLine: false,
  get tick() { return { fill: C.muted, fontSize: 11, fontFamily: "var(--font-num)" }; },
  /* E4: menos ticks no eixo X em mobile (<640px); desktop mantém o
     auto-thinning do Recharts (preserveEnd) — interval=0 forçava todos */
  get interval() {
    if (typeof window === "undefined") return "preserveEnd";
    return window.innerWidth < 640 ? 2 : "preserveEnd";
  },
};

/* E4: para séries longas, ~5 etiquetas no eixo X em mobile (<640px);
   desktop mantém o auto-thinning do Recharts (preserveEnd). */
export const tickInterval = (n) => {
  if (typeof window === "undefined" || window.innerWidth >= 640) return "preserveEnd";
  return Math.max(1, Math.ceil((n || 1) / 5) - 1);
};

/* tooltip de vidro: superfície pop translúcida + blur, hairline clara */
export const tooltipStyle = {
  get background() { return C.pop; },
  get border() { return `1px solid ${C.glassBorder}`; },
  borderRadius: "var(--radius-sm)",
  get color() { return C.text; },
  fontSize: 12,
  get boxShadow() { return "var(--shadow-lift)"; },
  get backdropFilter() { return "var(--glass-blur)"; },
  WebkitBackdropFilter: "var(--glass-blur)",
  padding: "8px 10px",
};

export const fmtTime = (s) => {
  if (!s) return "—";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h${String(m).padStart(2, "0")}` : `${m}min`;
};

/* ---- tema ---- */
export const isLight = () =>
  typeof document !== "undefined" && document.documentElement.classList.contains("light");

export function setTheme(light) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("light", light);
  try {
    localStorage.setItem("hc-theme", light ? "light" : "dark");
  } catch (e) {}
}

export const savedThemeIsLight = () => {
  try {
    return localStorage.getItem("hc-theme") === "light";
  } catch (e) {
    return false;
  }
};
