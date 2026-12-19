import os
import secrets
from contextlib import asynccontextmanager

from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel

from intent_model.classifier import IntentClassifier


# Mapping label model menjadi format API
INTENT_MAPPING = {
    "booking": "BOOKING",
    "harga_paket": "HARGA_PAKET",
    "info_layanan": "INFO_LAYANAN",
    "kebijakan": "KEBIJAKAN",
    "keluhan": "KELUHAN",
    "kemitraan": "KEMITRAAN",
    "lokasi_operasional": "LOKASI_OPERASIONAL",
    "out_of_domain": "OUT_OF_DOMAIN",
    "pembayaran": "PEMBAYARAN",
    "template_frame": "TEMPLATE_FRAME",
}

MODEL_VERSION = "sgd-logloss-v1"

classifier = None
model_error = None


# Memuat model saat FastAPI dijalankan
@asynccontextmanager
async def lifespan(app: FastAPI):
    global classifier, model_error

    try:
        classifier = IntentClassifier()
        model_error = None
        print("SGD Classifier berhasil dimuat.")
    except Exception as e:
        classifier = None
        model_error = str(e)
        print(f"Gagal memuat SGD Classifier: {e}")

    yield


app = FastAPI(
    title="Campose AI Service",
    version="1.0.0",
    lifespan=lifespan
)


# Format request
class ClassifyRequest(BaseModel):
    text: str


# Pemeriksaan API internal
def verify_internal_key(x_internal_key: str = Header(None)):
    expected_key = os.getenv("INTERNAL_API_KEY")

    if not expected_key:
        raise HTTPException(
            status_code=503,
            detail="Internal API key belum dikonfigurasi."
        )

    if not x_internal_key or not secrets.compare_digest(
        x_internal_key, expected_key
    ):
        raise HTTPException(
            status_code=401,
            detail="Unauthorized."
        )


# Health check
@app.get("/health")
def health():
    return {
        "status": "ok" if classifier is not None else "degraded",
        "modelLoaded": classifier is not None,
        "modelVersion": MODEL_VERSION,
    }


# Klasifikasi intent menggunakan SGD Classifier
@app.post("/classify-intent")
def classify_intent(
    request: ClassifyRequest,
    x_internal_key: str = Header(None)
):
    verify_internal_key(x_internal_key)

    if classifier is None:
        raise HTTPException(
            status_code=503,
            detail="Model SGD Classifier belum tersedia."
        )

    if not request.text.strip():
        raise HTTPException(
            status_code=422,
            detail="Teks tidak boleh kosong."
        )

    try:
        intent, confidence = classifier.predict(request.text)

        api_intent = INTENT_MAPPING.get(intent.lower())

        if api_intent is None:
            raise HTTPException(
                status_code=500,
                detail="Label intent tidak dikenali."
            )

        return {
            "intent": api_intent,
            "confidence": confidence,
            "modelVersion": MODEL_VERSION
        }

    except HTTPException:
        raise

    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Gagal melakukan klasifikasi: {str(e)}"
        )
