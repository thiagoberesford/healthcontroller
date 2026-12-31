"""Testes do router /api/zotero com httpx mockado (respx).

Inclui os erros 403 (sem permissão), 412 (conflito de versão) e 429 (rate limit),
e garante que a API key nunca aparece nos logs.
"""
import logging

import httpx
import respx
from fastapi.testclient import TestClient

BASE = "https://api.zotero.org/users/12345"
KEY = "chave-zotero-de-teste-secreta"


def _item(key, version, item_type, title, tags, collections=None):
    return {
        "key": key,
        "version": version,
        "data": {
            "itemType": item_type,
            "title": title,
            "creators": [{"firstName": "Ana", "lastName": "Silva"}],
            "publicationTitle": "Revista X",
            "url": "https://exemplo.pt/a",
            "tags": [{"tag": t} for t in tags],
            "collections": collections or [],
            "extra": "",
        },
    }


def _mock_collections(mapping=None, response=None):
    """Mock do GET /collections (pastas) — o serviço consulta isto antes dos items."""
    if response is not None:
        return respx.get(f"{BASE}/collections").mock(return_value=response)
    cols = [{"key": k, "data": {"name": v}} for k, v in (mapping or {}).items()]
    return respx.get(f"{BASE}/collections").mock(return_value=httpx.Response(200, json=cols))


def test_sem_token_recusa(client):
    assert client.get("/api/zotero/test").status_code == 401
    assert client.get("/api/zotero/items").status_code == 401
    assert client.patch("/api/zotero/items/ABC/read", json={"read": True}).status_code == 401


@respx.mock
def test_test_ligacao_ok(client, auth):
    respx.get(f"{BASE}/items", params={"limit": "1"}).mock(return_value=httpx.Response(200, json=[]))
    r = client.get("/api/zotero/test", headers=auth)
    assert r.status_code == 200
    body = r.json()
    assert body["ok"] is True and body["user_id"] == "12345"
    # a key nunca sai na resposta
    assert KEY not in r.text


@respx.mock
def test_items_paginacao_e_filtro(client, auth):
    def handler(request: httpx.Request) -> httpx.Response:
        start = int(request.url.params.get("start", "0"))
        if start == 0:
            page = [
                _item("K1", 3, "journalArticle", "Artigo Um", ["lido"], collections=["C1", "CMAP"]),  # C1 mapeada, CMAP fica com a key
                _item("K2", 1, "attachment", "Anexo PDF", []),  # excluído
                _item("K3", 2, "note", "Nota", []),  # excluído
                _item("K4", 9, "book", "Livro Zotero", []),
            ]
            # página cheia (>=100) para forçar a 2.ª página
            page += [_item(f"F{i}", 1, "journalArticle", f"Extra {i}", []) for i in range(96)]
            return httpx.Response(200, json=page)
        return httpx.Response(200, json=[_item("K5", 4, "thesis", "Tese", [])])

    _mock_collections({"C1": "Treino"})
    respx.get(f"{BASE}/items").mock(side_effect=handler)
    r = client.get("/api/zotero/items", headers=auth)
    assert r.status_code == 200
    items = r.json()["items"]
    keys = {i["key"] for i in items}
    assert "K1" in keys and "K4" in keys and "K5" in keys
    assert "K2" not in keys and "K3" not in keys  # attachment/note excluídos
    k1 = next(i for i in items if i["key"] == "K1")
    assert k1["title"] == "Artigo Um"
    assert k1["authors"] == "Silva, Ana"
    assert k1["source"] == "Revista X"
    assert k1["link"] == "https://exemplo.pt/a"
    assert k1["tags"] == ["lido"]
    assert k1["version"] == 3
    assert k1["itemType"] == "journalArticle"
    assert k1["collections"] == ["Treino", "CMAP"]  # nomes das pastas para a subdivisão no dashboard
    assert KEY not in r.text


@respx.mock
def test_items_403(client, auth):
    _mock_collections()
    respx.get(f"{BASE}/items").mock(return_value=httpx.Response(403))
    r = client.get("/api/zotero/items", headers=auth)
    assert r.status_code == 403


@respx.mock
def test_items_429(client, auth):
    _mock_collections()
    respx.get(f"{BASE}/items").mock(return_value=httpx.Response(429))
    r = client.get("/api/zotero/items", headers=auth)
    assert r.status_code == 429


