"""Persistência simples em JSON (substituível por Supabase na Fase 2)."""
from __future__ import annotations

import json
import threading
import uuid
from datetime import date, datetime, time

from app.config import DB_PATH
from app.models import BodyMeasurement, Meal, MealItem

# read-modify-write serializado: pedidos concorrentes não corrompem o db.json
_LOCK = threading.Lock()


def _load() -> dict:
    if DB_PATH.exists():
        return json.loads(DB_PATH.read_text())
    return {"meals": [], "body": [], "leituras": empty_leituras()}


# ---------------- Leituras 2027 ----------------

def empty_leituras() -> dict:
    return {"version": 1, "updatedAt": "", "books": [], "articles": [], "goals": [], "timeline": []}


def load_leituras() -> dict:
    """Estado das leituras; faz merge com os defaults para dados antigos."""
    st = _load().get("leituras") or {}
    out = empty_leituras()
    for k in out:
        if st.get(k) is not None:
            out[k] = st[k]
    return out


def save_leituras(state: dict) -> dict:
    with _LOCK:
        db = _load()
        db["leituras"] = state
        _save(db)
    return state


def _save(db: dict) -> None:
    tmp = DB_PATH.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(db, ensure_ascii=False, indent=2))
    tmp.replace(DB_PATH)  # escrita atómica


# ---------------- refeições ----------------

def add_meal(text: str, items: list[MealItem], meal_time: time | None = None) -> Meal:
    now = datetime.now()
    meal = Meal(
        id=uuid.uuid4().hex[:12],
        date=now.date(),
        time=meal_time or now.time().replace(microsecond=0),
        text=text,
        items=items,
        kcal=sum(i.kcal for i in items),
        protein=round(sum(i.protein for i in items), 1),
        carbs=round(sum(i.carbs for i in items), 1),
        fat=round(sum(i.fat for i in items), 1),
    )
    with _LOCK:
        db = _load()
        db["meals"].append(json.loads(meal.model_dump_json()))
        _save(db)
    return meal


def list_meals(day: date | None = None) -> list[dict]:
    db = _load()
    meals = db["meals"]
    if day:
        meals = [m for m in meals if m["date"] == day.isoformat()]
    return sorted(meals, key=lambda m: (m["date"], m["time"]), reverse=True)


def delete_meal(meal_id: str) -> bool:
    with _LOCK:
        db = _load()
        before = len(db["meals"])
        db["meals"] = [m for m in db["meals"] if m["id"] != meal_id]
        if len(db["meals"]) == before:
            return False
        _save(db)
        return True


# ---------------- corpo ----------------

def add_body_measurement(m: BodyMeasurement) -> dict:
    entry = m.model_dump()
    entry["date"] = m.date.isoformat()
    with _LOCK:
        db = _load()
        db["body"].append(entry)
        db["body"].sort(key=lambda b: b["date"])
        _save(db)
    return entry


def list_body_measurements() -> list[dict]:
    return _load()["body"]
