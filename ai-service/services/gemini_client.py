import json
from pathlib import Path
from typing import Dict, List, Optional

from google.genai import types

from config.settings import BASE_DIR, settings
from services.timeutils import sekarang_wib_teks
from services.gemini_utils import ADMIN_HINT, AIServiceError, call_with_retry, make_client

SYSTEM_PROMPT_PATH = BASE_DIR / "config" / "system_prompt.md"


class GeminiChatClient:
    def __init__(self) -> None:
        self.client = make_client()
        self.system_prompt = Path(SYSTEM_PROMPT_PATH).read_text(encoding="utf-8")

    def generate_reply(
        self,
        user_message: str,
        intent: str,
        rag_chunks: List[Dict],
        db_data: Dict[str, object],
        history: Optional[List[Dict[str, str]]] = None,
        extra_instruction: Optional[str] = None,
    ) -> str:
        context_parts = [
            f"Intent terdeteksi: {intent}",
            f"Waktu saat ini: {sekarang_wib_teks()}. Pakai ini untuk menafsirkan \"hari ini\", \"besok\", atau nama hari "
            "(\"Kamis\" = Kamis terdekat ke depan). Untuk nama hari pada data database, pakai kolom \"hari\"; "
            "jangan menghitung atau menebak nama hari sendiri.",
        ]

        if rag_chunks:
            formatted_docs = "\n\n".join(
                f"[Sumber Dokumen: {c['source']}]\n{c['text']}" for c in rag_chunks
            )
            context_parts.append(f"=== KONTEKS KNOWLEDGE BASE (DOKUMEN RESMI) ===\n{formatted_docs}")

        if db_data:
            formatted_db = json.dumps(db_data, ensure_ascii=False, indent=2, default=str)
            context_parts.append(f"=== DATA AKTUAL DATABASE POSTGRESQL ===\n{formatted_db}")

        if extra_instruction:
            context_parts.append(f"=== INSTRUKSI KHUSUS ===\n{extra_instruction}")

        compiled_context = "\n\n".join(context_parts)

        contents = []
        if history:
            for turn in history[-6:]:
                role = "user" if turn.get("role") == "user" else "model"
                contents.append(
                    types.Content(role=role, parts=[types.Part.from_text(text=turn.get("content", ""))])
                )

        final_user_prompt = f"{compiled_context}\n\n=== PERTANYAAN PENGGUNA ===\n{user_message}"
        contents.append(
            types.Content(role="user", parts=[types.Part.from_text(text=final_user_prompt)])
        )

        response = call_with_retry(
            lambda: self.client.models.generate_content(
                model=settings.gemini_model,
                contents=contents,
                config=types.GenerateContentConfig(
                    system_instruction=self.system_prompt,
                    temperature=0.4,
                    max_output_tokens=700,
                ),
            )
        )

        text = (response.text or "").strip()
        if not text:
            raise AIServiceError(
                "AI_EMPTY_RESPONSE",
                "Maaf, aku belum bisa menjawab pertanyaan itu. Coba tanyakan dengan kalimat lain ya. " + ADMIN_HINT,
                502,
            )
        return text
