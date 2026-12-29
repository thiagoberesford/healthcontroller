"""Meteorologia histórica por atividade -> activities.weather (jsonb).

Para cada atividade com polyline, chama a Open-Meteo Archive (grátis, sem key)
NO DIA e NO LOCAL (grelha ~0.01º, 1 chamada por local+dia) e guarda os valores
hora a hora no instante de início da atividade:
  { temp_c, humidity_pct, wind_kmh, wind_dir_deg, precip_mm, cloud_pct }

Uso: .venv/bin/python scripts/weather_sync.py [--max N] [--offset N] [--missing] [--sleep S]
  --missing  só atividades sem weather (defeito: só sem weather também)
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import psycopg
from dotenv import load_dotenv

load_dotenv()

DB_URL = os.getenv("SUPABASE_DB_URL", "")
ARCHIVE = "https://archive-api.open-meteo.com/v1/archive"
HOURLY = "temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_direction_10m,cloud_cover"
TZ = "Europe/Lisbon"


def fetch_day(lat: float, lon: float, day: str) -> dict | None:
    """ hourly do dia inteiro nesse local. Devolve { 'HH:00': {…} } ou None."""
    q = urllib.parse.urlencode({
        "latitude": round(lat, 4),
        "longitude": round(lon, 4),
        "start_date": day,
        "end_date": day,
        "hourly": HOURLY,
        "timezone": TZ,
    })
    url = f"{ARCHIVE}?{q}"
    for tent in range(3):
        try:
            with urllib.request.urlopen(url, timeout=25) as r:
                doc = json.loads(r.read().decode("utf-8"))
            h = doc.get("hourly") or {}
            times = h.get("time") or []
            out = {}
            for i, t in enumerate(times):
                hh = str(t)[11:16]  # "2026-12-29T08:00" -> "08:00"
                g = lambda k: (h.get(k) or [None] * len(times))[i]
                out[hh] = {
                    "temp_c": g("temperature_2m"),
                    "humidity_pct": g("relative_humidity_2m"),
                    "wind_kmh": g("wind_speed_10m"),
                    "wind_dir_deg": g("wind_direction_10m"),
                    "precip_mm": g("precipitation"),
                    "cloud_pct": g("cloud_cover"),
                }
            return out
        except Exception as ex:
            if tent == 2:
                print(f"  open-meteo falhou ({day} {lat:.2f},{lon:.2f}): {str(ex)[:60]}")
                return None
            time.sleep(1.5 * (tent + 1))
    return None


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--max", type=int, default=None)
    ap.add_argument("--offset", type=int, default=0)
    ap.add_argument("--missing", action="store_true",
                    help="só atividades sem weather (é sempre o caso; flag por compatibilidade)")
    ap.add_argument("--sleep", type=float, default=0.2)
    args = ap.parse_args()

    if not DB_URL:
        print("ERRO: SUPABASE_DB_URL em falta no .env")
        sys.exit(1)

    with psycopg.connect(DB_URL) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                select a.source, a.source_key, a.start,
                       d.data->'polyline'
                from public.activities a
                join public.activity_details d
                  on d.source = a.source and d.source_key = a.source_key
                where d.data->'polyline' is not null
                  and jsonb_array_length(d.data->'polyline') >= 2
                  and a.weather is null
                order by a.start desc
                """
            )
            rows = cur.fetchall()

        if args.offset:
            rows = rows[args.offset:]
        if args.max:
            rows = rows[: args.max]

        # agrupa por (local grelha 0.01º, dia) para 1 chamada à API por grupo
        groups: dict[tuple, list] = {}
        for source, key, start, poly in rows:
            poly = poly or []
            lat, lon = poly[0][0], poly[0][1]
            day = str(start)[:10]
            gk = (round(lat, 2), round(lon, 2), day)
            groups.setdefault(gk, []).append((source, key, start))

        print(f"weather_sync: {len(rows)} atividades em {len(groups)} grupos local+dia")
        cache: dict[tuple, dict | None] = {}
        ok = 0
        with conn.cursor() as cur:
            for gk, items in groups.items():
                if gk not in cache:
                    cache[gk] = fetch_day(gk[0], gk[1], gk[2])
                    time.sleep(args.sleep)
                hourly = cache[gk]
                if not hourly:
                    continue
                for source, key, start in items:
                    hh = str(start)[11:16]
                    w = hourly.get(hh) or hourly.get("12:00") or next(iter(hourly.values()), None)
                    if not w:
                        continue
                    cur.execute(
                        "update public.activities set weather = %s where source=%s and source_key=%s",
                        (json.dumps(w), source, str(key)),
                    )
                    ok += 1
                conn.commit()
        print(f"weather_sync: {ok} atividades com meteorologia")


if __name__ == "__main__":
    main()
