"""Detalhes por-atividade Suunto -> public.activity_details (jsonb).

Baixa o SML de cada treino suunto sem detalhes e grava no mesmo formato
que o garmin_details.py produzia (polyline/hr/splits/gear), para o
ActivityDetail.jsx funcionar sem alterações:

  polyline: [[lat, lon], ...]  (graus decimais, <=400 pts)
  hr:       [[t_s, bpm], ...]   (t relativo ao início; SML vem em Hz)
  splits:   per-km laps (distance m, duration s, avg/max_hr, elev_gain, cadence spm)
  gear:     [] (Suunto não exporta equipamento por treino)

Amostras SML (Data.Samples):
  HR em Hz (x60 -> bpm); Latitude/Longitude em RADIANOS (x180/pi);
  Cadence em Hz (x120 -> spm; x60 em bicicleta); Distance em metros;
  Altitude em metros; Speed em m/s; Power em W.

Séries extra (além de polyline/hr/splits/dist_series), ~1 ponto a cada 2 s:
  speed, power, cadence, elevation, hrv, spo2 — só quando o relógio/sensor
  as grava (treino indoor não tem GPS nem potência). Nomes de atributo
  confirmados contra o SML real (workouts sml <key>); a leitura é tolerante
  a variantes (SpO2/SPO2/BloodOxygen) porque o SML não é documentado.

Uso:
  .venv/bin/python scripts/suunto_details.py [--dry-run] [--key <workoutKey>]
"""
from __future__ import annotations

import argparse
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import psycopg
from dotenv import load_dotenv

load_dotenv()

DB_URL = os.getenv("SUPABASE_DB_URL", "")
SUUNTOOL_BIN = shutil.which("suuntool") or "/opt/homebrew/bin/suuntool"

# atributos de amostra -> séries no jsonb do detalhe (nomes já normalizados
# para minúsculas; candidatos em ordem de preferência)
SERIES_ATTRS: dict[str, tuple[str, ...]] = {
    "speed": ("speed",),
    "power": ("power",),
    "cadence": ("cadence",),
    "elevation": ("altitude",),
    "hrv": ("hrv",),
    "spo2": ("spo2", "bloodoxygen", "oxygensaturation"),
}
SERIES_STEP_S = 2          # resolução das séries (igual ao dist_series)


def _t(iso: str) -> float:
    """ISO8601 -> epoch s."""
    return datetime.fromisoformat(iso).timestamp()


def fetch_sml(key: str) -> dict:
    """Baixa o SML de um workout para ficheiro temporário e faz parse."""
    with tempfile.NamedTemporaryFile(suffix=".sml.json", delete=False) as f:
        tmp = f.name
    try:
        subprocess.run(
            [SUUNTOOL_BIN, "workouts", "sml", key, "-o", tmp],
            capture_output=True, text=True, timeout=180, check=True,
        )
        return json.loads(Path(tmp).read_text())
    finally:
        os.unlink(tmp)


def _attrs(sample: dict) -> dict:
    """Atributos numéricos da amostra com chaves em minúsculas."""
    a = (sample.get("Attributes") or {}).get("suunto/sml", {}).get("Sample") or {}
    return {str(k).lower(): v for k, v in a.items() if isinstance(v, (int, float))}


