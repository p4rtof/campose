from dataclasses import dataclass
from typing import Optional

WHATSAPP_ADMIN = "+62 821-2477-8747"
WHATSAPP_LINK = "https://wa.me/6282124778747"

SENSITIVE_ESCALATION_KEYWORDS = (
    "refund",
    "uang kembali",
    "balikin dp",
    "kembalikan dp",
    "kompensasi",
    "ganti rugi",
    "rusak",
    "error",
    "macet",
    "komplain",
    "keluhan",
    "kecewa",
    "telat",
    "terlambat",
    "nego harga",
    "diskon khusus",
)


@dataclass
class GuardrailDecision:
    action: str  # "allow" | "escalate" | "reject"
    canned_reply: Optional[str] = None
    extra_instruction: Optional[str] = None


def evaluate_guardrails(user_message: str, intent: str) -> GuardrailDecision:
    msg_lower = user_message.lower().strip()

    if intent == "out_of_scope":
        return GuardrailDecision(
            action="reject",
            canned_reply=(
                "Halo POSERS! 😊 Maaf ya, aku hanya bisa bantu pertanyaan seputar layanan, "
                "paket, jadwal, dan informasi resmi dari Campose. "
                "Ada info photobox atau photobooth event Campose yang mau kamu tanyakan?"
            ),
        )

    if intent == "komplain_eskalasi" or any(kw in msg_lower for kw in SENSITIVE_ESCALATION_KEYWORDS):
        return GuardrailDecision(
            action="escalate",
            extra_instruction=(
                "PERINGATAN GUARDRAIL: Pengguna menanyakan keluhan, refund, kompensasi, atau negosiasi khusus. "
                "Sampaikan empati/permintaan maaf dengan sopan, JANGAN menjanjikan refund, diskon, atau kompensasi apa pun, "
                f"dan arahkan pengguna menghubungi WhatsApp Admin Campose ({WHATSAPP_ADMIN} / {WHATSAPP_LINK}) "
                "pada jam operasional 09.00-21.00 WIB."
            ),
        )

    if intent == "cek_jadwal":
        return GuardrailDecision(
            action="allow",
            extra_instruction=(
                "PERINGATAN GUARDRAIL JADWAL: Sampaikan status jadwal berdasarkan data database yang tersedia, "
                "namun tegaskan bahwa Campose memiliki 2 unit Photobooth Event dan ketersediaan slot final "
                f"tetap wajib dikonfirmasi oleh Admin Campose ({WHATSAPP_ADMIN})."
            ),
        )

    return GuardrailDecision(action="allow")
