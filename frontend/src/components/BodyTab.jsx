import React, { useEffect, useRef, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AreaGradient, Card, StatCard } from "./ui.jsx";
import { XIcon } from "./icons.jsx";
import { C, axisProps, tooltipStyle } from "../theme.js";
import { api } from "../lib/api.js";
import { dayMonth } from "../lib/garmin.js";

const HEIGHT_M = 1.78;

/* redimensiona a foto para máx. 1280px (JPEG 85%) antes do upload */
const resizeImage = (file) =>
  new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const max = 1280;
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(
        (b) => resolve(b ? new File([b], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file),
        "image/jpeg",
        0.85,
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });

function ProgressPhotosCard({ refreshKey }) {
  const [photos, setPhotos] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);

  const load = () => {
    api.listProgressPhotos().then(setPhotos);
  };
  useEffect(load, [refreshKey]);

  const onPick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setMsg("a enviar…");
    const small = await resizeImage(file);
    const r = await api.uploadProgressPhoto(small);
    setBusy(false);
    setMsg(r ? "foto guardada" : "falhou o upload");
    if (r) load();
    setTimeout(() => setMsg(null), 2600);
  };

  const del = async (p) => {
    const ok = await api.deleteProgressPhoto(p.path);
    if (ok) setPhotos((ps) => (ps || []).filter((x) => x.path !== p.path));
  };

  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between gap-2 px-2">
        <h3 className="text-sm font-semibold" style={{ color: C.text }}>
          Fotos de progresso {photos ? `(${photos.length})` : ""}
        </h3>
        <div className="flex items-center gap-2">
          {msg && <span className="text-[11px]" style={{ color: C.muted }}>{msg}</span>}
          <button
            onClick={() => inputRef.current?.click()}
            disabled={busy}
            className="rounded-md px-2.5 py-1 text-[11px] font-semibold disabled:opacity-50"
            style={{ background: C.glassStrong, color: C.text, border: `1px solid ${C.hair}` }}
          >
            {busy ? "a enviar…" : "+ adicionar foto"}
          </button>
          <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={onPick} />
        </div>
      </div>
      {photos === null ? (
        <p className="px-2 text-xs" style={{ color: C.muted }}>A carregar…</p>
      ) : photos.length === 0 ? (
        <p className="px-2 text-xs" style={{ color: C.muted }}>
          Sem fotos ainda — adiciona a primeira (frente/costas/perfil) para acompanhar a evolução visual.
        </p>
      ) : (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {photos.map((p) => (
            <div key={p.path} className="group relative overflow-hidden rounded-lg" style={{ border: `1px solid ${C.hair}`, background: C.glassStrong }}>
              <a href={p.url} target="_blank" rel="noreferrer">
                <img src={p.url} alt={p.created_at || "foto de progresso"} loading="lazy" className="aspect-[3/4] w-full object-cover" />
              </a>
              <p className="px-1.5 py-1 text-[11px]" style={{ color: C.muted }}>
                {p.created_at ? dayMonth(String(p.created_at).slice(0, 10)) : ""}
              </p>
              <button
                onClick={() => del(p)}
                title="Apagar foto"
                aria-label="Apagar foto"
                className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-md opacity-0 transition-opacity group-hover:opacity-100"
                style={{ background: C.glassStrong, color: C.red, border: `1px solid ${C.hair}` }}
              >
                <XIcon size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

export default function BodyTab({ onSaved, refreshKey }) {
  const [weight, setWeight] = useState("");
  const [muscle, setMuscle] = useState("");
  const [fat, setFat] = useState("");
  const [data, setData] = useState(null);

  const load = () => {
    api.listBody().then((rows) =>
      setData(
        rows.map((b) => ({
          label: dayMonth(b.date),
          date: b.date,
          weight: b.weight,
          muscle: b.muscle,
          fat: b.body_fat,
          water: b.water,
          visceral: b.visceral_fat,
          bmi: b.weight ? +(b.weight / (HEIGHT_M * HEIGHT_M)).toFixed(1) : null,
          source: b.source,
        })),
      ),
    );
  };

  useEffect(load, [refreshKey]);

  const [formMsg, setFormMsg] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    const w = parseFloat(weight.replace(",", "."));
    if (!w || Number.isNaN(w)) {
      setFormMsg("Peso inválido — ex.: 97,5");
      return;
    }
    setFormMsg(null);
    await api.addBody({
      weight_kg: w,
      muscle_kg: muscle ? parseFloat(muscle.replace(",", ".")) : null,
      fat_pct: fat ? parseFloat(fat.replace(",", ".")) : null,
      source: "manual",
    });
    setWeight("");
    setMuscle("");
    setFat("");
    load();
    if (onSaved) onSaved();
  };

  const inputStyle = { background: C.card2, border: `1px solid ${C.border}`, color: C.text };

  const latest = data && data.length ? data[data.length - 1] : null;
  const first = data && data.length ? data[0] : null;

  return (
    <div className="space-y-6">
      {data === null ? (
        <Card className="p-8 text-center text-sm" style={{ color: C.muted }}>
          A carregar medidas…
        </Card>
      ) : !latest ? (
        <Card className="p-8 text-center text-sm" style={{ color: C.muted }}>
          Sem medidas — adiciona a primeira pesagem abaixo.
        </Card>
      ) : (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard
            label="Peso atual"
            value={latest.weight ?? "—"}
            unit="kg"
            delta={`${(latest.weight - first.weight).toFixed(1)} kg`}
            deltaLabel="desde a primeira"
            color={C.teal}
          />
          <StatCard label="Massa muscular" value={latest.muscle ?? "—"} unit="kg" color={C.orange} />
          <StatCard label="Gordura" value={latest.fat ?? "—"} unit="%" color={C.red} />
          <StatCard label="IMC" value={latest.bmi ?? "—"} unit="" color={C.blue} />
        </div>
      )}

      <Card className="p-4">
        <h3 className="mb-3 text-sm font-semibold" style={{ color: C.text }}>
          Registrar medida (balança Mi Scale / manual)
        </h3>
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-4">
          <input className="rounded-lg px-3 py-2 text-sm outline-none" style={inputStyle} placeholder="Peso (kg)" value={weight} onChange={(e) => setWeight(e.target.value)} />
          <input className="rounded-lg px-3 py-2 text-sm outline-none" style={inputStyle} placeholder="Músculo (kg) — opc." value={muscle} onChange={(e) => setMuscle(e.target.value)} />
          <input className="rounded-lg px-3 py-2 text-sm outline-none" style={inputStyle} placeholder="Gordura (%) — opc." value={fat} onChange={(e) => setFat(e.target.value)} />
          <button type="submit" className="rounded-lg px-3 py-2 text-sm font-semibold" style={{ background: C.teal, color: C.accentInk }}>
            Adicionar
          </button>
        </form>
        {formMsg && <p className="mt-2 text-xs" style={{ color: C.red }}>{formMsg}</p>}
      </Card>

      <ProgressPhotosCard refreshKey={refreshKey} />

      {data && data.length > 1 && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="p-4">
            <h3 className="mb-3 px-2 text-sm font-semibold" style={{ color: C.text }}>
              Peso {latest?.muscle ? "× Massa muscular" : "(últimas medidas)"}
            </h3>
            <ResponsiveContainer width="100%" height={240}>
              <ComposedChart data={data}>
                <AreaGradient id="gW" color={C.teal} from={0.4} to={0.03} />
                <CartesianGrid stroke={C.gridLine} vertical={false} />
                <XAxis dataKey="label" {...axisProps} />
                <YAxis yAxisId="l" {...axisProps} domain={["auto", "auto"]} />
                {latest?.muscle && (
                  <YAxis yAxisId="r" orientation="right" {...axisProps} domain={["auto", "auto"]} />
                )}
                <Tooltip contentStyle={tooltipStyle} />
                <Area yAxisId="l" type="monotone" dataKey="weight" stroke={C.teal} fill="url(#gW)" strokeWidth={2} dot={false} name="Peso (kg)" />
                {latest?.muscle && (
                  <Line yAxisId="r" type="monotone" dataKey="muscle" stroke={C.orange} strokeWidth={2} dot={false} name="Músculo (kg)" />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </Card>

          {latest?.fat && (
            <Card className="p-4">
              <h3 className="mb-3 px-2 text-sm font-semibold" style={{ color: C.text }}>
                % Gordura {latest?.water ? "× % Água" : ""}
              </h3>
              <ResponsiveContainer width="100%" height={240}>
                <AreaChart data={data}>
                  <AreaGradient id="gFat" color={C.red} from={0.28} to={0} />
                  <AreaGradient id="gWater" color={C.blue} from={0.2} to={0} />
                  <XAxis dataKey="label" {...axisProps} />
                  <YAxis {...axisProps} domain={["auto", "auto"]} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Area type="monotone" dataKey="fat" stroke={C.red} fill="url(#gFat)" strokeWidth={2} dot={false} name="Gordura (%)" />
                  {latest?.water && (
                    <Area type="monotone" dataKey="water" stroke={C.blue} fill="url(#gWater)" strokeWidth={2} dot={false} name="Água (%)" />
                  )}
                </AreaChart>
              </ResponsiveContainer>
            </Card>
          )}
        </div>
      )}

      {data && data.length > 0 && (
        <Card className="p-4">
          <h3 className="mb-3 px-2 text-sm font-semibold" style={{ color: C.text }}>
            Medidas ({data.length})
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left" style={{ color: C.muted }}>
                  <th className="px-3 py-2">Data</th>
                  <th className="px-3 py-2">Peso</th>
                  <th className="px-3 py-2">Músculo</th>
                  <th className="px-3 py-2">Gordura</th>
                  <th className="px-3 py-2">IMC</th>
                  <th className="px-3 py-2">Fonte</th>
                </tr>
              </thead>
              <tbody>
                {[...data].reverse().map((b) => (
                  <tr key={b.date} style={{ borderTop: `1px solid ${C.border}` }}>
                    <td className="px-3 py-2" style={{ color: C.muted }}>{b.label}</td>
                    <td className="px-3 py-2" style={{ color: C.text }}>{b.weight ?? "—"} kg</td>
                    <td className="px-3 py-2" style={{ color: C.orange }}>{b.muscle ?? "—"}</td>
                    <td className="px-3 py-2" style={{ color: C.red }}>{b.fat ?? "—"}{b.fat ? "%" : ""}</td>
                    <td className="px-3 py-2" style={{ color: C.text }}>{b.bmi ?? "—"}</td>
                    <td className="px-3 py-2 text-xs" style={{ color: C.muted }}>{b.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
