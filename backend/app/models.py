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


# ---------------- Leituras 2027 ----------------

class ZoteroRef(BaseModel):
    lib: str = ""
    key: str = ""
    version: int = 0
    tags: list[str] = []
    itemType: str = ""  # journalArticle | book | …
    collections: list[str] = []  # nomes das pastas (collections) do item
    pushed: bool = False  # false = há um push pendente (falhou o PATCH)


class Book(BaseModel):
    id: str
    title: str
    author: str = ""
    year: int | None = None
    source: str = "outro"  # kobo | papel | outro
    status: str = "todo"  # todo | reading | done
    pages: int = 0
    pagesRead: int = 0
    plannedMonth: int | None = None  # 1-12
    rating: int = 0  # 0-5
    finishedAt: str | None = None
    notes: str = ""


class Article(BaseModel):
    id: str
    title: str
    authors: str = ""
    source: str = ""
    link: str = ""
    deadline: str = ""  # AAAA-MM-DD
    priority: str = "media"  # alta | media | baixa
    status: str = "todo"  # todo | reading | done
    finishedAt: str | None = None
    notes: str = ""
    type: str = "artigo"  # itemType do Zotero ou "artigo" (manuais)
    pasta: str = ""  # subdivision (collection/pasta do Zotero); vazio = sem pasta
    zotero: ZoteroRef | None = None


class Goal(BaseModel):
    id: str
    kind: str  # books_week | books_year | articles | articles_pace | custom
    title: str
    target: float
    current: float = 0


class TimelineEvent(BaseModel):
    id: str
    title: str
    date: str  # AAAA-MM-DD
    kind: str  # prazo | meta | evento


class LeiturasState(BaseModel):
    version: int = 1
    updatedAt: str = ""
    books: list[Book] = []
    articles: list[Article] = []
    goals: list[Goal] = []
    timeline: list[TimelineEvent] = []
