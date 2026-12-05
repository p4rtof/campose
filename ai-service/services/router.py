import json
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
    """Placeholder berbasis keyword sampai intent_model asli terpasang."""

    def predict(self, text: str) -> Tuple[str, float]:
        q = text.lower()

        def has(*words: str) -> bool:
            return any(w in q for w in words)

        if has("harga", "paket", "biaya", "tarif", "add-on", "addon"):
            return "harga_paket", 0.90
        if has("jadwal", "tanggal", "kosong", "tersedia", "available", "slot"):
            return "cek_jadwal", 0.88
        if has("promo", "voucher", "diskon", "referral", "locket"):
            return "promo_voucher", 0.88
        if has("booking", "pesan", "dp", "bayar", "refund", "batal", "reschedule"):
            return "aturan_booking_refund", 0.85
        if has("lokasi", "alamat", "parkir", "jam buka", "operasional", "kontak", "wa"):
            return "lokasi_operasional", 0.85
        if has("kerja sama", "mitra", "partnership", "sponsor", "campus", "eo"):
            return "kemitraan", 0.85
        if has("komplain", "keluhan", "rusak", "error", "kecewa"):
            return "komplain_eskalasi", 0.90
        if has("ulasan", "review", "testimoni"):
            return "ulasan_pelanggan", 0.85
        if has("fasilitas", "frame", "template", "desain", "background", "faq"):
            return "fasilitas_desain_faq", 0.80
        return "profil_layanan", 0.75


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

        source_mode = cfg.get("source", "rag")
        rag_chunks: List[Dict] = []
        db_data: Dict[str, object] = {}

        if source_mode in ("rag", "db_and_rag", "escalate"):
            allowed_files = cfg.get("rag_files")
            rag_chunks = self.retriever.search(query=user_message, allowed_files=allowed_files)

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
