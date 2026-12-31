import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

GARMIN_EMAIL = os.getenv("GARMIN_EMAIL", "")
GARMIN_PASSWORD = os.getenv("GARMIN_PASSWORD", "")
GARMIN_DOMAIN = os.getenv("GARMIN_DOMAIN", "garmin.com")
# NOTA: o token OAuth do Garmin (~/.garminconnect) foi removido de propósito —
# arquivo congelado em 04/10/2026 e a biblioteca garminconnect foi retirada
# (GHSA-wjhr-76vg-2hvc: token gravado com 0644; fix exige Python >=3.12).

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
DATA_DIR.mkdir(exist_ok=True)
os.chmod(DATA_DIR, 0o700)  # dados de saúde em disco: só o dono
DB_PATH = DATA_DIR / "db.json"

# Token partilhado com o frontend (VITE_API_TOKEN no frontend/.env) — sem ele
# a API recusa todos os pedidos (fail-closed). Gerar com: openssl rand -hex 32
API_TOKEN = os.getenv("BACKEND_API_TOKEN", "")

# Origens permitidas no CORS (separadas por vírgula) — vêm SEMPRE do ambiente,
# nunca hardcoded: se o repositório for renomeado, a URL do GitHub Pages muda
# e esta lista tem de ser atualizada (ver README / .env.example).
# Variável principal: ALLOWED_ORIGINS (ex.:
#   ALLOWED_ORIGINS=http://localhost:5173,https://<user>.github.io)
# BACKEND_ALLOWED_ORIGINS continua a funcionar como alias legacy.
# Default só de dev (localhost); em produção define sempre a origem do Pages.
ALLOWED_ORIGINS = [
    o.strip()
    for o in os.getenv(
        "ALLOWED_ORIGINS",
        os.getenv(
            "BACKEND_ALLOWED_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173",
        ),
    ).split(",")
    if o.strip()
]

# Zotero (segredos só no servidor — o Vite só expõe VITE_*, por isso nenhuma
# destas variáveis pode existir no frontend). Criar a key em
# https://zotero.org/settings/keys/new (permissão de biblioteca; escrita só
# se quiseres o sync bidirecional para o Zotero).
ZOTERO_API_KEY = os.getenv("ZOTERO_API_KEY", "")
ZOTERO_USER_ID = os.getenv("ZOTERO_USER_ID", "")
ZOTERO_LIBRARY_TYPE = os.getenv("ZOTERO_LIBRARY_TYPE", "users")  # users | groups
ZOTERO_COLLECTION_KEY = os.getenv("ZOTERO_COLLECTION_KEY", "")  # opcional
ZOTERO_BASE_URL = os.getenv("ZOTERO_BASE_URL", "https://api.zotero.org")
