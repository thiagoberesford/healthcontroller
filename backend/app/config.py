import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

GARMIN_EMAIL = os.getenv("GARMIN_EMAIL", "")
GARMIN_PASSWORD = os.getenv("GARMIN_PASSWORD", "")
GARMIN_DOMAIN = os.getenv("GARMIN_DOMAIN", "garmin.com")

GARMIN_TOKEN_DIR = Path.home() / ".garminconnect"
GARMIN_TOKEN_DIR.mkdir(exist_ok=True)
os.chmod(GARMIN_TOKEN_DIR, 0o700)  # tokens OAuth do Garmin cá dentro

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
DATA_DIR.mkdir(exist_ok=True)
os.chmod(DATA_DIR, 0o700)  # dados de saúde em disco: só o dono
DB_PATH = DATA_DIR / "db.json"

# Token partilhado com o frontend (VITE_API_TOKEN no frontend/.env) — sem ele
# a API recusa todos os pedidos (fail-closed). Gerar com: openssl rand -hex 32
API_TOKEN = os.getenv("BACKEND_API_TOKEN", "")

# Origens permitidas no CORS (separadas por vírgula)
ALLOWED_ORIGINS = [
    o.strip()
    for o in os.getenv(
        "BACKEND_ALLOWED_ORIGINS",
        "http://localhost:5173,https://thiagoberesford.github.io",
    ).split(",")
    if o.strip()
]
