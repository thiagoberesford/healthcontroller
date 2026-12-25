/* Classificação dos treinos planeados (Treinus) por tipo.

   O Treinus não expõe um enum estável: o `name` começa pelo tipo escrito pelo
   treinador ("Rodagem seg 08/12", "Bike qua 10/12") e o `data` traz `genre` e
   `course_type` em texto livre. A heurística olha aos três, por ordem de
   confiança, e cai em "outro" quando não reconhece nada. */

export const PLAN_TYPES = {
  corrida: { label: "Corrida", soft: "--teal-soft", solid: "--teal", ink: "--teal-ink" },
  bike: { label: "Bike", soft: "--blue-soft", solid: "--blue", ink: "--blue-ink" },
  forca: { label: "Força", soft: "--orange-soft", solid: "--orange", ink: "--orange-ink" },
  natacao: { label: "Natação", soft: "--purple-soft", solid: "--purple", ink: "--purple-ink" },
  plyo: { label: "Plyo / core", soft: "--green-soft", solid: "--green", ink: "--green-ink" },
  outro: { label: "Outro", soft: "--card2", solid: "--muted", ink: "--muted" },
};

const RULES = [
  ["natacao", ["nata", "swim", "piscina", "aquatic"]],
  ["bike", ["bike", "cicl", "rolo", "btt", "bicicleta", "pedal"]],
  ["forca", ["força", "forca", "gym", "muscula", "hipertrofia", "peso", "forca "]],
  ["plyo", ["plyo", "pliometr", "salto", "core", "mobilidade", "alongamento"]],
  [
    "corrida",
    [
      "rodagem", "corrida", "correr", "interval", "fartlek", "tempo", "longo",
      "progressivo", "regenerativ", "limiar", "ritmo", "subida", "séries",
      "series", "repeti", "prova", "trail", "trilho",
    ],
  ],
];

/* tira acentos para comparar ("Força" -> "forca") */
const plain = (s) =>
  String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

export function planType(w) {
  const hay = plain(`${w?.name || ""} ${w?.data?.genre || ""} ${w?.data?.course_type || ""}`);
  for (const [type, words] of RULES) {
    if (words.some((word) => hay.includes(plain(word)))) return type;
  }
  return "outro";
}

/* tipo de atividade (Garmin/manual) -> tipo de plano, para casar "feito" por
   tipo: uma sessão de ginásio não pode marcar uma rodagem como feita.
   Tipos fora do mapa (walking, other, …) caem na heurística do nome. */
const ACTIVITY_TYPE_KIND = {
  running: "corrida",
  treadmill_running: "corrida",
  trail_running: "corrida",
  cycling: "bike",
  indoor_cycling: "bike",
  strength_training: "forca",
  gym: "forca",
  swimming: "natacao",
  lap_swimming: "natacao",
  open_water_swimming: "natacao",
};

export function activityPlanKind(a) {
  const k = ACTIVITY_TYPE_KIND[a?.type];
  if (k) return k;
  return planType({ name: a?.name });
}

export const planTypeMeta = (w) => PLAN_TYPES[planType(w)] || PLAN_TYPES.outro;
