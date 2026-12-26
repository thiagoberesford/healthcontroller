/* Export dos dados do utilizador (JSON completo + CSV por dataset).
   Usa apenas os métodos existentes do api — sem deps novas. */
import { api } from "./api.js";

const RANGE_START = "2020-01-01";
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export async function collectAllData() {
  const end = todayIso();
  const [daily, activities, meals, body, hydration, trainingLoad, planned, goals, checkins, races] =
    await Promise.all([
      api.listGarminDaily(RANGE_START, end),
      api.listGarminActivities(RANGE_START, end),
      api.listMeals(),
      api.listBody(),
      api.listHydration(RANGE_START),
      api.listTrainingLoad(RANGE_START, end),
      api.listPlannedWorkouts(),
      api.getNutritionGoals(),
      api.listCheckins(RANGE_START, end),
      api.listRaceTargets(),
    ]);
  return {
    exportado_em: new Date().toISOString(),
    daily,
    activities,
    meals,
    body,
    hydration,
    training_load: trainingLoad,
    planned_workouts: planned,
    nutrition_goals: goals,
    checkins,
    race_targets: races,
  };
}

export function downloadFile(filename, text, mime = "application/json") {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 0);
}

const csvCell = (v) => {
  if (v == null) return "";
  if (typeof v === "object") return `"${JSON.stringify(v).replaceAll('"', '""')}"`;
  let s = String(v);
  // neutraliza fórmulas ao abrir o CSV no Excel/LibreOffice (=cmd, +, -, @, tab, CR)
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[\",\n;]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};

export function toCsv(rows) {
  if (!rows?.length) return "";
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const head = cols.map(csvCell).join(";");
  const lines = rows.map((r) => cols.map((c) => csvCell(r[c])).join(";"));
  return `${head}\n${lines.join("\n")}\n`;
}

const stamp = () => todayIso();

export function exportJson(data) {
  downloadFile(`healthcontroller-${stamp()}.json`, JSON.stringify(data, null, 2));
}

/* Um CSV por dataset (downloads sequenciais — sem zip sem nova dep). */
export function exportCsvs(data) {
  const sets = {
    daily: data.daily,
    activities: data.activities,
    meals: data.meals,
    body: data.body,
    hydration: data.hydration,
    training_load: data.training_load,
    planned_workouts: data.planned_workouts,
    checkins: data.checkins,
  };
  let i = 0;
  for (const [name, rows] of Object.entries(sets)) {
    if (!rows?.length) continue;
    const text = toCsv(rows);
    if (!text) continue;
    const delay = i * 250;
    i += 1;
    setTimeout(() => downloadFile(`healthcontroller-${name}-${stamp()}.csv`, text, "text/csv"), delay);
  }
  return i;
}
