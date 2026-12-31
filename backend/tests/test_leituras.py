"""Testes do router /api/leituras (storage JSON isolado em tmp)."""


def _state() -> dict:
    return {
        "version": 1,
        "updatedAt": "2026-12-31T10:00:00.000Z",
        "books": [
            {
                "id": "b1",
                "title": "Sapiens",
                "author": "Yuval Noah Harari",
                "year": 2011,
                "source": "papel",
                "status": "done",
                "pages": 464,
                "pagesRead": 464,
                "plannedMonth": None,
                "rating": 5,
                "finishedAt": "2026-11-02",
                "notes": "",
            }
        ],
        "articles": [
            {
                "id": "a1",
                "title": "Artigo de exemplo",
                "authors": "Autor, A.",
                "source": "Revista X",
                "link": "https://exemplo.pt/artigo",
                "deadline": "2027-01-15",
                "priority": "alta",
                "status": "todo",
                "finishedAt": None,
                "notes": "",
                "zotero": {"lib": "users/12345", "key": "ABC123", "version": 7, "tags": ["lido"], "pushed": True},
            }
        ],
        "goals": [{"id": "g1", "kind": "custom", "title": "Ler 1 livro por semana", "target": 1, "current": 0}],
        "timeline": [{"id": "e1", "title": "Feira do Livro", "date": "2027-03-20", "kind": "evento"}],
    }


def test_get_vazio_devolve_estado_default(client, auth):
    r = client.get("/api/leituras", headers=auth)
    assert r.status_code == 200
    body = r.json()
    assert body["books"] == [] and body["articles"] == [] and body["goals"] == [] and body["timeline"] == []


def test_put_depois_get(client, auth):
    r = client.put("/api/leituras", headers=auth, json=_state())
    assert r.status_code == 200
    r2 = client.get("/api/leituras", headers=auth)
    assert r2.status_code == 200
    body = r2.json()
    assert body["books"][0]["title"] == "Sapiens"
    assert body["articles"][0]["zotero"]["key"] == "ABC123"
    assert body["goals"][0]["kind"] == "custom"
    assert body["timeline"][0]["kind"] == "evento"


def test_sem_token_recusa(client):
    assert client.get("/api/leituras").status_code == 401
    assert client.put("/api/leituras", json=_state()).status_code == 401


def test_put_valida_schema(client, auth):
    bad = _state()
    bad["books"] = [{"id": "x"}]  # faltam campos obrigatórios (title)
    r = client.put("/api/leituras", headers=auth, json=bad)
    assert r.status_code == 422
