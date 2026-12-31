"""Proxy do Zotero (segredos só no servidor) — test, listagem e marcar como lido."""
from fastapi import APIRouter
from pydantic import BaseModel

from app.deps import AUTH
from app.services import zotero_service

router = APIRouter(prefix="/api/zotero", dependencies=[AUTH], tags=["zotero"])


class ReadBody(BaseModel):
    read: bool


@router.get("/test")
async def test():
    return await zotero_service.test_connection()


@router.get("/items")
async def items():
    return {"items": await zotero_service.list_items()}


@router.patch("/items/{key}/read")
async def mark_read(key: str, body: ReadBody):
    return await zotero_service.set_read(key, body.read)
