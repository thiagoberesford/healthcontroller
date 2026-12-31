"""Garmin Connect — ARQUIVO CONGELADO (04/10/2026).

O sync em direto foi desativado (a fonte diária é o Suunto): a biblioteca
`garminconnect` foi removida (GHSA-wjhr-76vg-2hvc — token OAuth gravado com
0644; as versões corrigidas exigem Python >=3.12) e o token apagado. Os dados
históricos continuent a ser servidos só a partir do snapshot/cache em disco
(backend/data/garmin_export/*, garmin_cache.json) — ver read_cache/list_*.
"""
from __future__ import annotations

import json
from datetime import date, datetime, timedelta

from app.config import DATA_DIR


class GarminFrozenError(RuntimeError):
    """Sync do Garmin desativado: arquivo congelado em 04/10/2026."""

CACHE_PATH = DATA_DIR / "garmin_cache.json"
EXPORT_ACTIVITIES_PATH = DATA_DIR / "garmin_export" / "activities.json"
EXPORT_DAILY_DIR = DATA_DIR / "garmin_export" / "daily"
EXPORT_SLEEP_DIR = DATA_DIR / "garmin_export" / "sleep"


def read_cache() -> dict:
    if CACHE_PATH.exists():
        return json.loads(CACHE_PATH.read_text())
    return {"status": "never-synced", "activities": [], "daily": []}


def list_activities(start_iso: str | None = None, end_iso: str | None = None) -> list[dict]:
    """Atividades (snapshot completo se existir, senão cache), filtradas por data (ISO)."""
    if EXPORT_ACTIVITIES_PATH.exists():
        acts = [_summarize(a) for a in json.loads(EXPORT_ACTIVITIES_PATH.read_text())]
    else:
        acts = read_cache().get("activities", [])
    acts = [a for a in acts if a.get("start")]
    acts.sort(key=lambda a: a["start"], reverse=True)
    if start_iso:
        acts = [a for a in acts if a["start"][:10] >= start_iso]
    if end_iso:
        acts = [a for a in acts if a["start"][:10] <= end_iso]
    return acts


def list_daily(start_iso: str | None = None, end_iso: str | None = None) -> list[dict]:
    """Série diária do snapshot (passos, kcal, FC repouso, HRV, sono, stress)."""
    if not EXPORT_DAILY_DIR.exists():
        return []
    out = []
    for p in sorted(EXPORT_DAILY_DIR.glob("*.json")):
        d = p.stem
        if start_iso and d < start_iso:
            continue
        if end_iso and d > end_iso:
            continue
        data = json.loads(p.read_text())
        if "error" in data or not data.get("stats"):
            continue
        stats = data["stats"]
        hrv = ((data.get("hrv") or {}).get("hrvSummary") or {})
        sleep_h = None
        sleep_p = EXPORT_SLEEP_DIR / p.name
        if sleep_p.exists():
            try:
                dto = (json.loads(sleep_p.read_text()).get("dailySleepDTO") or {})
                secs = dto.get("sleepTimeSeconds")
                if secs:
                    sleep_h = round(secs / 3600, 1)
            except Exception:
                pass
        intense = (stats.get("moderateIntensityMinutes") or 0) + (
            stats.get("vigorousIntensityMinutes") or 0
        )
        out.append(
            {
                "date": d,
                "steps": stats.get("totalSteps"),
                "active_kcal": stats.get("activeKilocalories"),
                "total_kcal": stats.get("totalKilocalories"),
                "resting_hr": stats.get("restingHeartRate"),
                "hrv": hrv.get("lastNightAvg"),
                "sleep_hours": sleep_h,
                "stress_avg": stats.get("averageStressLevel"),
                "floors": stats.get("floorsAscended"),
                "intense_min": intense or None,
            }
        )
    return out


def write_cache(payload: dict) -> None:
    payload["synced_at"] = datetime.now().isoformat(timespec="seconds")
    CACHE_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2))


def _login():
    """Desativado: o arquivo Garmin está congelado (04/10/2026) e o token OAuth
    foi removido (GHSA-wjhr-76vg-2hvc). Fica aqui para os scripts darem erro claro."""
    raise GarminFrozenError(
        "Sync do Garmin desativado — arquivo congelado em 04/10/2026. "
        "Os dados são servidos do snapshot/cache local (backend/data/garmin_export)."
    )


def _summarize(a: dict) -> dict:
    return {
        "id": a.get("activityId"),
        "name": a.get("activityName"),
        "type": a.get("activityType", {}).get("typeKey"),
        "start": a.get("startTimeLocal"),
        "distance_km": round((a.get("distance") or 0) / 1000, 2),
        "duration_s": a.get("duration"),
        "kcal": a.get("calories"),
        "avg_hr": a.get("averageHR"),
    }


def login_and_sync(days: int = 7) -> dict:
    _login()  # levanta GarminFrozenError: arquivo congelado, sem token

    start = date.today() - timedelta(days=days)
    daily = []
    d = start
    while d <= date.today():
        try:
            stats = client.get_stats(d.isoformat())
            daily.append(stats)
        except Exception:
            pass
        d += timedelta(days=1)

    activities = client.get_activities_by_date(start.isoformat(), date.today().isoformat())
    payload = {
        "status": "ok",
        "daily": daily,
        "activities": [_summarize(a) for a in activities],
    }
    write_cache(payload)
    return payload


def sync_full_history(daily_days: int = 7) -> dict:
    """Busca TODAS as atividades da conta (paginação) + stats diários recentes."""
    client = _login()  # levanta GarminFrozenError

    start = date.today() - timedelta(days=daily_days)
    daily = []
    d = start
    while d <= date.today():
        try:
            daily.append(client.get_stats(d.isoformat()))
        except Exception:
            pass
        d += timedelta(days=1)

    all_activities: list[dict] = []
    page_size = 200
    start_index = 0
    while True:
        batch = client.get_activities(start_index, page_size)
        if not batch:
            break
        all_activities.extend(batch)
        if len(batch) < page_size:
            break
        start_index += page_size

    all_activities.sort(key=lambda a: a.get("startTimeLocal") or "", reverse=True)
    payload = {
        "status": "ok",
        "daily": daily,
        "activities": [_summarize(a) for a in all_activities],
    }
    write_cache(payload)
    return payload
