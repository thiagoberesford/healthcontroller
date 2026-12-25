"""API do HealthTracker (só loopback; requer BACKEND_API_TOKEN em todos os endpoints)."""
import logging
from datetime import date, datetime

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from app import config
from app.models import BodyMeasurement, MealParseRequest, MealParseResponse
from app.services import food_db, garmin_service, storage, suunto_service

log = logging.getLogger("healthcontroller")

app = FastAPI(title="HealthTracker API", version="0.1.0", docs_url=None, redoc_url=None)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.ALLOWED_ORIGINS,  # nunca "*": senblemaqualquer site lia os dados
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["authorization", "content-type"],
)


def require_token(authorization: str | None = Header(default=None)):
    """Bearer token partilhado com o frontend. Sem token configurado, recusa tudo."""
    if not config.API_TOKEN or authorization != f"Bearer {config.API_TOKEN}":
        raise HTTPException(401, "não autorizado")


AUTH = Depends(require_token)


# ---------------- nutrição ----------------

@app.post("/api/parse-meal", response_model=MealParseResponse, dependencies=[AUTH])
def parse_meal(req: MealParseRequest) -> MealParseResponse:
    return food_db.parse_meal(req.text)


@app.post("/api/meals", dependencies=[AUTH])
def create_meal(req: MealParseRequest):
    parsed = food_db.parse_meal(req.text)
    if not parsed.items:
        raise HTTPException(422, "Nenhum alimento reconhecido.")
    return storage.add_meal(req.text, parsed.items, meal_time=datetime.now().time())


@app.get("/api/meals", dependencies=[AUTH])
def get_meals(day: date | None = None):
    return storage.list_meals(day)


@app.delete("/api/meals/{meal_id}", dependencies=[AUTH])
def del_meal(meal_id: str):
    if not storage.delete_meal(meal_id):
        raise HTTPException(404, "Refeição não encontrada.")
    return {"ok": True}


# ---------------- corpo ----------------

@app.post("/api/body", dependencies=[AUTH])
def add_body(m: BodyMeasurement):
    return storage.add_body_measurement(m)


@app.get("/api/body", dependencies=[AUTH])
def list_body():
    return storage.list_body_measurements()


# ---------------- dispositivos ----------------

@app.get("/api/garmin", dependencies=[AUTH])
def garmin_data():
    return garmin_service.read_cache()


@app.get("/api/garmin/activities", dependencies=[AUTH])
def garmin_activities(start: date | None = None, end: date | None = None):
    return {
        "activities": garmin_service.list_activities(
            start.isoformat() if start else None,
            end.isoformat() if end else None,
        )
    }


@app.get("/api/garmin/daily", dependencies=[AUTH])
def garmin_daily(start: date | None = None, end: date | None = None):
    return {
        "daily": garmin_service.list_daily(
            start.isoformat() if start else None,
            end.isoformat() if end else None,
        )
    }


@app.post("/api/garmin/sync", dependencies=[AUTH])
def garmin_sync(full: bool = False, days: int = Query(7, ge=1, le=90)):
    try:
        if full:
            return garmin_service.sync_full_history(daily_days=days)
        return garmin_service.login_and_sync(days=days)
    except Exception:
        log.exception("falha na sincronização Garmin")  # detalhes só no log local
        raise HTTPException(502, "Falha na sincronização Garmin.")


@app.get("/api/suunto", dependencies=[AUTH])
def suunto_data():
    return suunto_service.read_cache()


@app.get("/api/health")
def health():
    return {"status": "ok"}
