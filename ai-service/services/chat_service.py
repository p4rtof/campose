import time
from typing import Dict, List, Optional

from config.settings import settings
from rag.retriever import RAGRetriever
from services.gemini_client import GeminiChatClient
from services.guardrails import evaluate_guardrails
from services.router import ContextRouter, DummyIntentPredictor, IntentPredictor


class ChatService:
    def __init__(self, intent_predictor: Optional[IntentPredictor] = None) -> None:
        self.predictor: IntentPredictor = intent_predictor or DummyIntentPredictor()
        self.retriever = RAGRetriever()
        self.router = ContextRouter(self.retriever)
        self._gemini: Optional[GeminiChatClient] = None

    def _get_gemini(self) -> GeminiChatClient:
        if self._gemini is None:
            self._gemini = GeminiChatClient()
        return self._gemini

    def handle_message(
        self,
        message: str,
        history: Optional[List[Dict[str, str]]] = None,
        override_intent: Optional[str] = None,
        override_confidence: Optional[float] = None,
    ) -> Dict:
        start_ts = time.perf_counter()

        if override_intent is not None:
            intent = override_intent
            confidence = override_confidence if override_confidence is not None else 1.0
        else:
            intent, confidence = self.predictor.predict(message)

        intent = intent.strip().upper()

        # Confidence rendah: jangan menolak/mengeskalasi hanya berdasarkan label yang ragu-ragu.
        guard_intent = intent if confidence >= settings.guardrail_confidence_threshold else "FALLBACK"
        decision = evaluate_guardrails(user_message=message, intent=guard_intent)
        if decision.action == "reject" and decision.canned_reply:
            latency_ms = int((time.perf_counter() - start_ts) * 1000)
            return {
                "reply": decision.canned_reply,
                "intent": intent,
                "confidence": round(float(confidence), 4),
                "latencyMs": latency_ms,
                "sources": [],
            }

        route_ctx = self.router.route(user_message=message, intent=intent, confidence=confidence)

        gemini = self._get_gemini()
        reply_text = gemini.generate_reply(
            user_message=message,
            intent=route_ctx.intent,
            rag_chunks=route_ctx.rag_chunks,
            db_data=route_ctx.db_data,
            history=history,
            extra_instruction=decision.extra_instruction,
        )

        latency_ms = int((time.perf_counter() - start_ts) * 1000)
        sources = sorted({c["source"] for c in route_ctx.rag_chunks})
        if route_ctx.db_data:
            sources.extend([f"db:{k}" for k in route_ctx.db_data.keys()])

        return {
            "reply": reply_text,
            "intent": route_ctx.intent,
            "confidence": round(float(confidence), 4),
            "latencyMs": latency_ms,
            "sources": sources,
        }
