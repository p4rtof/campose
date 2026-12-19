import logging
from typing import Dict, List, Optional

from fastapi import APIRouter
from pydantic import BaseModel, Field, field_validator

from rag.ingest import build_index
from services.chat_service import ChatService
from services.router import DummyIntentPredictor

logger = logging.getLogger("campose.api")

router = APIRouter()


class _PredictorAdapter:
    """Menyeragamkan keluaran model intent menjadi (label: str, confidence: float)."""

    def __init__(self, inner) -> None:
        self.inner = inner

    def predict(self, text: str):
        result = self.inner.predict(text)
        if isinstance(result, dict):
            return str(result["intent"]), float(result["confidence"])
        label, confidence = result
        return str(label), float(confidence)


def _build_predictor():
    try:
        from intent_model.classifier import IntentClassifier

        return _PredictorAdapter(IntentClassifier())
    except Exception as exc:  # noqa: BLE001
        logger.error(
            "Model intent gagal dimuat, memakai DummyIntentPredictor (keyword). Penyebab: %s", exc
        )
        return DummyIntentPredictor()


chat_service = ChatService(intent_predictor=_build_predictor())


class HistoryTurn(BaseModel):
    role: str = Field(..., pattern="^(user|assistant)$", description="'user' atau 'assistant'")
    content: str = Field(..., max_length=2000)


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=1000)
    sessionId: Optional[str] = Field(default=None, max_length=100)
    history: Optional[List[HistoryTurn]] = Field(default=None, max_length=20)
    # Opsional: jika backend memanggil intent_model lebih dulu lalu mengirim hasilnya ke ai-service
    intent: Optional[str] = Field(default=None, max_length=50)
    confidence: Optional[float] = Field(default=None, ge=0.0, le=1.0)

    @field_validator("message")
    @classmethod
    def message_not_blank(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("message tidak boleh kosong")
        return v


class ChatResponse(BaseModel):
    reply: str
    intent: str
    confidence: float
    latencyMs: int
    sources: List[str]


@router.get("/health")
def health_check() -> Dict[str, object]:
    return {
        "status": "ok",
        "service": "campose-ai-service",
        "rag_chunks": chat_service.retriever.count(),
        "intent_predictor": type(getattr(chat_service.predictor, "inner", chat_service.predictor)).__name__,
    }


@router.post("/chat", response_model=ChatResponse)
def chat_endpoint(payload: ChatRequest) -> ChatResponse:
    hist = [t.model_dump() for t in payload.history] if payload.history else None
    result = chat_service.handle_message(
        message=payload.message,
        history=hist,
        override_intent=payload.intent,
        override_confidence=payload.confidence,
    )
    return ChatResponse(**result)


@router.post("/rag/reindex")
def reindex_rag() -> Dict[str, object]:
    total_chunks = build_index()
    loaded = chat_service.retriever.reload()
    return {"status": "ok", "indexed_chunks": total_chunks, "loaded_chunks": loaded}
