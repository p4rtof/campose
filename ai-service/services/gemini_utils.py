"""Helper bersama untuk semua pemanggilan Gemini: client ber-timeout, retry, dan
penerjemahan error menjadi pesan yang jelas untuk pengguna."""
import logging
import time
from typing import Callable, Iterator, Set, TypeVar

from google import genai
from google.genai import errors as genai_errors
from google.genai import types

from config.settings import settings

logger = logging.getLogger("campose.gemini")

T = TypeVar("T")

ADMIN_HINT = "Kamu juga bisa langsung hubungi admin Campose di WhatsApp +62 821-2477-8747."

# Versi google-genai yang baru memakai library HTTP sendiri (mis. "httpx2"), jadi
# kelas error dikenali lewat NAMA, bukan lewat import httpx.
TIMEOUT_NAMES = {"TimeoutException", "ReadTimeout", "ConnectTimeout", "WriteTimeout", "PoolTimeout", "TimeoutError"}
NETWORK_NAMES = {
    "ConnectError", "NetworkError", "ReadError", "WriteError", "CloseError",
    "ProxyError", "RemoteProtocolError", "ConnectionError", "gaierror",
}


class AIServiceError(Exception):
    """Error layanan AI yang aman ditampilkan ke pengguna."""

    def __init__(self, code: str, message: str, status_code: int = 503) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


def make_client() -> genai.Client:
    if not settings.gemini_api_key:
        raise AIServiceError(
            "AI_NOT_CONFIGURED",
            "Layanan chatbot belum siap digunakan. Silakan coba lagi nanti. " + ADMIN_HINT,
            503,
        )
    return genai.Client(
        api_key=settings.gemini_api_key,
        http_options=types.HttpOptions(timeout=int(settings.gemini_timeout_seconds * 1000)),
    )


def _chain(exc: BaseException) -> Iterator[BaseException]:
    """exc beserta penyebabnya (maksimal 4 tingkat)."""
    current = exc
    for _ in range(4):
        if current is None:
            return
        yield current
        current = current.__cause__ or current.__context__


def _names(exc: BaseException) -> Set[str]:
    names: Set[str] = set()
    for e in _chain(exc):
        names.update(c.__name__ for c in type(e).__mro__)
    return names


def _is_timeout(exc: BaseException) -> bool:
    return bool(_names(exc) & TIMEOUT_NAMES)


def _is_network_error(exc: BaseException) -> bool:
    return bool(_names(exc) & NETWORK_NAMES) or any(isinstance(e, OSError) for e in _chain(exc))


def _is_retryable(exc: Exception) -> bool:
    if isinstance(exc, genai_errors.APIError):
        return getattr(exc, "code", None) in (429, 500, 502, 503, 504)
    return _is_timeout(exc) or _is_network_error(exc)


def translate_exception(exc: Exception) -> AIServiceError:
    if isinstance(exc, AIServiceError):
        return exc

    if not isinstance(exc, genai_errors.APIError):
        if _is_timeout(exc):
            return AIServiceError(
                "AI_TIMEOUT",
                "Maaf, balasan bot sedang lambat. Coba kirim ulang pesanmu sebentar lagi ya. " + ADMIN_HINT,
                504,
            )
        if _is_network_error(exc):
            logger.error(
                "Tidak bisa terhubung ke Gemini (%s). Cek koneksi internet, DNS, VPN, atau proxy di server.", exc
            )
            return AIServiceError(
                "AI_NETWORK_ERROR",
                "Maaf, bot sedang tidak bisa terhubung ke layanan AI. Coba lagi sebentar lagi ya. " + ADMIN_HINT,
                503,
            )

    if isinstance(exc, genai_errors.APIError):
        code = getattr(exc, "code", None)
        if code == 429:
            return AIServiceError(
                "AI_QUOTA_EXCEEDED",
                "Maaf, bot sedang melayani terlalu banyak pertanyaan. Coba lagi beberapa saat lagi ya. " + ADMIN_HINT,
                429,
            )
        if code in (401, 403):
            logger.error("Gemini menolak kredensial (HTTP %s): cek GEMINI_API_KEY", code)
            return AIServiceError(
                "AI_NOT_CONFIGURED",
                "Layanan chatbot sedang bermasalah. Silakan coba lagi nanti. " + ADMIN_HINT,
                503,
            )
        if code in (500, 502, 503, 504):
            return AIServiceError(
                "AI_UNAVAILABLE",
                "Maaf, layanan AI sedang tidak tersedia sementara. Coba lagi sebentar lagi ya. " + ADMIN_HINT,
                503,
            )
        logger.error("Gemini API error tak terduga (HTTP %s): %s", code, exc)
        return AIServiceError(
            "AI_UNKNOWN_ERROR",
            "Maaf, terjadi kendala saat memproses pesanmu. " + ADMIN_HINT,
            502,
        )

    logger.exception("Kegagalan tak terduga saat memanggil Gemini: %s", exc)
    return AIServiceError(
        "AI_UNKNOWN_ERROR",
        "Maaf, terjadi kendala saat memproses pesanmu. " + ADMIN_HINT,
        502,
    )


def call_with_retry(fn: Callable[[], T]) -> T:
    """Jalankan fn; ulangi untuk timeout/jaringan/429/5xx; error akhir diterjemahkan ke AIServiceError."""
    attempts = max(0, settings.gemini_max_retries) + 1
    for attempt in range(attempts):
        try:
            return fn()
        except Exception as exc:  # noqa: BLE001
            if isinstance(exc, AIServiceError):
                raise
            if attempt < attempts - 1 and _is_retryable(exc):
                delay = 1.5 * (2 ** attempt)
                logger.warning("Panggilan Gemini gagal (%s), retry dalam %.1f detik", exc, delay)
                time.sleep(delay)
                continue
            raise translate_exception(exc) from exc
    raise AIServiceError("AI_UNKNOWN_ERROR", "Maaf, terjadi kendala saat memproses pesanmu.", 502)
