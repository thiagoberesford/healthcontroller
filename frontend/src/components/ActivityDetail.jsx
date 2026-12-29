import React, { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { C, axisProps, tickInterval, tooltipStyle } from "../theme.js";
import { MAP_ATTRIBUTION, mapTiles } from "../lib/mapTiles.js";
import { AreaGradient, Modal } from "./ui.jsx";
import { XIcon } from "./icons.jsx";
import { api } from "../lib/api.js";
import {
  TYPE_LABEL,
  TYPE_COLOR,
  fmtDate,
  fmtDuration,
  fmtPace,
  RUN_TYPES,
} from "../lib/garmin.js";

const ZONES = [
  { label: "Z1 · Recovery", pct: [0, 0.6], color: C.sky },
  { label: "Z2 · Aerobic", pct: [0.6, 0.7], color: C.green },
  { label: "Z3 · Tempo", pct: [0.7, 0.8], color: C.teal },
  { label: "Z4 · Threshold", pct: [0.8, 0.9], color: C.orange },
  { label: "Z5 · Anaerobic", pct: [0.9, 1.01], color: C.red },
];

function MapCard({ polyline }) {
  const ref = useRef(null);

  useEffect(() => {
    if (!ref.current || !polyline?.length) return;
    const map = L.map(ref.current, { attributionControl: true });
    const tiles = mapTiles();
    L.tileLayer(tiles.base, { attribution: MAP_ATTRIBUTION, maxZoom: 16 }).addTo(map);
    L.tileLayer(tiles.reference, { maxZoom: 16 }).addTo(map);
    L.polyline(polyline, { color: C.route, weight: 8, opacity: 0.16, interactive: false }).addTo(map);
    const line = L.polyline(polyline, { color: C.route, weight: 3, opacity: 0.95 }).addTo(map);
    L.circleMarker(polyline[0], { radius: 5, color: C.green, fillColor: C.green, fillOpacity: 1 }).addTo(map);
    L.circleMarker(polyline[polyline.length - 1], { radius: 5, color: C.red, fillColor: C.red, fillOpacity: 1 }).addTo(map);
    map.fitBounds(line.getBounds(), { padding: [18, 18] });
    return () => map.remove();
  }, [polyline]);

  if (!polyline?.length) return null;
  return (
    <div
      ref={ref}
      style={{ height: 300, borderRadius: 12, border: `1px solid ${C.border}` }}
    />
  );
}

/* Painel de uma série do treino (elevação, ritmo, cadência, …).
   Sem dados, o painel não é renderizado — treino indoor não tem GPS/potência. */
function SeriesPanel({ title, note, children }) {
  return (
    <div className="rounded-xl p-3" style={{ background: C.glassStrong }}>
      <h3 className="mb-1 px-1 text-xs font-semibold" style={{ color: C.text }}>{title}</h3>
      {note && (
        <p className="mb-1 px-1 text-[11px]" style={{ color: C.muted }}>{note}</p>
      )}
      {children}
    </div>
  );
}

/* [[t_s, valor], …] -> [{min, value}] com ~400 pontos (Recharts não precisa
   de mais e 2 s de resolução dá milhares de amostras por treino). */
function toMinuteSeries(series, max = 400) {
  if (!series?.length) return [];
  const step = Math.max(1, Math.ceil(series.length / max));
  return series
    .filter((_, i) => i % step === 0)
    .map(([t, v]) => ({ min: +(Number(t) / 60).toFixed(1), value: Number(v) }));
}

export default function ActivityDetail({ activity, onClose }) {
  const [detail, setDetail] = useState(null);
  /* análise backend: zonas (FC máx do utilizador), GAP, HR drift */
  const [analysis, setAnalysis] = useState(null);
  const [shoes, setShoes] = useState([]);
  const [shoe, setShoe] = useState("");
  const [note, setNote] = useState({ rpe: null, feeling: "" });
  const [strengthRows, setStrengthRows] = useState(null);
  const [lastStrength, setLastStrength] = useState([]);
  /* tags da atividade + todas (para sugestões) */
  const [allTags, setAllTags] = useState([]);
  const [tagInput, setTagInput] = useState("");
  /* tab ativa dos gráficos de séries (índice em seriesPanels) */
  const [seriesTab, setSeriesTab] = useState(0);

  const a = activity;
  const isStrength = a?.type === "strength_training" || a?.type === "gym";

  useEffect(() => {
    let alive = true;
    setDetail(null);
    api.getActivityDetail(activity.source, activity.source_key).then((d) => {
      if (alive) setDetail(d || "none");
    });
    api.getActivityAnalysis(activity.source, activity.source_key).then((an) => {
      if (alive) setAnalysis(an);
    });
    api.listShoes().then((s) => {
      if (alive) setShoes(s.filter((x) => !x.retired));
    });
    api.listShoeAssignments().then((asg) => {
      if (!alive) return;
      const mine = asg.find((x) => x.source === activity.source && x.source_key === activity.source_key);
      setShoe(mine?.shoe_id || "");
    });
    api.getActivityNote(activity.source, activity.source_key).then((n) => {
      if (alive && n) setNote({ rpe: n.rpe ?? null, feeling: n.feeling || "" });
    });
    api.listActivityTags().then((t) => {
      if (alive) setAllTags(t || []);
    });
    if ((activity.type === "strength_training" || activity.type === "gym")) {
      api.listStrengthSets(activity.source, activity.source_key).then((rows) => {
        if (alive) setStrengthRows(rows || []);
      });
      // lembrete: séries do treino de força anterior
      api.listGarminActivities().then((acts) => {
        if (!alive) return;
        const prev = acts.find(
          (x) =>
            (x.type === "strength_training" || x.type === "gym") &&
            x.start < activity.start,
        );
        if (prev) {
          api.listStrengthSets(prev.source, prev.source_key).then((rows) => {
            if (alive) setLastStrength(rows || []);
          });
        }
      });
    }
    return () => {
      alive = false;
    };
  }, [activity]);

  const myTags = allTags
    .filter((t) => t.source === activity.source && String(t.source_key) === String(activity.source_key))
    .map((t) => t.tag);
  const suggestions = [...new Set(allTags.map((t) => t.tag))]
    .filter((t) => !myTags.includes(t) && (!tagInput || t.includes(tagInput.trim().toLowerCase())))
    .slice(0, 6);

  const addTag = async (tag) => {
    const clean = String(tag || tagInput).trim().toLowerCase().replace(/\s+/g, " ");
    if (!clean || myTags.includes(clean)) return;
    if (await api.addActivityTag(activity.source, String(activity.source_key), clean)) {
      setAllTags((ts) => [...ts, { source: activity.source, source_key: String(activity.source_key), tag: clean }]);
      setTagInput("");
    }
  };
  const removeTag = async (tag) => {
    if (await api.deleteActivityTag(activity.source, String(activity.source_key), tag)) {
      setAllTags((ts) => ts.filter((t) => !(t.source === activity.source && String(t.source_key) === String(activity.source_key) && t.tag === tag)));
    }
  };

  const addStrengthRow = () => {
    setStrengthRows((rows) => [
      ...(rows || []),
      {
        source: activity.source,
        source_key: activity.source_key,
        exercise: "",
        sets: 3,
        reps: 10,
        weight_kg: null,
      },
    ]);
  };

  const saveStrengthRow = async (row, idx) => {
    if (!row.exercise?.trim()) return;
    const saved = await api.saveStrengthSet(row);
    if (saved) {
      setStrengthRows((rows) => rows.map((r, i) => (i === idx ? saved : r)));
    }
  };

  const removeStrengthRow = async (row, idx) => {
    if (row.id) await api.deleteStrengthSet(row.id);
    setStrengthRows((rows) => rows.filter((_, i) => i !== idx));
  };

  const saveNote = async (patch) => {
    const next = { ...note, ...patch };
    setNote(next);
    await api.setActivityNote(activity.source, activity.source_key, next);
  };

  const changeShoe = async (shoeId) => {
    setShoe(shoeId);
    if (shoeId) await api.setShoeAssignment(activity.source, activity.source_key, shoeId);
    else await api.removeShoeAssignment(activity.source, activity.source_key);
  };

  const isRun = RUN_TYPES.has(a.type);
  const pace = a.distance_km > 0 && a.duration_s ? a.duration_s / a.distance_km : null;

  const splits = detail && detail !== "none" ? detail.splits || [] : [];
  const gear = detail && detail !== "none" ? detail.gear || [] : [];
  const polyline = detail && detail !== "none" ? detail.polyline || [] : [];
  const hrSeries = detail && detail !== "none" ? detail.hr || [] : [];
  const distSeries = detail && detail !== "none" ? detail.dist_series || [] : [];
  const speedSeries = detail && detail !== "none" ? detail.speed || [] : [];
  const elevSeries = detail && detail !== "none" ? detail.elevation || [] : [];
  const cadSeries = detail && detail !== "none" ? detail.cadence || [] : [];
  const powerSeries = detail && detail !== "none" ? detail.power || [] : [];
  const spo2Series = detail && detail !== "none" ? detail.spo2 || [] : [];
  const hrvSeries = detail && detail !== "none" ? detail.hrv || [] : [];


  /* distância cumulativa (t, m) — da série de distância (Suunto) ou
     integrando a série de velocidade (Garmin); partilhada pelos gráficos */
  const cumSeries = useMemo(() => {
    if (distSeries.length) return distSeries;
    if (!speedSeries.length) return [];
    let d = 0;
    let pt = 0;
    return speedSeries.map(([t, v]) => {
      d += (Number(v) || 0) * (Number(t) - pt);
      pt = Number(t);
      return [Number(t), d];
    });
  }, [distSeries, speedSeries]);

  const paceChart = useMemo(() => {
    const cum = cumSeries;
    if (!cum.length || !a.duration_s) return [];
    const distAt = (t) => {
      if (t <= cum[0][0]) return cum[0][1];
      for (let i = 1; i < cum.length; i++) {
        if (cum[i][0] >= t) {
          const [t0, d0] = cum[i - 1];
          const [t1, d1] = cum[i];
          const f = t1 > t0 ? (t - t0) / (t1 - t0) : 1;
          return d0 + (d1 - d0) * f;
        }
      }
      return cum[cum.length - 1][1];
    };
    const out = [];
    for (let m = 0; m * 60 < a.duration_s && m < 120; m++) {
      const t0 = m * 60;
      const t1 = Math.min((m + 1) * 60, a.duration_s);
      const dm = distAt(t1) - distAt(t0);
      out.push({
        min: m + 1,
        pace: dm > 3 ? Math.round((1000 / dm) * (t1 - t0)) : null, // s/km
      });
    }
    return out;
  }, [distSeries, speedSeries, a.duration_s]);

  /* resumo da estrutura do treino: aquecimento / repetições / desaquecimento.
     Bins de 15s + 2-means (rápido/lento) + segmentos — reconhece padrões
     tipo 3' corrida / 1' caminhada × N que o bin de 1 minuto fragmentava */
  const structure = useMemo(() => {
    if (!cumSeries.length || !a.duration_s) return null;
    const BIN = 10; // s — fino o suficiente para 3'/1' sem fragmentar
    const distAt2 = (t) => {
      const cum = cumSeries;
      if (t <= cum[0][0]) return cum[0][1];
      for (let i = 1; i < cum.length; i++) {
        if (cum[i][0] >= t) {
          const [t0, d0] = cum[i - 1];
          const [t1, d1] = cum[i];
          const f = t1 > t0 ? (t - t0) / (t1 - t0) : 1;
          return d0 + (d1 - d0) * f;
        }
      }
      return cum[cum.length - 1][1];
    };
    const bins = [];
    for (let t = 0; t + BIN <= a.duration_s; t += BIN) {
      const dm = distAt2(t + BIN) - distAt2(t);
      const pace = dm > 1.5 ? (1000 / dm) * BIN : null;
      // descarta parados/arranque GPS (>18:00/km): contaminavam o clustering
      if (pace && pace < 18 * 60) bins.push({ t0: t, t1: t + BIN, pace });
    }
    if (bins.length < 4) return null;
    const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
    const avg = (arr) => (arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : null);

    const paces = bins.map((b) => b.pace).sort((x, y) => x - y);
    const median = paces[Math.floor(paces.length / 2)];
    const spread = (paces[paces.length - 1] - paces[0]) / median;
    const total = Math.round(a.duration_s / 60);
    const continuous = (label) => ({
      rows: [{ label: "Contínuo", min: total, pct: 100, value: `${total} min · ${fmt(median)}/km`, color: C.teal }],
    });
    if (spread < 0.3) return continuous();

    // 2-means 1D: separa rápido/lento sem depender da mediana
    let lo = paces[0];
    let hi = paces[paces.length - 1];
    for (let it = 0; it < 10; it++) {
      const mid = (lo + hi) / 2;
      const a1 = paces.filter((p) => p < mid);
      const b1 = paces.filter((p) => p >= mid);
      if (!a1.length || !b1.length) break;
      const nlo = avg(a1);
      const nhi = avg(b1);
      if (Math.abs(nlo - lo) < 0.5 && Math.abs(nhi - hi) < 0.5) break;
      lo = nlo;
      hi = nhi;
    }
    const thr = (lo + hi) / 2;
    bins.forEach((b) => (b.fast = b.pace < thr));

    // segmentos contíguos do mesmo tipo; ruído <15s funde no anterior
    const segs = [];
    for (const b of bins) {
      const last = segs[segs.length - 1];
      if (last && last.fast === b.fast) {
        last.t1 = b.t1;
        last.paces.push(b.pace);
      } else {
        segs.push({ fast: b.fast, t0: b.t0, t1: b.t1, paces: [b.pace] });
      }
    }
    const merged = [];
    for (const s of segs) {
      const prev = merged[merged.length - 1];
      if (prev && s.t1 - s.t0 <= BIN) {
        prev.t1 = s.t1;
        prev.paces.push(...s.paces);
      } else {
        merged.push(s);
      }
    }
    // segmentos do mesmo tipo separados só por bins descartados (GPS)
    // pertencem ao mesmo bloco — ex.: desaquecimento partido em dois
    const joined = [];
    for (const s of merged) {
      const prev = joined[joined.length - 1];
      if (prev && prev.fast === s.fast && s.t0 - prev.t1 <= 2 * BIN) {
        prev.t1 = s.t1;
        prev.paces.push(...s.paces);
      } else {
        joined.push(s);
      }
    }
    const blocks = joined;
    if (blocks.length < 3) return continuous();

    // aquecimento/desaquecimento: segmentos lentos >=90s nas pontas
    let i0 = 0;
    let i1 = blocks.length - 1;
    const wu = !blocks[0].fast && blocks[0].t1 - blocks[0].t0 >= 90 ? blocks[i0++] : null;
    const cd = !blocks[i1].fast && blocks[i1].t1 - blocks[i1].t0 >= 90 && i1 > i0 ? blocks[i1--] : null;
    const mid = blocks.slice(i0, i1 + 1);
    const fastSegs = mid.filter((s) => s.fast);
    const slowSegs = mid.filter((s) => !s.fast);
    if (fastSegs.length < 2) return continuous();

    const dur = (s) => s.t1 - s.t0;
    const med = (arr) => {
      const v = [...arr].sort((x, y) => x - y);
      return v[Math.floor(v.length / 2)];
    };
    // arredondamento a 30s: 190s de corrida é '3'', não '3,2''
    const runLen = Math.round(med(fastSegs.map(dur)) / 30) * 30;
    const recLen = slowSegs.length ? Math.round(med(slowSegs.map(dur)) / 30) * 30 : null;
    /* se as repetições começam com corrida, a 1.ª caminhada da 1.ª
       repetição está fundida no aquecimento (mesmo ritmo, segmento
       contíguo) — separar: aquecimento = bloco - recuperação típica */
    const wuAdj =
      wu && mid.length && mid[0].fast && slowSegs.length && dur(wu) - med(slowSegs.map(dur)) >= 90
        ? { ...wu, t1: wu.t1 - med(slowSegs.map(dur)) }
        : wu;
    const runPace = avg(fastSegs.flatMap((s) => s.paces));
    const recPace = slowSegs.length ? avg(slowSegs.flatMap((s) => s.paces)) : null;
    const fmtDur = (s) => (s % 60 === 0 ? `${s / 60}'` : `${(s / 60).toFixed(1).replace(".", ",")}'`);
    const recWord = recPace >= 540 ? "caminhada" : "rec."; // >9:00/km = caminhar
    const rows = [];
    const midMin = Math.round((mid[mid.length - 1].t1 - mid[0].t0) / 60);
    const totalMin = Math.round(a.duration_s / 60);
    if (wuAdj) {
      rows.push({
        label: "Aquecimento",
        min: Math.round(dur(wuAdj) / 60),
        pct: +((dur(wuAdj) / a.duration_s) * 100).toFixed(1),
        value: `${Math.round(dur(wuAdj) / 60)} min · ${fmt(avg(wuAdj.paces))}/km`,
        color: C.blue,
      });
    }
    rows.push({
      label: `${fastSegs.length} repetições${runLen ? ` · ${fmtDur(runLen)}${recLen ? ` / ${fmtDur(recLen)}` : ""}` : ""}`,
      min: midMin,
      pct: +((1 - (wuAdj ? dur(wuAdj) : 0) / a.duration_s - (cd ? dur(cd) : 0) / a.duration_s) * 100).toFixed(1),
      value: recPace
        ? `corrida ${fmt(runPace)}/km · ${recWord} ${fmt(recPace)}/km`
        : `${fmt(runPace)}/km`,
      color: C.orange,
    });
    if (cd) {
      rows.push({
        label: "Desaquecimento",
        min: Math.round(dur(cd) / 60),
        pct: +((dur(cd) / a.duration_s) * 100).toFixed(1),
        value: `${Math.round(dur(cd) / 60)} min · ${fmt(avg(cd.paces))}/km`,
        color: C.purple,
      });
    }
    return { rows };
  }, [distSeries, speedSeries, a.duration_s]);

  const hrChart = useMemo(() => {
    if (!hrSeries.length) return [];
    const t0 = hrSeries[0][0];
    return hrSeries
      .filter(([, bpm]) => bpm)
      .map(([t, bpm]) => ({ min: +((t - t0) / 60).toFixed(1), bpm: Math.round(bpm) }));
  }, [hrSeries]);

  const hrAvg = hrChart.length
    ? Math.round(hrChart.reduce((s, p) => s + p.bpm, 0) / hrChart.length)
    : null;

  /* séries do SML (2 s): elevação, cadência, potência, SpO2, HRV, ritmo */
  const elevChart = useMemo(() => toMinuteSeries(elevSeries), [elevSeries]);
  const cadChart = useMemo(() => toMinuteSeries(cadSeries), [cadSeries]);
  const powerChart = useMemo(() => toMinuteSeries(powerSeries), [powerSeries]);
  const spo2Chart = useMemo(() => toMinuteSeries(spo2Series), [spo2Series]);
  const hrvChart = useMemo(() => toMinuteSeries(hrvSeries), [hrvSeries]);
  const paceSeries = useMemo(() => paceChart.filter((p) => p.pace), [paceChart]);
  const hasExtraSeries =
    elevChart.length > 1 || paceSeries.length > 1 || cadChart.length > 1 ||
    powerChart.length > 1 || spo2Chart.length > 1 || hrvChart.length > 1;

  const zones = useMemo(() => {
    /* zonas persistidas pelo analysis_sync (FC máx do utilizador); fallback:
       cálculo local com a FC máx da sessão */
    const persisted = analysis?.zones;
    if (persisted?.length) {
      const total = persisted.reduce((s, x) => s + (x.seconds || 0), 0);
      return ZONES.map((zdef) => {
        const secs = persisted.find((x) => x.label === zdef.label)?.seconds || 0;
        return { ...zdef, seconds: secs, pct: total ? +((secs / total) * 100).toFixed(1) : 0 };
      });
    }
    if (hrSeries.length < 2) return [];
    const hrMax = Math.max(...hrSeries.map(([, b]) => b).filter(Boolean));
    if (!hrMax) return [];
    let prev = hrSeries[0][0];
    const times = new Map();
    for (let i = 1; i < hrSeries.length; i++) {
      const [t, bpm] = hrSeries[i];
      const dt = t - prev;
      prev = t;
      if (!bpm || dt <= 0 || dt > 600) continue;
      for (const z of ZONES) {
        if (bpm >= z.pct[0] * hrMax && bpm < z.pct[1] * hrMax) {
          times.set(z.label, (times.get(z.label) || 0) + dt);
          break;
        }
      }
    }
    const total = [...times.values()].reduce((s, v) => s + v, 0);
    return ZONES.map((z) => ({
      ...z,
      seconds: times.get(z.label) || 0,
      pct: total ? +(((times.get(z.label) || 0) / total) * 100).toFixed(1) : 0,
    }));
  }, [hrSeries, analysis]);

  const elevGain = splits.reduce((s, l) => s + (l.elev_gain || 0), 0);
  const cadenceParts = splits.filter((l) => l.cadence);
  const cadence = cadenceParts.length
    ? Math.round(cadenceParts.reduce((s, l) => s + l.cadence, 0) / cadenceParts.length)
    : null;

  /* detalhe do treino vindo do Suunto (activities.avg_speed/max_speed em m/s);
     fallback: distância/duração e a elevação somada dos splits */
  const avgSpeedMs =
    a.avg_speed || (a.distance_km > 0 && a.duration_s ? (a.distance_km * 1000) / a.duration_s : null);
  const maxSpeedMs = a.max_speed || null;
  const ascentM = a.ascent || (elevGain ? Math.round(elevGain) : null);
  const cadenceAvg = a.avg_cadence ? Math.round(a.avg_cadence) : cadence;
  const speedLabel = isRun ? "Ritmo médio" : "Vel. média";

  const metrics = [
    { label: "Distância", value: a.distance_km ? a.distance_km.toFixed(2) : "—", unit: "km" },
    { label: "Duração", value: fmtDuration(a.duration_s), unit: "" },
    ...(isRun
      ? [{ label: speedLabel, value: avgSpeedMs ? fmtPace(avgSpeedMs) : "—", unit: "/km" }]
      : a.distance_km
        ? [{ label: speedLabel, value: avgSpeedMs ? (avgSpeedMs * 3.6).toFixed(1) : "—", unit: "km/h" }]
        : []),
    ...(isRun && maxSpeedMs ? [{ label: "Ritmo máx", value: fmtPace(maxSpeedMs), unit: "/km" }] : []),
    { label: "FC média", value: a.avg_hr ?? "—", unit: "bpm" },
    ...(a.max_hr ? [{ label: "FC máx", value: a.max_hr, unit: "bpm" }] : []),
    { label: "Calorias", value: a.kcal ?? "—", unit: "kcal" },
    ...(analysis?.gap
      ? [{
          label: "GAP médio",
          value: fmtPace(1000 / analysis.gap.pace_s),
          unit: `/km${analysis.gap.delta_s ? ` (Δ ${analysis.gap.delta_s > 0 ? "+" : ""}${Math.round(analysis.gap.delta_s)}s)` : ""}`,
        }]
      : []),
    ...(analysis?.hr_drift_bpm != null
      ? [{
          label: "HR drift",
          value: `${analysis.hr_drift_bpm > 0 ? "+" : ""}${analysis.hr_drift_bpm}`,
          unit: "bpm",
        }]
      : []),
    ...(a.weather?.temp_c != null
      ? [{
          label: "Meteo",
          value: `${Math.round(a.weather.temp_c)}°C`,
          unit: ` · vento ${Math.round(a.weather.wind_kmh ?? 0)} km/h${a.weather.precip_mm > 0 ? ` · chuva ${a.weather.precip_mm}mm` : ""}`,
        }]
      : []),
    ...(ascentM
      ? [{
          label: "Elevação +",
          value: Math.round(ascentM),
          unit: a.descent ? `m · −${Math.round(a.descent)}` : "m",
        }]
      : []),
    ...(cadenceAvg ? [{ label: "Cadência média", value: cadenceAvg, unit: "spm" }] : []),
    ...(a.avg_power
      ? [{ label: "Potência média", value: Math.round(a.avg_power), unit: a.max_power ? `W · máx ${Math.round(a.max_power)}` : "W" }]
      : []),
  ];

  /* séries do SML agrupadas em tabs (um gráfico grande de cada vez em vez de
     uma grelha de 6 — o modal deixava de caber num scroll) */
  const seriesPanels = [
    paceSeries.length > 1 && {
      key: "pace",
      title: "Ritmo no tempo",
      note: "minuto a minuto, a partir da distância",
      node: (
        <ResponsiveContainer width="100%" height={220}>
          <AreaChart data={paceSeries}>
            <AreaGradient id="gPace" color={C.orange} from={0.3} to={0} />
            <CartesianGrid stroke={C.gridLine} vertical={false} />
            <XAxis dataKey="min" unit="′" {...axisProps} interval={tickInterval(paceSeries.length)} />
            <YAxis
              {...axisProps}
              reversed
              domain={["dataMin - 15", "dataMax + 15"]}
              tickFormatter={(s) => fmtPace(1000 / s)}
            />
            <Tooltip
              contentStyle={tooltipStyle}
              formatter={(v) => [`${fmtPace(1000 / v)} /km`, "Ritmo"]}
              labelFormatter={(v) => `${v} min`}
            />
            <Area type="monotone" dataKey="pace" stroke={C.orange} strokeWidth={2} fill="url(#gPace)" dot={false} />
          </AreaChart>
        </ResponsiveContainer>
      ),
    },
    elevChart.length > 1 && {
      key: "elev",
      title: "Perfil de elevação",
      note: "altitude ao longo do treino",
      node: (
        <ResponsiveContainer width="100%" height={220}>
          <AreaChart data={elevChart}>
            <AreaGradient id="gElev" color={C.blue} from={0.3} to={0} />
            <CartesianGrid stroke={C.gridLine} vertical={false} />
            <XAxis dataKey="min" unit="′" {...axisProps} interval={tickInterval(elevChart.length)} />
            <YAxis {...axisProps} domain={["dataMin - 10", "dataMax + 10"]} tickFormatter={(v) => Math.round(v)} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${Math.round(v)} m`, "Altitude"]} labelFormatter={(v) => `${v} min`} />
            <Area type="monotone" dataKey="value" stroke={C.blue} strokeWidth={2} fill="url(#gElev)" dot={false} />
          </AreaChart>
        </ResponsiveContainer>
      ),
    },
    cadChart.length > 1 && {
      key: "cad",
      title: "Cadência",
      note: "passos por minuto",
      node: (
        <ResponsiveContainer width="100%" height={220}>
          <AreaChart data={cadChart}>
            <AreaGradient id="gCad" color={C.teal} from={0.3} to={0} />
            <CartesianGrid stroke={C.gridLine} vertical={false} />
            <XAxis dataKey="min" unit="′" {...axisProps} interval={tickInterval(cadChart.length)} />
            <YAxis {...axisProps} domain={["dataMin - 5", "dataMax + 5"]} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${Math.round(v)} spm`, "Cadência"]} labelFormatter={(v) => `${v} min`} />
            <Area type="monotone" dataKey="value" stroke={C.teal} strokeWidth={2} fill="url(#gCad)" dot={false} />
          </AreaChart>
        </ResponsiveContainer>
      ),
    },
    powerChart.length > 1 && {
      key: "pow",
      title: "Potência",
      note: a.avg_power ? `média ${Math.round(a.avg_power)} W` : "watts",
      node: (
        <ResponsiveContainer width="100%" height={220}>
          <AreaChart data={powerChart}>
            <AreaGradient id="gPow" color={C.orange} from={0.3} to={0} />
            <CartesianGrid stroke={C.gridLine} vertical={false} />
            <XAxis dataKey="min" unit="′" {...axisProps} interval={tickInterval(powerChart.length)} />
            <YAxis {...axisProps} domain={[0, "dataMax + 20"]} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${Math.round(v)} W`, "Potência"]} labelFormatter={(v) => `${v} min`} />
            <Area type="monotone" dataKey="value" stroke={C.orange} strokeWidth={2} fill="url(#gPow)" dot={false} />
          </AreaChart>
        </ResponsiveContainer>
      ),
    },
    spo2Chart.length > 1 && {
      key: "spo2",
      title: "SpO₂",
      note: "saturação de oxigénio (%)",
      node: (
        <ResponsiveContainer width="100%" height={220}>
          <AreaChart data={spo2Chart}>
            <AreaGradient id="gSpo2" color={C.green} from={0.3} to={0} />
            <XAxis dataKey="min" unit="′" {...axisProps} interval={tickInterval(spo2Chart.length)} />
            <YAxis {...axisProps} domain={[85, 100]} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${Math.round(v)} %`, "SpO₂"]} labelFormatter={(v) => `${v} min`} />
            <Area type="monotone" dataKey="value" stroke={C.green} strokeWidth={2} fill="url(#gSpo2)" dot={false} />
          </AreaChart>
        </ResponsiveContainer>
      ),
    },
    hrvChart.length > 1 && {
      key: "hrv",
      title: "HRV",
      note: "variabilidade da FC (ms)",
      node: (
        <ResponsiveContainer width="100%" height={220}>
          <AreaChart data={hrvChart}>
            <AreaGradient id="gHrv" color={C.purple} from={0.3} to={0} />
            <XAxis dataKey="min" unit="′" {...axisProps} interval={tickInterval(hrvChart.length)} />
            <YAxis {...axisProps} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${Math.round(v)} ms`, "HRV"]} labelFormatter={(v) => `${v} min`} />
            <Area type="monotone" dataKey="value" stroke={C.purple} strokeWidth={2} fill="url(#gHrv)" dot={false} />
          </AreaChart>
        </ResponsiveContainer>
      ),
    },
  ].filter(Boolean);
  const activePanel = seriesPanels[Math.min(seriesTab, seriesPanels.length - 1)];

  return (
    <Modal onClose={onClose} labelledBy="activity-title">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <h2 id="activity-title" className="text-lg font-semibold" style={{ color: C.text }}>
              {a.name || TYPE_LABEL[a.type] || "Atividade"}
            </h2>
            <div className="mt-1 flex items-center gap-2 text-xs" style={{ color: C.muted }}>
              <span
                className="rounded-md px-2 py-0.5 text-[11px] font-semibold"
                style={{ background: C.card2, color: TYPE_COLOR[a.type] || C.muted }}
              >
                {TYPE_LABEL[a.type] || a.type}
              </span>
              <span>{fmtDate(a.start)}</span>
              {a.source === "suunto" && (
                <span className="rounded-md px-1.5 py-0.5 text-[11px] font-semibold" style={{ background: C.card2, color: C.orange }}>
                  Suunto
                </span>
              )}
            </div>
            {gear.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {gear.map((g, i) => (
                  <span
                    key={i}
                    className="rounded-full px-2.5 py-1 text-[11px]"
                    style={{
                      background: C.greenSoft,
                      color: g.status === "active" ? C.green : C.muted,
                      border: `1px solid ${C.border}`,
                    }}
                  >
                    {g.type === "Shoes" ? "Ténis · " : ""}
                    {g.name}
                    {g.status === "active" ? " · ativo" : ""}
                  </span>
                ))}
              </div>
            )}
          </div>
          <button
            onClick={onClose}
            className="rounded-lg px-3 py-1.5 text-sm font-semibold"
            style={{ background: C.card2, border: `1px solid ${C.border}`, color: C.muted }}
          >
            Fechar
          </button>
        </div>

        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {metrics.map((m) => (
            <div key={m.label} className="rounded-xl p-3" style={{ background: C.glassStrong }}>
              <div className="text-[11px]" style={{ color: C.muted }}>
                {m.label}
              </div>
              <div className="mt-1 flex items-baseline gap-1">
                <span className="text-xl font-semibold" style={{ color: C.text }}>{m.value}</span>
                {m.unit && <span className="text-[11px]" style={{ color: C.muted }}>{m.unit}</span>}
              </div>
            </div>
          ))}
        </div>

        {isRun && shoes.length > 0 && (
          <div className="mb-5 flex items-center gap-2 text-sm">
            <span className="text-xs" style={{ color: C.muted }}>Ténis:</span>
            <select
              className="rounded-lg px-2 py-1 text-xs outline-none"
              value={shoe}
              onChange={(e) => changeShoe(e.target.value)}
              style={{ background: C.card2, border: `1px solid ${C.border}`, color: C.text }}
            >
              <option value="">— sem ténis —</option>
              {shoes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}{s.is_current ? " (em uso)" : ""}
                </option>
              ))}
            </select>
            <span className="text-[11px]" style={{ color: C.muted }}>
              conta para o desgaste do par
            </span>
          </div>
        )}

        {/* RPE / feeling pós-treino (à Suunto Feeling) */}
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl p-3" style={{ background: C.glassStrong }}>          <span className="text-xs font-semibold" style={{ color: C.text }}>
            Esforço (RPE 1-10):
          </span>
          <select
            className="rounded-lg px-2 py-1 text-xs outline-none"
            value={note.rpe ?? ""}
            onChange={(e) => saveNote({ rpe: e.target.value ? +e.target.value : null })}
            style={{ background: C.card, border: `1px solid ${C.border}`, color: C.text }}
          >
            <option value="">—</option>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
          <input
            className="min-w-40 flex-1 rounded-lg px-2 py-1 text-xs outline-none"
            placeholder="Como te sentiste no treino? (opcional)"
            value={note.feeling}
            onChange={(e) => setNote({ ...note, feeling: e.target.value })}
            onBlur={(e) => saveNote({ feeling: e.target.value })}
            style={{ background: C.card, border: `1px solid ${C.border}`, color: C.text }}
          />
        </div>

        <div className="mb-5 flex flex-wrap items-center gap-1.5">
          <span className="text-xs" style={{ color: C.muted }}>
            Etiquetas:
          </span>
          {myTags.map((t) => (
            <span
              key={t}
              className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px]"
              style={{ background: "color-mix(in srgb, var(--teal) 14%, transparent)", color: C.teal, border: `1px solid ${C.hair}` }}
            >
              {t}
              <button onClick={() => removeTag(t)} aria-label={`remover ${t}`} style={{ color: C.teal }}>
                ×
              </button>
            </span>
          ))}
          <input
            className="w-28 rounded-lg px-2 py-1 text-xs outline-none"
            placeholder="+ tag"
            list="activity-tags-list"
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addTag();
              }
            }}
            style={{ background: C.card, border: `1px solid ${C.border}`, color: C.text }}
          />
          <datalist id="activity-tags-list">
            {suggestions.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </div>

        {isStrength && (
          <div className="mb-5 rounded-xl p-4" style={{ background: C.glassStrong }}>
            <h3 className="mb-2 text-xs font-semibold" style={{ color: C.text }}>
              Rotina de força
            </h3>
            {lastStrength.length > 0 && strengthRows?.length === 0 && (
              <p className="mb-2 text-[11px]" style={{ color: C.muted }}>
                Última vez: {lastStrength.map((r) => `${r.exercise} ${r.sets}x${r.reps}${r.weight_kg ? ` @ ${r.weight_kg}kg` : ""}`).join(" · ")}
              </p>
            )}
            <div className="space-y-2">
              {(strengthRows || []).map((row, idx) => (
                <div key={row.id ?? `n${idx}`} className="flex flex-wrap items-center gap-2">
                  <input
                    className="min-w-32 flex-1 rounded-lg px-2 py-1 text-xs outline-none"
                    placeholder="Exercício"
                    value={row.exercise}
                    onChange={(e) =>
                      setStrengthRows((rows) => rows.map((r, i) => (i === idx ? { ...r, exercise: e.target.value } : r)))
                    }
                    style={{ background: C.card, border: `1px solid ${C.border}`, color: C.text }}
                  />
                  <input
                    type="number"
                    className="w-14 rounded-lg px-2 py-1 text-xs outline-none"
                    placeholder="séries"
                    value={row.sets}
                    onChange={(e) =>
                      setStrengthRows((rows) => rows.map((r, i) => (i === idx ? { ...r, sets: +e.target.value || 1 } : r)))
                    }
                    style={{ background: C.card, border: `1px solid ${C.border}`, color: C.text }}
                  />
                  <input
                    type="number"
                    className="w-14 rounded-lg px-2 py-1 text-xs outline-none"
                    placeholder="reps"
                    value={row.reps}
                    onChange={(e) =>
                      setStrengthRows((rows) => rows.map((r, i) => (i === idx ? { ...r, reps: +e.target.value || 10 } : r)))
                    }
                    style={{ background: C.card, border: `1px solid ${C.border}`, color: C.text }}
                  />
                  <input
                    type="number"
                    className="w-16 rounded-lg px-2 py-1 text-xs outline-none"
                    placeholder="kg"
                    value={row.weight_kg ?? ""}
                    onChange={(e) =>
                      setStrengthRows((rows) =>
                        rows.map((r, i) => (i === idx ? { ...r, weight_kg: e.target.value ? +e.target.value : null } : r)),
                      )
                    }
                    style={{ background: C.card, border: `1px solid ${C.border}`, color: C.text }}
                  />
                  <button
                    onClick={() => saveStrengthRow(row, idx)}
                    className="rounded-lg px-2 py-1 text-[11px] font-semibold"
                    style={{ background: C.teal, color: C.accentInk }}
                  >
                    guardar
                  </button>
                  <button
                    onClick={() => removeStrengthRow(row, idx)}
                    className="flex h-8 w-8 items-center justify-center rounded-md"
                    style={{ color: C.red }}
                    aria-label="Remover série"
                  >
                    <XIcon size={14} />
                  </button>
                </div>
              ))}
            </div>
            <button
              onClick={addStrengthRow}
              className="mt-2 rounded-lg px-3 py-1.5 text-xs font-semibold"
              style={{ background: C.card, border: `1px solid ${C.border}`, color: C.muted }}
            >
              + exercício
            </button>
          </div>
        )}

        {detail === null ? (
          <p className="py-8 text-center text-sm" style={{ color: C.muted }}>
            A carregar detalhes…
          </p>
        ) : detail === "none" ? (
          <p className="py-6 text-center text-xs" style={{ color: C.muted }}>
            Sem detalhes guardados para esta atividade.
          </p>
        ) : (
          <div className="space-y-5">
            {polyline.length > 1 && <MapCard polyline={polyline} />}

            {splits.length > 0 && (
              <div className="overflow-x-auto rounded-xl" style={{ border: `1px solid ${C.border}` }}>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs" style={{ color: C.muted, background: C.card2 }}>
                      <th className="px-3 py-2">Split</th>
                      <th className="px-3 py-2">Ritmo</th>
                      <th className="px-3 py-2">Desvio</th>
                      <th className="px-3 py-2">FC méd</th>
                      <th className="px-3 py-2">FC máx</th>
                      <th className="px-3 py-2">Elev +</th>
                    </tr>
                  </thead>
                  <tbody>
                    {splits.map((l, i) => {
                      const km = (l.distance || 0) / 1000;
                      const paceKm = l.duration && km ? l.duration / km : null;
                      const dev = pace && paceKm ? paceKm - pace : null;
                      return (
                        <tr key={i} style={{ borderTop: `1px solid ${C.border}` }}>
                          <td className="px-3 py-2 font-medium" style={{ color: C.text }}>
                            Km {i + 1}
                          </td>
                          <td className="px-3 py-2" style={{ color: C.text }}>
                            {paceKm ? fmtPace(1000 / paceKm) : "—"} /km
                          </td>
                          <td className="px-3 py-2" style={{ color: dev === null ? C.muted : dev > 0 ? C.red : C.green }}>
                            {dev === null ? "—" : `${dev > 0 ? "+" : ""}${Math.round(dev)}s`}
                          </td>
                          <td className="px-3 py-2" style={{ color: C.text }}>{l.avg_hr ?? "—"}</td>
                          <td className="px-3 py-2" style={{ color: C.muted }}>{l.max_hr ?? "—"}</td>
                          <td className="px-3 py-2" style={{ color: C.muted }}>
                            {l.elev_gain ? `${Math.round(l.elev_gain)} m` : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* séries do SML em tabs: um gráfico grande de cada vez */}
            {hasExtraSeries && activePanel && (
              <div>
                <div className="mb-2 flex flex-wrap gap-1.5" role="tablist" aria-label="Séries do treino">
                  {seriesPanels.map((p, i) => {
                    const on = i === Math.min(seriesTab, seriesPanels.length - 1);
                    return (
                      <button
                        key={p.key}
                        role="tab"
                        aria-selected={on}
                        onClick={() => setSeriesTab(i)}
                        className="rounded-full px-3 py-1.5 text-[12px] font-medium transition-colors"
                        style={{
                          background: on ? C.teal : C.glassStrong,
                          color: on ? C.accentInk : C.muted,
                          border: `1px solid ${on ? C.teal : C.hair}`,
                        }}
                      >
                        {p.title}
                      </button>
                    );
                  })}
                </div>
                <SeriesPanel title={activePanel.title} note={activePanel.note}>
                  {activePanel.node}
                </SeriesPanel>
              </div>
            )}

            <div className="grid gap-5 lg:grid-cols-2">
              {hrChart.length > 1 && (
                <div className="rounded-xl p-3" style={{ background: C.glassStrong }}>
                  <h3 className="mb-2 px-1 text-xs font-semibold" style={{ color: C.text }}>
                    FC no tempo {hrAvg && `(média ${hrAvg} bpm)`}
                  </h3>
                  <ResponsiveContainer width="100%" height={200}>
                    <AreaChart data={hrChart}>
                      <AreaGradient id="gHR" color={C.red} from={0.45} to={0.02} />
                      <CartesianGrid stroke={C.gridLine} vertical={false} />
                      <XAxis dataKey="min" unit="min" stroke={C.muted} fontSize={11} />
                      <YAxis domain={["dataMin - 10", "dataMax + 5"]} stroke={C.muted} fontSize={11} />
                      <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${v} bpm`, "FC"]} />
                      {hrAvg && <ReferenceLine y={hrAvg} stroke={C.muted} strokeDasharray="4 4" />}
                      <Area type="monotone" dataKey="bpm" stroke={C.red} strokeWidth={2} fill="url(#gHR)" dot={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}

              {structure && (
                <div className="rounded-xl p-4" style={{ background: C.glassStrong }}>
                  <h3 className="mb-3 px-1 text-xs font-semibold" style={{ color: C.text }}>
                    Estrutura do treino
                  </h3>
                  <div className="space-y-2.5">
                    {structure.rows.map((r) => (
                      <div key={r.label} className="flex items-center gap-3">
                        <span className="w-32 shrink-0 text-xs" style={{ color: C.muted }}>
                          {r.label}
                        </span>
                        <div className="h-2.5 flex-1 overflow-hidden rounded-full" style={{ background: C.track }}>
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${r.pct}%`, background: r.color }}
                          />
                        </div>
                        <span className="w-28 text-right text-xs font-medium" style={{ color: C.text }}>
                          {r.value}
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="mt-2 px-1 text-[11px]" style={{ color: C.muted }}>
                    heurística sobre o ritmo (bins de 10s) — valores aproximados
                  </p>
                </div>
              )}

              {zones.length > 0 && (
                <div className="rounded-xl p-4" style={{ background: C.glassStrong }}>
                  <h3 className="mb-3 px-1 text-xs font-semibold" style={{ color: C.text }}>
                    Tempo por zona de FC
                  </h3>
                  <div className="space-y-2.5">
                    {zones.map((z) => (
                      <div key={z.label} className="flex items-center gap-3">
                        <span className="w-32 shrink-0 text-xs" style={{ color: C.muted }}>
                          {z.label}
                        </span>
                        <div className="h-2.5 flex-1 overflow-hidden rounded-full" style={{ background: C.track }}>
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${z.pct}%`, background: z.color }}
                          />
                        </div>
                        <span className="w-12 text-right text-xs font-medium" style={{ color: C.text }}>
                          {z.pct}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
    </Modal>
  );
}
