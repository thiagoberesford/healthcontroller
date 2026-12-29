"""Análise por atividade -> public.activity_analysis + best_efforts.

Calcula, para cada atividade com séries (Suunto SML e arquivo Garmin têm
hr/speed/elevation/dist_series em activity_details.data):
  zonas FC      — tempo por zona usando a FC MÁX DO UTILIZADOR (TRAINING_HR_MAX,
                  defeito 184), não a da sessão; persistido em data.zones
  best efforts  — melhor distância em 30s..2h a partir de dist_series; grava na
                  tabela best_efforts só quando bate o recorde (running max)
  GAP           — pace ajustado à inclinação (heurística 3.3%/100m de rampa),
                  persistido em data.gap
  HR drift      — FC média no último quarto menos no primeiro quarto,
                  persistido em data.hr_drift_bpm

Uso: .venv/bin/python scripts/analysis_sync.py [--max N]   (defeito: tudo)
"""
from __future__ import annotations

import argparse
import os
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import psycopg
from dotenv import load_dotenv

load_dotenv()

DB_URL = os.getenv("SUPABASE_DB_URL", "")
HR_MAX = float(os.getenv("TRAINING_HR_MAX", "184"))

ZONES = [("Z1", 0.0, 0.6), ("Z2", 0.6, 0.7), ("Z3", 0.7, 0.8),
         ("Z4", 0.8, 0.9), ("Z5", 0.9, 1.01)]
EFFORT_DURATIONS = [30, 60, 120, 300, 600, 1200, 1800, 3600, 7200]
GAP_K = 0.033  # fator heurístico de ajuste à rampa (%)


def _stride(series, cap=2000):
    """Amostra a série para no máximo 'cap' pontos (preserva o 1.º e o último)."""
    if not series or len(series) <= cap:
        return series
    step = (len(series) - 1) / (cap - 1)
    return [series[round(i * step)] for i in range(cap)]


def zones_from_hr(hr_series):
    """hr_series: [[t_s, bpm], …] -> [{label, seconds}] com FC máx do utilizador."""
    hr_series = _stride(hr_series)
    if not hr_series or len(hr_series) < 2:
        return None
    times = {z[0]: 0.0 for z in ZONES}
    prev = hr_series[0][0]
    for t, bpm in hr_series[1:]:
        dt = t - prev
        prev = t
        if not bpm or dt <= 0 or dt > 600:
            continue
        r = bpm / HR_MAX
        for label, lo, hi in ZONES:
            if lo <= r < hi:
                times[label] += dt
                break
    if not any(times.values()):
        return None
    return [{"label": k, "seconds": round(v)} for k, v, *_ in
            [(z[0], times[z[0]]) for z in ZONES]]


def best_efforts_from_dist(dist_series):
    """dist_series: [[t_s, dist_m, alt, cad], …] -> {seconds: dist_m}."""
    dist_series = _stride(dist_series, 1200)
    if not dist_series or len(dist_series) < 2:
        return {}
    base = dist_series[0][0]
    ts = [p[0] - base for p in dist_series]  # t relativo (garmin usa epoch absoluto)
    ds = [p[1] for p in dist_series]
    t_max = ts[-1]
    out = {}
    for dur in EFFORT_DURATIONS:
        if t_max < dur:
            continue
        # interpola a distância no instante exato 'dur' (só segmentos válidos)
        best = None
        for i in range(1, len(ts)):
            if ts[i] >= dur:
                t0, t1 = ts[i - 1], ts[i]
                d0, d1 = ds[i - 1], ds[i]
                if t1 <= t0 or d1 < d0:
                    continue
                frac = (dur - t0) / (t1 - t0)
                best = d0 + (d1 - d0) * frac
                break
        if best is not None and best >= 50:  # menos de 50 m não é effort
            out[dur] = round(best, 1)
    return out


def dist_series_from_speed(speed_series, elev_series):
    """Deriva dist_series ([t, dist_m, alt]) a partir de speed ([t, m/s]) e
    elevation ([t, alt]) — o arquivo Garmin não traz dist_series, só estas."""
    speed_series = _stride(speed_series, 1500)
    if not speed_series or len(speed_series) < 2:
        return None
    emap = {}
    for t, a in elev_series or []:
        emap[round(t, 1)] = a
    out = []
    cum = 0.0
    prev_t = None
    for t, v in speed_series:
        # ignora segmentos com dt<=0 (reset de relógio) ou velocidade inválida
        if prev_t is not None and t > prev_t and v and v > 0:
            cum += v * (t - prev_t)
        out.append([round(t, 1), round(cum, 1), emap.get(round(t, 1))])
        prev_t = t
    return out


def gap_from_dist(dist_series):
    """GAP médio (s/km) ajustado à inclinação a partir de dist_series
    ([t, dist_m, alt]); heurística: gap_speed = speed × (1 + 0.033 × rampa%)."""
    dist_series = _stride(dist_series, 1500)
    if not dist_series or len(dist_series) < 3:
        return None
    total_gap = 0.0
    total_pace = 0.0
    n = 0
    for i in range(1, len(dist_series)):
        p0, p1 = dist_series[i - 1], dist_series[i]
        t0, d0 = p0[0], p0[1]
        t1, d1 = p1[0], p1[1]
        a0 = p0[2] if len(p0) > 2 and p0[2] is not None else 0.0
        a1 = p1[2] if len(p1) > 2 and p1[2] is not None else 0.0
        dt = t1 - t0
        dd = d1 - d0
        if dt <= 0 or dd <= 0.5:
            continue
        speed = dd / dt
        grade = ((a1 - a0) / dd) * 100.0  # %
        gap_speed = speed * (1 + GAP_K * grade)
        if gap_speed <= 0.1:
            continue
        total_gap += 1000.0 / gap_speed  # s/km
        total_pace += 1000.0 / speed
        n += 1
    if n < 3:
        return None
    gap = total_gap / n
    pace = total_pace / n
    return {"pace_s": round(gap, 1), "delta_s": round(gap - pace, 1)}


