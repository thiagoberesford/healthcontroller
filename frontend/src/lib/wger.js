/* Biblioteca pública wger (https://wger.de) — só frontend, sem chave.
   exerciseinfo traz traduções pt (language=pt) + categoria, músculos,
   equipamento, descrição e imagens. */
const BASE = "https://wger.de/api/v2";

const stripHtml = (s) =>
  (s || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const mapExercise = (e) => ({
  id: e.id,
  name: e.name,
  category: e.category?.name || "",
  muscles: (e.muscles || []).map((m) => m.name_en || m.name).join(", "),
  musclesPt: (e.muscles || []).map((m) => m.name).join(", "),
  equipment: (e.equipment || []).map((m) => m.name).join(", "),
  description: stripHtml(e.description),
  image: e.images?.length ? e.images[0].image : null,
  images: (e.images || []).map((i) => i.image).filter(Boolean),
});

export async function searchExercises(q, limit = 24) {
  const url = `${BASE}/exerciseinfo/?language=pt&limit=${limit}&search=${encodeURIComponent(q)}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`wger ${r.status}`);
  const d = await r.json();
  return (d.results || []).map(mapExercise);
}

export async function listCategories() {
  const r = await fetch(`${BASE}/exercisecategory/?language=pt&limit=50`);
  if (!r.ok) return [];
  const d = await r.json();
  return (d.results || []).map((c) => ({ id: c.id, name: c.name }));
}

export async function exercisesByCategory(catId, limit = 60) {
  const url = `${BASE}/exerciseinfo/?language=pt&limit=${limit}&category=${catId}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`wger ${r.status}`);
  const d = await r.json();
  return (d.results || []).map(mapExercise);
}
