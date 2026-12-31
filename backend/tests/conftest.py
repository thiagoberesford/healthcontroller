"""Setup dos testes: token de teste + Zotero de teste definidos ANTES de importar
o app (o config lê o ambiente no import; load_dotenv não sobrepõe env existente),
e storage com DB_PATH temporário para não tocar no db.json real."""
import os
import sys
from pathlib import Path

os.environ.setdefault("BACKEND_API_TOKEN", "token-de-teste")
os.environ["ZOTERO_API_KEY"] = "chave-zotero-de-teste-secreta"
os.environ["ZOTERO_USER_ID"] = "12345"
os.environ["ZOTERO_LIBRARY_TYPE"] = "users"
os.environ.pop("ZOTERO_COLLECTION_KEY", None)

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest


@pytest.fixture()
def client(tmp_path, monkeypatch):
    """TestClient com storage isolado em tmp (o db.json real fica intacto)."""
    import app.services.storage as storage

    monkeypatch.setattr(storage, "DB_PATH", tmp_path / "db.json")
    from fastapi.testclient import TestClient
    from app.main import app

    with TestClient(app) as c:
        yield c


@pytest.fixture()
def auth():
    return {"Authorization": f"Bearer {os.environ['BACKEND_API_TOKEN']}"}