def hr_drift(hr_series):
    """FC média no último quarto menos no primeiro quarto (série [t, bpm])."""
    hr_series = _stride(hr_series, 2000)
    if not hr_series or len(hr_series) < 20:
        return None
    bpm = [b for _t, b in hr_series if b]
    if len(bpm) < 20:
        return None
    q = max(5, len(bpm) // 4)
    first = sum(bpm[:q]) / q
    last = sum(bpm[-q:]) / q
    return round(last - first, 1)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--max", type=int, default=None,
                    help="processar só as N últimas atividades com detalhes")
    ap.add_argument("--offset", type=int, default=0,
                    help="saltar as primeiras OFFSET atividades (paginação)")
    ap.add_argument("--missing", action="store_true",
                    help="processar só as que ainda não têm análise (incremental)")
    args = ap.parse_args()
    if not DB_URL:
        print("ERRO: SUPABASE_DB_URL em falta no .env")
        sys.exit(1)

    with psycopg.connect(DB_URL) as conn:
        with conn.cursor() as cur:
            # séries amostradas no SQL (1 em cada 10 pontos): o jsonb completo
            # (polyline + 4 séries de ~20k pontos) era demasiado para transferir
            sample = """
              (select coalesce(jsonb_agg(v), '[]'::jsonb) from (
                 select v from jsonb_array_elements(data->'%s')
                   with ordinality as t(v, ord) where ord %% 10 = 1
               ) s)
            """
            q = (
                "select source, source_key,"
                + ",".join(sample % k for k in ("hr", "speed", "elevation", "dist_series"))
                + " from public.activity_details"
            )
            if args.missing:
                q += (" where not exists (select 1 from public.activity_analysis aa "
                      "where aa.source = activity_details.source "
                      "and aa.source_key = activity_details.source_key)")
            q += " order by source_key desc"
            if args.max:
                q += f" limit {args.max} offset {args.offset}"
            cur.execute(q)
            rows = [
                (source, key, {"hr": hr, "speed": speed, "elevation": elev, "dist_series": dist})
                for source, key, hr, speed, elev, dist in cur.fetchall()
            ]

        n_zones = n_gap = n_drift = n_be = 0
        for source, key, data in rows:
            data = data or {}
            upd = {}
            z = zones_from_hr(data.get("hr"))
            if z:
                upd["zones"] = z
                n_zones += 1
            dist = data.get("dist_series") or dist_series_from_speed(data.get("speed"), data.get("elevation"))
            be = best_efforts_from_dist(dist)
            if be:
                upd["best_efforts"] = be
            g = gap_from_dist(dist)
            if g:
                upd["gap"] = g
                n_gap += 1
            d = hr_drift(data.get("hr"))
            if d is not None:
                upd["hr_drift_bpm"] = d
                n_drift += 1
            if not upd:
                continue
            with conn.cursor() as cur:
                # tabela própria (linhas pequenas): o activity_details guarda
                # jsonb grande e reescrevê-lo por campo era caro
                cur.execute(
                    """
                    insert into public.activity_analysis
                        (source, source_key, zones, gap, hr_drift_bpm, best_efforts)
                    values (%s, %s, %s, %s, %s, %s)
                    on conflict (source, source_key) do update set
                        zones = excluded.zones, gap = excluded.gap,
                        hr_drift_bpm = excluded.hr_drift_bpm,
                        best_efforts = excluded.best_efforts, updated_at = now()
                    """,
                    (
                        source,
                        key,
                        psycopg.types.json.Jsonb(upd.get("zones")),
                        psycopg.types.json.Jsonb(upd.get("gap")),
                        upd.get("hr_drift_bpm"),
                        psycopg.types.json.Jsonb(upd.get("best_efforts")),
                    ),
                )
            # best efforts: grava só recordes
            if be:
                with conn.cursor() as cur:
                    for secs, dist in be.items():
                        cur.execute(
                            "select dist_m from public.best_efforts where seconds = %s",
                            (secs,),
                        )
                        row = cur.fetchone()
                        if row and row[0] >= dist:
                            continue
                        act_date = None
                        cur.execute(
                            "select start::date from public.activities "
                            "where source = %s and source_key = %s",
                            (source, key),
                        )
                        r = cur.fetchone()
                        act_date = r[0] if r else date.today()
                        cur.execute(
                            """
                            insert into public.best_efforts (seconds, dist_m, source, source_key, date)
                            values (%s, %s, %s, %s, %s)
                            on conflict (seconds) do update set
                              dist_m = excluded.dist_m, source = excluded.source,
                              source_key = excluded.source_key, date = excluded.date,
                              updated_at = now()
                            """,
                            (secs, dist, source, key, act_date),
                        )
                        n_be += 1
        conn.commit()
        print(f"analysis_sync: {len(rows)} atividades | zonas {n_zones} | gap {n_gap} | "
              f"drift {n_drift} | best-efforts (recordes gravados) {n_be}")


if __name__ == "__main__":
    sys.exit(main())
