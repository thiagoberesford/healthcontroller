"""Deteção de rotas recorrentes -> public.routes + activity_routes.

Agrupamento determinístico: ponto de partida numa grelha de ~200 m
(0.002°) + distância arredondada a 0.5 km. Rotas com >= 3 repetições entram
na tabela; a polyline guardada é a da última vez (amostrada a cada 5 pontos).

Recalcula tudo a cada corrida (tabela pequena; delete + insert).
Uso: .venv/bin/python scripts/routes_sync.py
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import psycopg
from dotenv import load_dotenv

load_dotenv()

DB_URL = os.getenv("SUPABASE_DB_URL", "")

RUN_TYPES = ("running", "trail_running", "treadmill_running")
GRID = 0.002      # ~200 m
DIST_BUCKET = 0.5  # km
MIN_COUNT = 3


def haversine_m(lat1, lng1, lat2, lng2):
    import math
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def main() -> None:
    if not DB_URL:
        print("ERRO: SUPABASE_DB_URL em falta no .env")
        sys.exit(1)
    with psycopg.connect(DB_URL) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                select a.source, a.source_key, a.start, a.distance_km, a.duration_s,
                       d.data->'polyline'
                from public.activities a
                join public.activity_details d
                  on d.source = a.source and d.source_key = a.source_key
                where a.type = any(%s) and a.distance_km > 1
                  and d.data->'polyline' is not null
                order by a.start
                """,
                (list(RUN_TYPES),),
            )
            rows = cur.fetchall()

        groups: dict = {}
        for source, key, start, km, dur, poly in rows:
            poly = poly or []
            if len(poly) < 2:
                continue
            lat0, lng0 = poly[0][0], poly[0][1]
            gk = (round(lat0 / GRID), round(lng0 / GRID), round(float(km) / DIST_BUCKET))
            g = groups.setdefault(gk, {
                "lat": lat0, "lng": lng0, "bucket": round(float(km) / DIST_BUCKET) * DIST_BUCKET,
                "acts": [], "poly": poly,
            })
            g["acts"].append({"source": source, "key": key, "start": start, "km": float(km), "dur": dur})
            if "last" not in g or start > g["last"]:
                g["last"] = start
                g["poly"] = poly

        routes = []
        for gk, g in groups.items():
            if len(g["acts"]) < MIN_COUNT:
                continue
            acts = g["acts"]
            best = min((a["dur"] for a in acts if a["dur"]), default=None)
            routes.append({
                "label": f"Rota ~{g['bucket']:.1f} km",
                "lat": g["lat"], "lng": g["lng"], "bucket": g["bucket"],
                "count": len(acts), "best_s": best,
                "last": max(a["start"] for a in acts).date() if acts else None,
                "poly": [p for i, p in enumerate(g["poly"]) if i % 5 == 0] or g["poly"][:1],
                "acts": acts,
            })
        routes.sort(key=lambda r: -r["count"])

        with conn.cursor() as cur:
            cur.execute("delete from public.activity_routes")
            cur.execute("delete from public.routes")
            for r in routes:
                cur.execute(
                    """
                    insert into public.routes
                        (label, start_lat, start_lng, dist_bucket_km, count, best_s, last_date, polyline)
                    values (%s, %s, %s, %s, %s, %s, %s, %s)
                    returning id
                    """,
                    (r["label"], r["lat"], r["lng"], r["bucket"], r["count"], r["best_s"], r["last"],
                     psycopg.types.json.Jsonb(r["poly"])),
                )
                rid = cur.fetchone()[0]
                for a in r["acts"]:
                    cur.execute(
                        "insert into public.activity_routes (source, source_key, route_id) values (%s, %s, %s)",
                        (a["source"], a["key"], rid),
                    )
        conn.commit()
        print(f"routes_sync: {len(routes)} rotas (>= {MIN_COUNT} repetições) a partir de {len(rows)} corridas com GPS")
        for r in routes[:10]:
            print(f"  {r['label']} · {r['count']}x · melhor {r['best_s']}" if r['best_s'] else f"  {r['label']} · {r['count']}x")


if __name__ == "__main__":
    sys.exit(main())
