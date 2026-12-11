from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BASE_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    gemini_embedding_model: str = "gemini-embedding-001"
    gemini_timeout_seconds: float = 20
    gemini_max_retries: int = 1

    database_url: str = "postgresql+psycopg://postgres:postgres@localhost:5432/campose_db"

    intent_confidence_threshold: float = 0.65
    intent_model_repo: str = ""   # kosong = pakai default di intent_model/classifier.py
    hf_token: str = ""            # hanya perlu jika repo Hugging Face private

    rag_top_k: int = 4
    rag_chunk_size: int = 900
    rag_chunk_overlap: int = 150
    vector_store_dir: str = str(BASE_DIR / "rag" / "vector_store")
    chroma_collection: str = "campose_kb"

    app_host: str = "0.0.0.0"
    app_port: int = 8001


settings = Settings()