@respx.mock
def test_read_adiciona_etiqueta_lido(client, auth):
    respx.get(f"{BASE}/items/ABC123").mock(
        return_value=httpx.Response(200, json=_item("ABC123", 7, "journalArticle", "Artigo", ["prio"]))
    )
    patch_route = respx.patch(f"{BASE}/items/ABC123").mock(return_value=httpx.Response(200, json={}))
    r = client.patch("/api/zotero/items/ABC123/read", headers=auth, json={"read": True})
    assert r.status_code == 200
    body = patch_route.calls.last.request
    import json

    payload = json.loads(body.content)
    assert payload["version"] == 7
    tags = sorted(t["tag"] for t in payload["tags"])
    assert tags == ["lido", "prio"]


@respx.mock
def test_read_remove_etiqueta(client, auth):
    respx.get(f"{BASE}/items/ABC123").mock(
        return_value=httpx.Response(200, json=_item("ABC123", 8, "journalArticle", "Artigo", ["lido", "x"]))
    )
    patch_route = respx.patch(f"{BASE}/items/ABC123").mock(return_value=httpx.Response(204))
    r = client.patch("/api/zotero/items/ABC123/read", headers=auth, json={"read": False})
    assert r.status_code == 200
    import json

    payload = json.loads(patch_route.calls.last.request.content)
    assert [t["tag"] for t in payload["tags"]] == ["x"]


@respx.mock
def test_read_412_conflito_de_versao(client, auth):
    respx.get(f"{BASE}/items/ABC123").mock(return_value=httpx.Response(200, json=_item("ABC123", 7, "journalArticle", "A", [])))
    respx.patch(f"{BASE}/items/ABC123").mock(return_value=httpx.Response(412))
    r = client.patch("/api/zotero/items/ABC123/read", headers=auth, json={"read": True})
    assert r.status_code == 412


@respx.mock
def test_read_403_sem_escrita(client, auth):
    respx.get(f"{BASE}/items/ABC123").mock(return_value=httpx.Response(200, json=_item("ABC123", 7, "journalArticle", "A", [])))
    respx.patch(f"{BASE}/items/ABC123").mock(return_value=httpx.Response(403))
    r = client.patch("/api/zotero/items/ABC123/read", headers=auth, json={"read": True})
    assert r.status_code == 403


@respx.mock
def test_read_429_rate_limit(client, auth):
    respx.get(f"{BASE}/items/ABC123").mock(return_value=httpx.Response(200, json=_item("ABC123", 7, "journalArticle", "A", [])))
    respx.patch(f"{BASE}/items/ABC123").mock(return_value=httpx.Response(429))
    r = client.patch("/api/zotero/items/ABC123/read", headers=auth, json={"read": True})
    assert r.status_code == 429


@respx.mock
def test_items_erro_de_rede_devolve_502_com_mensagem(client, auth):
    _mock_collections(response=httpx.Response(200, json=[]))
    respx.get(f"{BASE}/items").mock(side_effect=httpx.ConnectError("ligação recusada"))
    r = client.get("/api/zotero/items", headers=auth)
    assert r.status_code == 502
    assert "Falha de rede" in r.json()["detail"]
    # a key não aparece na resposta de erro
    assert KEY not in r.text


@respx.mock
def test_collections_erro_tambem_devolve_502(client, auth):
    _mock_collections(response=httpx.Response(500))
    respx.get(f"{BASE}/items").mock(return_value=httpx.Response(200, json=[]))
    r = client.get("/api/zotero/items", headers=auth)
    assert r.status_code == 502


@respx.mock
def test_read_404_item_inexistente(client, auth):
    respx.get(f"{BASE}/items/ZZZ999").mock(return_value=httpx.Response(404))
    r = client.patch("/api/zotero/items/ZZZ999/read", headers=auth, json={"read": True})
    assert r.status_code == 404


@respx.mock
def test_key_nunca_nos_logs(client, auth, caplog):
    _mock_collections(response=httpx.Response(200, json=[]))
    respx.get(f"{BASE}/items").mock(return_value=httpx.Response(500))
    with caplog.at_level(logging.WARNING, logger="healthcontroller"):
        r = client.get("/api/zotero/items", headers=auth)
    assert r.status_code == 502
    assert KEY not in caplog.text
    # e o pedido mockado levou a key no header (prova que o mock está no sítio certo)
    assert respx.calls.last.request.headers.get("Zotero-API-Key") == KEY
