"""Dependências de autenticação partilhadas (main + routers)."""
from fastapi import Depends, Header, HTTPException

from app import config


def require_token(authorization: str | None = Header(default=None)):
    """Bearer token partilhado com o frontend. Sem token configurado, recusa tudo."""
    if not config.API_TOKEN or authorization != f"Bearer {config.API_TOKEN}":
        raise HTTPException(401, "não autorizado")


AUTH = Depends(require_token)
