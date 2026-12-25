"""Schemas Pydantic compartilhados."""
from datetime import date, time

from pydantic import BaseModel, Field


class MealItem(BaseModel):
    label: str
    grams: int
    kcal: int
    protein: float
    carbs: float
    fat: float


class Meal(BaseModel):
    id: str
    date: date
    time: time
    text: str
    items: list[MealItem]
    kcal: int
    protein: float
    carbs: float
    fat: float


class BodyMeasurement(BaseModel):
    date: date
    weight_kg: float = Field(ge=0, le=1000)
    muscle_kg: float | None = Field(default=None, ge=0, le=200)
    fat_pct: float | None = Field(default=None, ge=0, le=100)
    source: str = "manual"  # manual | garmin | xiaomi


class MealParseRequest(BaseModel):
    text: str = Field(..., max_length=2000)  # cap: o parser é O(foods × tokens) por segmento


class MealParseResponse(BaseModel):
    items: list[MealItem]
    unknown: list[str]
    totals: MealItem | None
