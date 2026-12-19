from dataclasses import dataclass
from typing import Optional

WHATSAPP_ADMIN = "+62 821-2477-8747"
WHATSAPP_LINK = "https://wa.me/6282124778747"

# Jaring pengaman: kata kunci yang memicu eskalasi ke admin apa pun label intent-nya.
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

# Untuk intent KEBIJAKAN, pertanyaan seperti "kebijakan refund gimana?" harus dijawab dari
# dokumen, jadi kata kunci refund tidak langsung mengeskalasi.
POLICY_INFO_KEYWORDS = ("refund", "uang kembali", "balikin dp", "kembalikan dp")


@dataclass
class GuardrailDecision:
    action: str  # "allow" | "escalate" | "reject"
    canned_reply: Optional[str] = None
    extra_instruction: Optional[str] = None


def evaluate_guardrails(user_message: str, intent: str) -> GuardrailDecision:
    msg_lower = user_message.lower().strip()

    if intent == "OUT_OF_DOMAIN":
        return GuardrailDecision(
            action="reject",
            canned_reply=(
                "Halo POSERS! 😊 Maaf ya, aku hanya bisa bantu pertanyaan seputar layanan, "
                "paket, jadwal, dan informasi resmi dari Campose. "
                "Ada info photobox atau photobooth event Campose yang mau kamu tanyakan?"
            ),
        )

    keywords = SENSITIVE_ESCALATION_KEYWORDS
    if intent == "KEBIJAKAN":
        keywords = tuple(k for k in keywords if k not in POLICY_INFO_KEYWORDS)

    if intent == "KELUHAN" or any(kw in msg_lower for kw in keywords):
        return GuardrailDecision(
            action="escalate",
            extra_instruction=(
                "PERINGATAN GUARDRAIL: Pengguna menanyakan keluhan, refund, kompensasi, atau negosiasi khusus. "
                "Sampaikan empati/permintaan maaf dengan sopan, JANGAN menjanjikan refund, diskon, atau kompensasi apa pun, "
                f"dan arahkan pengguna menghubungi WhatsApp Admin Campose ({WHATSAPP_ADMIN} / {WHATSAPP_LINK}) "
                "pada jam operasional 09.00-21.00 WIB."
            ),
        )

    if intent == "KEBIJAKAN":
        return GuardrailDecision(
            action="allow",
            extra_instruction=(
                "PERINGATAN GUARDRAIL KEBIJAKAN: Jelaskan aturan sesuai dokumen resmi. Jangan menjanjikan "
                "persetujuan refund, reschedule, atau pengecualian; refund hanya diproses setelah diverifikasi "
                f"admin dan Finance. Untuk kasus pribadi, arahkan ke Admin Campose ({WHATSAPP_ADMIN})."
            ),
        )

    if intent in ("BOOKING", "TANYA_JADWAL"):
        return GuardrailDecision(
            action="allow",
            extra_instruction=(
                "PERINGATAN GUARDRAIL JADWAL: Jika membahas ketersediaan, sampaikan status berdasarkan data database "
                "yang tersedia, namun tegaskan bahwa Campose memiliki 2 unit Photobooth Event dan ketersediaan slot final "
                f"tetap wajib dikonfirmasi oleh Admin Campose ({WHATSAPP_ADMIN}). "
                "Saat ini pemesanan HANYA lewat WhatsApp admin atau Instagram @campose.id; jangan menyebut website "
                "sebagai cara booking."
            ),
        )

    return GuardrailDecision(action="allow")
