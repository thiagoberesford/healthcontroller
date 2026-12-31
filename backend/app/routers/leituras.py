"""Estado das Leituras 2027 — GET/PUT no storage JSON (como o resto do backend)."""
from fastapi import APIRouter

from app.deps import AUTH
from app.models import LeiturasState
from app.services import storage

router = APIRouter(prefix="/api/leituras", dependencies=[AUTH], tags=["leituras"])


@router.get("", response_model=LeiturasState)
def get_leituras() -> LeiturasState:
    return LeiturasState(**storage.load_leituras())


@router.put("", response_model=LeiturasState)
def put_leituras(state: LeiturasState) -> LeiturasState:
    storage.save_leituras(state.model_dump(mode="json"))
    return state
