/* Import de CSV (sem deps novas). Formatos detetados pelo cabeçalho:
   - corpo:      data;peso;musculo;gordura;fonte
   - hidratação: data;ml
   - refeições:  data;hora;texto;itens(json opcional);kcal;proteina;carbo;gordura
   Delimitador ; ou , detetado automaticamente; aspas suportadas. */
import { api } from "./api.js";

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQ = false;
  const s = text.replace(/^\uFEFF/, ""); // BOM
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQ) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          cell += '"';
          i++;
        } else inQ = false;
      } else cell += ch;
    } else if (ch === '"') {
      inQ = true;
    } else if (ch === ";" || ch === "," || ch === "\t") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.length > 1 || row[0].trim() !== "") rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.length > 1 || row[0].trim() !== "") rows.push(row);
  return rows;
}

const norm = (h) => h.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const num = (v) => {
  const n = parseFloat(String(v || "").replace(",", ".").replace(/[^\d.\-]/g, ""));
  return Number.isFinite(n) ? n : null;
};
const dateOk = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || "").trim());

export async function importCsvText(text) {
  const rows = parseCsv(text);
  if (rows.length < 2) return { kind: "desconhecido", imported: 0, skipped: 0, detail: "cabeçalho não reconhecido ou ficheiro vazio" };
  const head = rows[0].map(norm);
  const col = (...names) => head.findIndex((h) => names.some((n) => h === norm(n)));
  const iDate = col("data", "date", "dia");
  const dataRows = rows.slice(1).filter((r) => r.some((c) => String(c).trim() !== ""));

  /* corpo */
  const iPeso = col("peso", "weight", "peso_kg");
  if (iDate >= 0 && iPeso >= 0) {
    const iMus = col("musculo", "muscle", "musculo_kg");
    const iFat = col("gordura", "fat", "gordura_pct", "fat_pct", "%");
    const iSrc = col("fonte", "source");
    let ok = 0;
    let skip = 0;
    for (const r of dataRows) {
      const d = String(r[iDate] || "").trim();
      const w = num(r[iPeso]);
      if (!dateOk(d) || w == null) {
        skip++;
        continue;
      }
      await api.addBody(
        {
          weight_kg: w,
          muscle_kg: iMus >= 0 ? num(r[iMus]) : null,
          fat_pct: iFat >= 0 ? num(r[iFat]) : null,
          source: (iSrc >= 0 && r[iSrc] ? String(r[iSrc]).trim() : "import"),
        },
        d,
      );
      ok++;
    }
    return { kind: "corpo", imported: ok, skipped: skip };
  }

  /* hidratação */
  const iMl = col("ml", "agua", "water", "ml_agua");
  if (iDate >= 0 && iMl >= 0) {
    let ok = 0;
    let skip = 0;
    for (const r of dataRows) {
      const d = String(r[iDate] || "").trim();
      const ml = num(r[iMl]);
      if (!dateOk(d) || ml == null) {
        skip++;
        continue;
      }
      await api.setWater(d, ml);
      ok++;
    }
    return { kind: "hidratação", imported: ok, skipped: skip };
  }

  /* refeições */
  const iText = col("texto", "text", "refeicao", "descricao");
  const iKcal = col("kcal", "calorias");
  if (iDate >= 0 && (iText >= 0 || iKcal >= 0)) {
    const iTime = col("hora", "time");
    const iItems = col("itens", "items");
    const iP = col("proteina", "protein");
    const iC = col("carbo", "carbs", "hidratos");
    const iF = col("gordura", "fat");
    let ok = 0;
    let skip = 0;
    for (const r of dataRows) {
      const d = String(r[iDate] || "").trim();
      if (!dateOk(d)) {
        skip++;
        continue;
      }
      const text = iText >= 0 ? String(r[iText] || "").trim() : "importado";
      let items = null;
      if (iItems >= 0 && r[iItems] && String(r[iItems]).trim().startsWith("[")) {
        try {
          items = JSON.parse(r[iItems]);
        } catch (e) {
          items = null;
        }
      }
      const totals =
        iKcal >= 0 && num(r[iKcal]) != null
          ? {
              kcal: num(r[iKcal]) || 0,
              protein: iP >= 0 ? num(r[iP]) || 0 : 0,
              carbs: iC >= 0 ? num(r[iC]) || 0 : 0,
              fat: iF >= 0 ? num(r[iF]) || 0 : 0,
            }
          : null;
      await api.addMeal(text || "importado", items, iTime >= 0 ? String(r[iTime] || "").trim() || undefined : undefined, d, totals);
      ok++;
    }
    return { kind: "refeições", imported: ok, skipped: skip };
  }

  return { kind: "desconhecido", imported: 0, skipped: dataRows.length, detail: "cabeçalho: " + head.join(",") };
}

export async function importCsvFile(file) {
  const text = await file.text();
  return importCsvText(text);
}
