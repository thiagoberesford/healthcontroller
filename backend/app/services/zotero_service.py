"""Cliente da API Zotero v3 — segredos só no servidor (backend/.env).

Regra dura: a API key nunca aparece em logs (não logamos o client nem os
headers; nos erros registamos só o status HTTP).
"""
import logging

import httpx
from fastapi import HTTPException

from app import config

log = logging.getLogger("healthcontroller")

READ_TAG = "lido"
# itemTypes que trazemos para a lista de artigos (attachment/note ficam de fora)
ALLOWED_ITEM_TYPES = {
    "journalArticle",
    "book",
    "bookSection",
    "conferencePaper",
    "report",
    "thesis",
}
PAGE_SIZE = 100
MAX_ITEMS = 3000  # teto de paginação (30 páginas de 100)


def _base_url() -> str:
    if not config.ZOTERO_API_KEY or not config.ZOTERO_USER_ID:
        raise HTTPException(
            503,
            "Zotero não configurado no backend (.env: ZOTERO_API_KEY, ZOTERO_USER_ID).",
        )
    kind = "groups" if config.ZOTERO_LIBRARY_TYPE == "groups" else "users"
    return f"{config.ZOTERO_BASE_URL}/{kind}/{config.ZOTERO_USER_ID}"


def _client() -> httpx.AsyncClient:
    return httpx.AsyncClient(
        base_url=_base_url(),
        headers={
            "Zotero-API-Key": config.ZOTERO_API_KEY,
            "Zotero-API-Version": "3",
        },
        timeout=30.0,
    )


async def _request(client: httpx.AsyncClient, method: str, path: str, context: str, **kw) -> httpx.Response:
    """Pedido com tratamento de erros de transporte (rede/timeout → 502 claro)."""
    try:
        return await client.request(method, path, **kw)
    except httpx.TransportError as e:
        log.warning("zotero: erro de transporte em %s %s: %s", method, path, type(e).__name__)
        raise HTTPException(502, f"Falha de rede a contactar o Zotero ({type(e).__name__}) — tenta de novo.")


def _json(resp: httpx.Response, context: str):
    try:
        return resp.json()
    except Exception:
        log.warning("zotero: resposta não-JSON em %s", context)
        raise HTTPException(502, f"Resposta inesperada do Zotero em {context}.")


def _check(resp: httpx.Response, context: str) -> None:
    """Mapeia erros do Zotero para HTTPException sem nunca logar a key."""
    if resp.status_code < 400:
        return
    if resp.status_code == 403:
        raise HTTPException(403, f"Zotero recusou o pedido (403) em {context}: a key não tem acesso a esta biblioteca.")
    if resp.status_code == 404:
        raise HTTPException(404, f"{context}: não encontrado no Zotero.")
    if resp.status_code == 412:
        raise HTTPException(412, f"{context}: conflito de versão (412) — o item mudou no Zotero; sincroniza primeiro.")
    if resp.status_code == 429:
        raise HTTPException(429, f"{context}: limite de pedidos do Zotero (429) — tenta mais tarde.")
    log.warning("zotero %s devolveu %s", context, resp.status_code)
    raise HTTPException(502, f"Zotero devolveu {resp.status_code} em {context}.")


def _authors_of(data: dict) -> str:
    out = []
    for c in data.get("creators") or []:
        if not isinstance(c, dict):
            continue
        if c.get("lastName"):
            name = c["lastName"] + (f", {c['firstName']}" if c.get("firstName") else "")
        else:
            name = c.get("name") or ""
        if name:
            out.append(name)
    return "; ".join(out)


def _map_item(item: dict, collections: dict) -> dict:
    d = item.get("data") or {}
    tags = [
        t.get("tag")
        for t in (d.get("tags") or [])
        if isinstance(t, dict) and t.get("tag")
    ]
    # pastas (collections) do item → nomes, para subdivisão no dashboard
    cols = [collections.get(k, k) for k in (d.get("collections") or []) if k]
    return {
        "key": item.get("key", ""),
        "version": item.get("version", 0),
        "itemType": d.get("itemType", ""),
        "title": d.get("title") or "",
        "authors": _authors_of(d),
        "source": (
            d.get("publicationTitle")
            or d.get("university")
            or d.get("publisher")
            or d.get("websiteTitle")
            or d.get("repository")
            or ""
        ),
        "link": d.get("url") or "",
        "tags": tags,
        "collections": cols,
        "extra": d.get("extra") or "",
    }


async def _collections_map(client: httpx.AsyncClient) -> dict:
    """key -> nome de todas as collections (pastas), paginado."""
    out: dict[str, str] = {}
    start = 0
    while start < MAX_ITEMS:
        r = await _request(client, "GET", "/collections", "collections", params={"start": start, "limit": PAGE_SIZE})
        _check(r, "collections")
        page = _json(r, "collections")
        if not isinstance(page, list):
            break
        for c in page:
            out[c.get("key", "")] = (c.get("data") or {}).get("name", "")
        if len(page) < PAGE_SIZE:
            break
        start += PAGE_SIZE
    return out


async def test_connection() -> dict:
    """GET /items?limit=1 — basta para validar key + acesso à biblioteca."""
    async with _client() as client:
        r = await _request(client, "GET", "/items", "test", params={"limit": 1})
        _check(r, "test")
        return {
            "ok": True,
            "library_type": config.ZOTERO_LIBRARY_TYPE,
            "user_id": config.ZOTERO_USER_ID,
            "collection": config.ZOTERO_COLLECTION_KEY or None,
        }


async def list_items() -> list[dict]:
    """Paginação start/limit=100 até 3000 itens; com collection, só essa collection."""
    items: list[dict] = []
    path = f"/collections/{config.ZOTERO_COLLECTION_KEY}/items" if config.ZOTERO_COLLECTION_KEY else "/items"
    async with _client() as client:
        cmap = await _collections_map(client)
        start = 0
        while start < MAX_ITEMS:
            r = await _request(client, "GET", path, "items", params={"start": start, "limit": PAGE_SIZE})
            _check(r, "items")
            page = _json(r, "items")
            if not isinstance(page, list):
                break
            for it in page:
                if (it.get("data") or {}).get("itemType") in ALLOWED_ITEM_TYPES:
                    items.append(_map_item(it, cmap))
            if len(page) < PAGE_SIZE:
                break
            start += PAGE_SIZE
    return items


async def set_read(key: str, read: bool) -> dict:
    """Marca/desmarca a etiqueta "lido" no item (write no Zotero).

    Fluxo: GET do item (versão atual + tags) → PATCH com {version, tags}.
    403 = key sem escrita, 412 = versão desatualizada, 429 = rate limit.
    """
    async with _client() as client:
        r = await _request(client, "GET", f"/items/{key}", f"items/{key}")
        _check(r, f"items/{key}")
        item = _json(r, f"items/{key}")
        data = item.get("data") or {}
        tags = [
            t.get("tag")
            for t in (data.get("tags") or [])
            if isinstance(t, dict) and t.get("tag")
        ]
        if read and READ_TAG not in tags:
            tags.append(READ_TAG)
        if not read and READ_TAG in tags:
            tags = [t for t in tags if t != READ_TAG]
        payload = {"version": item.get("version", 0), "tags": [{"tag": t} for t in tags]}
        p = await _request(client, "PATCH", f"/items/{key}", f"items/{key} (patch)", json=payload)
        _check(p, f"items/{key} (patch)")
        return {"ok": True, "key": key, "read": read, "version": payload["version"]}