def parse_sml(doc: dict, activity_type: str | None = None) -> dict:
    samples = doc.get("Data", {}).get("Samples") or []
    t0 = None
    hr: list[list[int]] = []          # [t_s, bpm]
    poly: list[list[float]] = []      # [lat, lon] graus
    dist: list[tuple[float, float, float, float]] = []  # (t, m, alt_m, cad_hz)
    series: dict[str, list] = {k: [] for k in SERIES_ATTRS}
    last_emit: dict[str, float] = {}
    # cadência: Hz -> spm (2 passos por ciclo em corrida; 1 em bicicleta)
    cad_factor = 60 if (activity_type or "").endswith("cycling") else 120

    for s in samples:
        iso = s.get("TimeISO8601")
        if not iso:
            continue
        t = _t(iso)
        if t0 is None:
            t0 = t
        rel = t - t0
        a = _attrs(s)
        if a.get("hr"):
            hr.append([round(rel), round(a["hr"] * 60)])
        lat, lon = a.get("latitude"), a.get("longitude")
        if lat is not None and lon is not None:
            poly.append([round(math.degrees(lat), 5), round(math.degrees(lon), 5)])
        if a.get("distance") is not None:
            dist.append((rel, a["distance"], a.get("altitude") or 0.0, a.get("cadence")))

        for key, names in SERIES_ATTRS.items():
            v = next((a[n] for n in names if a.get(n) is not None), None)
            if v is None:
                continue
            if key == "cadence":
                v = v * cad_factor if v < 5 else v
            elif key == "spo2" and v <= 1.5:  # algumas fontes dão fração 0..1
                v = v * 100
            if last_emit.get(key) is None or rel - last_emit[key] >= SERIES_STEP_S:
                series[key].append([round(rel, 1), round(v, 2)])
                last_emit[key] = rel

    # polyline <=400 pts
    if len(poly) > 400:
        step = math.ceil(len(poly) / 400)
        poly = poly[::step]

    # série distância/tempo (~1 ponto a cada 2 s) — permite calcular
    # intervalos por TEMPO ou por DISTÂNCIA (coach + site)
    dist_series: list[list[float]] = []
    last_t = None
    for t, d, _alt, _cad in dist:
        if last_t is None or t - last_t >= 2:
            dist_series.append([round(t, 1), round(d, 1)])
            last_t = t

    # splits por km a partir da série de distância
    splits = []
    if len(dist) > 2:
        total_m = dist[-1][1]
        lap_start_t, lap_start_d = 0.0, 0.0
        prev_alt = dist[0][2]
        lap_alt_gain = 0.0
        lap_cad: list[float] = []
        km = 1
        for t, d, alt, cad in dist[1:]:
            da = alt - prev_alt
            if da > 0:
                lap_alt_gain += da
            prev_alt = alt
            if cad:
                lap_cad.append(cad)
            boundary = km * 1000
            if d >= boundary:
                frac = (boundary - lap_start_d) / max(d - lap_start_d, 1e-6)
                t_cross = lap_start_t + frac * (t - lap_start_t)
                splits.append(_lap(1000, hr, lap_start_t, t_cross, lap_alt_gain, lap_cad, cad_factor))
                lap_start_t, lap_start_d = t_cross, boundary
                lap_alt_gain = 0.0
                lap_cad = []
                km += 1
        if lap_start_d < total_m:  # último km parcial
            partial = round(total_m - lap_start_d)
            splits.append(_lap(partial, hr, lap_start_t, dist[-1][0], lap_alt_gain, lap_cad, cad_factor))

    out = {
        "polyline": poly,
        "hr": hr,
        "splits": splits,
        "gear": [],
        "dist_series": dist_series,
    }
    # só séries com amostras: treino indoor não tem GPS/potência e o frontend
    # mostra o gráfico apenas quando a chave existe
    out.update({k: v for k, v in series.items() if v})
    return out


def sml_hr_range(doc: dict) -> tuple[int | None, int | None]:
    """FC mín/máx do treino a partir do Summary do SML (HR em Hz).

    A lista de treinos só traz a FC máxima (workoutMaxHR); a mínima não vem
    em lado nenhum, e é aqui que a conseguimos. Idempotente: só preenche
    NULLs em activities (nunca toca em linhas garmin).
    """
    mins: list[int] = []
    maxs: list[int] = []
    for s in (doc.get("Summary") or {}).get("Samples") or []:
        windows = (s.get("Attributes") or {}).get("suunto/sml", {}).get("Windows") or []
        for w in windows:
            for hr in w.get("HR") or []:
                for raw, acc in ((hr.get("Min"), mins), (hr.get("Max"), maxs)):
                    if raw:
                        acc.append(round(raw * 60) if raw < 5 else round(raw))
    return (min(mins) if mins else None, max(maxs) if maxs else None)


