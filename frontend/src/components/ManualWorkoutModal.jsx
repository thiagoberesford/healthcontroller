import React, { useState } from "react";
import { Modal, Micro } from "./ui.jsx";
import { C } from "../theme.js";
import { api } from "../lib/api.js";
import { TYPE_LABEL } from "../lib/garmin.js";
import ExerciseLibrary from "./ExerciseLibrary.jsx";

const TYPES = [
  "running",
  "trail_running",
  "treadmill_running",
  "cycling",
  "indoor_cycling",
  "swimming",
  "lap_swimming",
  "walking",
  "strength_training",
  "other",
];

const inputCls =
  "w-full rounded-lg px-3 py-2 text-sm outline-none";
const inputStyle = { background: C.glassStrong, border: `1px solid ${C.hair}`, color: C.text };

/* Registo manual de um treino, a partir do dia clicado no calendário. */
export default function ManualWorkoutModal({ date, onClose, onSaved }) {
  const [f, setF] = useState({
    date: date || "",
    time: "",
    type: "running",
    name: "",
    durationMin: "",
    distanceKm: "",
    kcal: "",
    avgHr: "",
    notes: "",
  });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [libOpen, setLibOpen] = useState(false);

  const set = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.value }));

  const save = async () => {
    if (!f.date) {
      setMsg("escolhe a data");
      return;
    }
    setBusy(true);
    const row = await api.addManualActivity({
      date: f.date,
      time: f.time || undefined,
      type: f.type,
      name: f.name || TYPE_LABEL[f.type] || "Treino",
      durationMin: f.durationMin,
      distanceKm: f.distanceKm,
      kcal: f.kcal,
      avgHr: f.avgHr,
      notes: f.notes,
    });
    setBusy(false);
    if (row) {
      onSaved?.(row);
    } else {
      setMsg("falhou a guardar");
    }
  };

  return (
    <>
      <Modal onClose={onClose} labelledBy="manual-title">
        <div className="max-h-[75vh] overflow-y-auto">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h3 id="manual-title" className="text-base font-semibold" style={{ color: C.text }}>
              Adicionar treino manual
            </h3>
            <button onClick={onClose} className="text-lg leading-none" style={{ color: C.muted }} aria-label="Fechar">×</button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="text-[11px]" style={{ color: C.muted }}>
              Data
              <input type="date" value={f.date} onChange={set("date")} className={inputCls} style={inputStyle} />
            </label>
            <label className="text-[11px]" style={{ color: C.muted }}>
              Hora
              <input type="time" value={f.time} onChange={set("time")} className={inputCls} style={inputStyle} />
            </label>
            <label className="col-span-2 text-[11px]" style={{ color: C.muted }}>
              Tipo
              <select value={f.type} onChange={set("type")} className={inputCls} style={inputStyle}>
                {TYPES.map((t) => (
                  <option key={t} value={t} style={{ color: "var(--text)" }}>
                    {TYPE_LABEL[t] || t}
                  </option>
                ))}
              </select>
            </label>
            <label className="col-span-2 text-[11px]" style={{ color: C.muted }}>
              Nome
              <input
                value={f.name}
                onChange={set("name")}
                placeholder={TYPE_LABEL[f.type] || "Treino"}
                className={inputCls}
                style={inputStyle}
              />
            </label>
            <label className="text-[11px]" style={{ color: C.muted }}>
              Duração (min)
              <input type="number" min="0" value={f.durationMin} onChange={set("durationMin")} className={inputCls} style={inputStyle} />
            </label>
            <label className="text-[11px]" style={{ color: C.muted }}>
              Distância (km)
              <input type="number" min="0" step="0.1" value={f.distanceKm} onChange={set("distanceKm")} className={inputCls} style={inputStyle} />
            </label>
            <label className="text-[11px]" style={{ color: C.muted }}>
              Kcal
              <input type="number" min="0" value={f.kcal} onChange={set("kcal")} className={inputCls} style={inputStyle} />
            </label>
            <label className="text-[11px]" style={{ color: C.muted }}>
              FC média (bpm)
              <input type="number" min="0" value={f.avgHr} onChange={set("avgHr")} className={inputCls} style={inputStyle} />
            </label>
            <label className="col-span-2 text-[11px]" style={{ color: C.muted }}>
              Notas
              <input value={f.notes} onChange={set("notes")} placeholder="opcional" className={inputCls} style={inputStyle} />
            </label>
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            <button
              onClick={() => setLibOpen(true)}
              className="rounded-lg px-2.5 py-1.5 text-[11px] font-semibold"
              style={{ background: C.glassStrong, color: C.text, border: `1px solid ${C.hair}` }}
            >
              biblioteca de exercícios
            </button>
            <div className="flex items-center gap-2">
              {msg && <Micro>{msg}</Micro>}
              <button
                onClick={save}
                disabled={busy}
                className="rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50"
                style={{ background: C.orange, color: C.accentInk }}
              >
                {busy ? "a guardar…" : "Guardar treino"}
              </button>
            </div>
          </div>
        </div>
      </Modal>
      {libOpen && <ExerciseLibrary onClose={() => setLibOpen(false)} />}
    </>
  );
}
