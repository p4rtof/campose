import json
import re
from dataclasses import dataclass
from typing import Dict, List, Protocol, Tuple

from config.settings import settings, BASE_DIR
from db.queries import run_named_queries
from rag.retriever import RAGRetriever

ROUTING_CONFIG_PATH = BASE_DIR / "config" / "intent_routing.json"


class IntentPredictor(Protocol):
    """Kontrak untuk modul intent_model yang dikerjakan terpisah.

    Implementasi harus punya method predict(text) -> (label_intent, confidence 0..1).
    """

    def predict(self, text: str) -> Tuple[str, float]: ...


class DummyIntentPredictor:
    """Cadangan berbasis keyword jika model intent gagal dimuat. Label sama dengan model asli."""

    RULES = (
        ("KELUHAN", ("komplain", "keluhan", "rusak", "error", "kecewa", "burem"), 0.90),
        ("PEMBAYARAN", ("dp", "bayar", "qris", "gopay", "transfer", "lunas"), 0.85),
        ("KEBIJAKAN", ("refund", "batal", "reschedule", "kebijakan", "aturan", "syarat"), 0.85),
        ("HARGA_PAKET", ("harga", "paket", "biaya", "tarif", "add-on", "addon", "promo", "voucher", "diskon"), 0.90),
        ("TANYA_JADWAL", ("jadwal", "tanggal", "kosong", "tersedia", "slot", "available"), 0.88),
        ("BOOKING", ("booking", "pesan", "reservasi"), 0.88),
        ("LOKASI_OPERASIONAL", ("lokasi", "alamat", "parkir", "jam buka", "operasional", "kontak"), 0.85),
        ("KEMITRAAN", ("kerja sama", "mitra", "partnership", "sponsor", "kampus", "eo"), 0.85),
        ("TEMPLATE_FRAME", ("template", "frame", "background", "desain", "tirai"), 0.85),
    )

    def predict(self, text: str) -> Tuple[str, float]:
        q = text.lower()
        for label, words, conf in self.RULES:
            if any(re.search(r"\b" + re.escape(w), q) for w in words):
                return label, conf
        return "INFO_LAYANAN", 0.70


@dataclass
class RouteContext:
    intent: str
    confidence: float
    source_mode: str
    rag_chunks: List[Dict]
    db_data: Dict[str, object]


class ContextRouter:
    def __init__(self, retriever: RAGRetriever) -> None:
        self.retriever = retriever
        raw = json.loads(ROUTING_CONFIG_PATH.read_text(encoding="utf-8"))
        self.intent_map: Dict[str, Dict] = raw.get("intents", {})
        self.fallback_cfg: Dict = raw.get("fallback", {"source": "rag"})

    def route(self, user_message: str, intent: str, confidence: float) -> RouteContext:
        if confidence < settings.intent_confidence_threshold or intent not in self.intent_map:
            cfg = self.fallback_cfg
            effective_intent = intent if intent in self.intent_map else "fallback"
        else:
            cfg = self.intent_map[intent]
            effective_intent = intent
            if cfg.get("source") == "reject":
                # Sampai di sini berarti guardrail tidak menolak (confidence di bawah threshold guardrail).
                # Jangan kirim Gemini tanpa konteks: cari di seluruh dokumen.
                cfg = self.fallback_cfg
                effective_intent = "fallback"

        source_mode = cfg.get("source", "rag")
        rag_chunks: List[Dict] = []
        db_data: Dict[str, object] = {}

        if source_mode in ("rag", "db_and_rag", "escalate"):
            allowed_files = cfg.get("rag_files")
            rag_chunks = self.retriever.search(
                query=user_message,
                allowed_files=allowed_files,
                extra_global_k=settings.rag_global_extra_k if allowed_files else 0,
            )

        if source_mode in ("db", "db_and_rag"):
            query_names = cfg.get("db_queries", [])
            db_data = run_named_queries(query_names)

        return RouteContext(
            intent=effective_intent,
            confidence=confidence,
            source_mode=source_mode,
            rag_chunks=rag_chunks,
            db_data=db_data,
        )
