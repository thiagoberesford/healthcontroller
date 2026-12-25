/* Aproximação da carga por zona corporal — ESTIMATIVA.
   O Suunto não mede músculos: distribuímos o TSS (ou os minutos) de cada
   treino por zonas a partir do tipo de atividade e, na força, dos nomes dos
   exercícios das séries registadas. Serve para ver o padrão da semana, não
   para prescrever. */

export const ZONES = ["pernas", "gluteos", "core", "costas", "peito", "ombros", "bracos"];

export const ZONE_LABEL = {
  pernas: "Pernas",
  gluteos: "Glúteos",
  core: "Core",
  costas: "Costas",
  peito: "Peito",
  ombros: "Ombros",
  bracos: "Braços",
};

/* distribuição por tipo de atividade (pesos relativos dentro do treino) */
const TYPE_ZONES = {
  running: { pernas: 1, gluteos: 0.5, core: 0.2 },
  trail_running: { pernas: 1, gluteos: 0.6, core: 0.25 },
  treadmill_running: { pernas: 1, gluteos: 0.4, core: 0.15 },
  indoor_cycling: { pernas: 0.9, gluteos: 0.5, core: 0.1 },
  cycling: { pernas: 0.9, gluteos: 0.5, core: 0.1 },
  walking: { pernas: 0.35, gluteos: 0.1 },
  strength_training: { core: 0.4, pernas: 0.3, costas: 0.3, peito: 0.3, ombros: 0.2, bracos: 0.3 },
  gym: { core: 0.4, pernas: 0.3, costas: 0.3, peito: 0.3, ombros: 0.2, bracos: 0.3 },
  swimming: { ombros: 1, costas: 0.6, core: 0.3 },
  lap_swimming: { ombros: 1, costas: 0.6, core: 0.3 },
  open_water_swimming: { ombros: 1, costas: 0.6, core: 0.4 },
};

const stripAccents = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/* heurística por nome de exercício (ordem importa: braços antes de pernas) */
const EXERCISE_RULES = [
  { zone: "ombros", words: ["ombro", "shoulder", "desenvolvimento", "militar", "elevacao lateral", "lateral raise", "face pull", "arnold"] },
  { zone: "bracos", words: ["biceps", "triceps", "curl", "rosca", "dips", "frances", "french press", "extensao de triceps", "pushdown"] },
  { zone: "peito", words: ["supino", "bench", "peito", "chest", "crucifixo", "fly", "flexao de braco", "push-up", "pushup", "peck deck"] },
  { zone: "costas", words: ["remada", "row", "puxada", "pull-up", "pullup", "barra fixa", "pulldown", "lat ", "peso morto", "deadlift", "hiperextens"] },
  { zone: "core", words: ["prancha", "plank", "abdom", "core", "crunch", "sit-up", "elevacao de pernas", "russian twist", "pallof", "dead bug"] },
  { zone: "gluteos", words: ["gluteo", "glute", "hip thrust", "ponte", "elevacao pelvica", "kickback"] },
  { zone: "pernas", words: ["agachamento", "squat", "leg press", "afundo", "lunge", "passada", "gemeo", "calf", "extensao de pernas", "flexao de pernas", "stiff", "step-up", "subida ao banco"] },
];

/* carga de um treino em unidades comparáveis a TSS: usa-se o TSS oficial
   quando existe; sem TSS, ~50 TSS/hora (intensidade média assumida) */
const loadOf = (a) => {
  if (a.tss) return a.tss;
  if (!a.duration_s) return 0;
  return (a.duration_s / 3600) * 50;
};

export function zoneOfExercise(name) {
  const n = stripAccents(name);
  for (const rule of EXERCISE_RULES) {
    if (rule.words.some((w) => n.includes(stripAccents(w)))) return rule.zone;
  }
  return null;
}

/**
 * @param activities  treinos das janela (activities, com type/tss/duration_s)
 * @param setsByKey   { `${source}|${source_key}`: [{exercise, sets}] }
 * @returns {{ zones: Record<string, number>, max: number, total: number }}
 */
export function computeBodyLoad(activities = [], setsByKey = {}) {
  const raw = Object.fromEntries(ZONES.map((z) => [z, 0]));
  let total = 0;

  for (const a of activities) {
    const load = loadOf(a);
    if (!load) continue;
    total += load;
    const key = `${a.source}|${a.source_key}`;
    const sets = setsByKey[key];
    const isStrength = a.type === "strength_training" || a.type === "gym";

    if (isStrength && sets?.length) {
      // distribui pela contagem de séries de cada zona; exercícios sem
      // correspondência vão para a distribuição genérica de força
      const byZone = {};
      let unmatched = 0;
      for (const s of sets) {
        const z = zoneOfExercise(s.exercise);
        const n = s.sets || 1;
        if (z) byZone[z] = (byZone[z] || 0) + n;
        else unmatched += n;
      }
      const matched = Object.values(byZone).reduce((x, y) => x + y, 0);
      const generic = TYPE_ZONES.strength_training;
      const genericTotal = Object.values(generic).reduce((x, y) => x + y, 0);
      if (matched) {
        for (const [z, n] of Object.entries(byZone)) raw[z] += (n / matched) * load * 0.8;
      }
      if (unmatched || !matched) {
        const share = !matched ? load : (unmatched / (matched + unmatched)) * load;
        for (const [z, w] of Object.entries(generic)) raw[z] += (w / genericTotal) * share;
      }
      continue;
    }

    const dist =
      TYPE_ZONES[a.type] ||
      (/(swim|pool|open_water)/.test(String(a.type)) ? TYPE_ZONES.swimming : null);
    if (!dist) continue;
    const sum = Object.values(dist).reduce((x, y) => x + y, 0);
    for (const [z, w] of Object.entries(dist)) raw[z] += (w / sum) * load;
  }

  const max = Math.max(0, ...Object.values(raw));
  const zones = Object.fromEntries(
    Object.entries(raw).map(([z, v]) => [z, max ? v / max : 0]),
  );
  return { zones, max, total };
}

/** frase do género "As pernas levam a carga" (reel-style, em pt-PT) */
export function loadSentence(zones) {
  const ranked = Object.entries(zones)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1]);
  if (!ranked.length) return "Sem carga classificada nos últimos 7 dias.";
  const top = ranked[0];
  const second = ranked[1];
  if (second && second[1] >= top[1] * 0.8) {
    return `Maior carga: ${ZONE_LABEL[top[0]].toLowerCase()} e ${ZONE_LABEL[second[0]].toLowerCase()}.`;
  }
  return `Maior carga: ${ZONE_LABEL[top[0]].toLowerCase()}.`;
}
