import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from api.routes import router
from services.gemini_utils import AIServiceError

logger = logging.getLogger("campose.api")

app = FastAPI(
    title="Campose AI Service",
    description="Intent-Routed RAG + PostgreSQL + Gemini API Chatbot Service untuk Campose",
    version="1.1.0",
)

# Perketat allow_origins di production (cukup domain/backend Campose).
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _error(status_code: int, code: str, message: str, **extra) -> JSONResponse:
    body = {"error": {"code": code, "message": message, **extra}}
    return JSONResponse(status_code=status_code, content=body)


@app.exception_handler(AIServiceError)
async def ai_service_error_handler(request: Request, exc: AIServiceError) -> JSONResponse:
    return _error(exc.status_code, exc.code, exc.message)


@app.exception_handler(RequestValidationError)
async def validation_error_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    details = [{"field": ".".join(str(p) for p in e["loc"]), "msg": e["msg"]} for e in exc.errors()]
    return _error(
        422,
        "INVALID_INPUT",
        "Input tidak valid. Pastikan 'message' terisi (maksimal 1000 karakter).",
        details=details,
    )


@app.exception_handler(Exception)
async def unhandled_error_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.exception("Error tak terduga: %s", exc)
    return _error(
        500,
        "INTERNAL_ERROR",
        "Maaf, terjadi kendala pada layanan. Silakan coba lagi nanti.",
    )


app.include_router(router, prefix="/api/v1")


@app.get("/")
def root():
    return {"message": "Campose AI Service is running"}