def _lap(lap_m: int, hr, t0, t1, alt_gain, cad_hz, cad_factor: int = 120):
    window = [bpm for t, bpm in hr if t0 <= t <= t1]
    return {
        "distance": lap_m,
        "duration": round(t1 - t0, 1),
        "avg_hr": round(sum(window) / len(window)) if window else None,
        "max_hr": max(window) if window else None,
        "elev_gain": round(alt_gain) if alt_gain else None,
        # mesma conversão da série: Hz -> spm só quando o valor é Hz
        "cadence": (round(cad * cad_factor) if cad < 5 else round(cad)) if (cad := (
            sum(cad_hz) / len(cad_hz) if cad_hz else None
        )) else None,
    }


def missing_keys(conn) -> list[tuple[str, str]]:
    """(source_key, type) dos treinos suunto sem detalhe."""
    with conn.cursor() as cur:
        cur.execute(
            """
            select a.source_key, a.type
            from public.activities a
            left join public.activity_details d
              on d.source = a.source and d.source_key = a.source_key
            where a.source = 'suunto' and d.source_key is null
            order by a.start
            """
        )
        return cur.fetchall()


def sync_details(conn, keys: list[str], dry_run: bool = False) -> int:
    types: dict[str, str] = {}
    if keys:
        with conn.cursor() as cur:
            cur.execute(
                "select source_key, type from public.activities "
                "where source = 'suunto' and source_key = any(%s)",
                (list(keys),),
            )
            types = dict(cur.fetchall())
    done = 0
    for key in keys:
        try:
            doc = fetch_sml(key)
            data = parse_sml(doc, types.get(key))
            total = sum(s["duration"] for s in data["splits"])
            extra = [k for k in ("speed", "power", "cadence", "elevation", "hrv", "spo2") if k in data]
            print(f"  {key}: {len(data['polyline'])} pts GPS, "
                  f"{len(data['hr'])} HR, {len(data['splits'])} laps"
                  + (f" ({total:.0f}s)" if total else "")
                  + (f", séries: {', '.join(extra)}" if extra else ""))
            if not dry_run:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        insert into public.activity_details (source, source_key, data)
                        values ('suunto', %s, %s::jsonb)
                        on conflict (source, source_key) do update set data = excluded.data
                        """,
                        (key, json.dumps(data)),
                    )
                    # FC mín/máx do treino: a lista de treinos não traz a
                    # mínima — vem do Summary do SML; só preenche NULLs
                    hr_min, hr_max = sml_hr_range(doc)
                    if hr_min or hr_max:
                        cur.execute(
                            """
                            update public.activities
                            set min_hr = coalesce(min_hr, %s),
                                max_hr = coalesce(max_hr, %s)
                            where source = 'suunto' and source_key = %s
                            """,
                            (hr_min, hr_max, key),
                        )
                conn.commit()
            done += 1
        except Exception as ex:
            # sem rollback a transação fica abortada e TODAS as chaves
            # seguintes falham com InFailedSqlTransaction
            try:
                conn.rollback()
            except Exception:
                pass
            print(f"  ERRO {key}: {str(ex)[:120]}")
    return done


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--key", default=None, help="forçar um workoutKey específico")
    ap.add_argument("--refresh", action="store_true",
                    help="reprocessar TODOS os treinos suunto (upsert)")
    args = ap.parse_args()

    if not DB_URL:
        print("ERRO: SUPABASE_DB_URL em falta no .env")
        sys.exit(1)

    with psycopg.connect(DB_URL) as conn:
        if args.key:
            keys = [args.key]
        elif args.refresh:
            with conn.cursor() as cur:
                cur.execute(
                    "select source_key from public.activities "
                    "where source = 'suunto' order by start"
                )
                keys = [r[0] for r in cur.fetchall()]
        else:
            keys = [k for k, _ in missing_keys(conn)]
        print(f"detalhes a processar: {len(keys)}")
        n = sync_details(conn, keys, dry_run=args.dry_run)
        print(f"detalhes ok: {n}")


if __name__ == "__main__":
    sys.exit(main())
