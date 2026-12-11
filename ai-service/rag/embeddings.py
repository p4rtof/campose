"""Embedding lewat Gemini API (tidak ada model embedding yang dilatih sendiri)."""
from typing import List

from google.genai import types

from config.settings import settings
from services.gemini_utils import call_with_retry, make_client

BATCH_SIZE = 50


def embed_documents(texts: List[str]) -> List[List[float]]:
    client = make_client()
    vectors: List[List[float]] = []
    for i in range(0, len(texts), BATCH_SIZE):
        batch = texts[i : i + BATCH_SIZE]
        res = call_with_retry(
            lambda b=batch: client.models.embed_content(
                model=settings.gemini_embedding_model,
                contents=b,
                config=types.EmbedContentConfig(task_type="RETRIEVAL_DOCUMENT"),
            )
        )
        vectors.extend(list(e.values) for e in res.embeddings)
    return vectors


def embed_query(text: str) -> List[float]:
    client = make_client()
    res = call_with_retry(
        lambda: client.models.embed_content(
            model=settings.gemini_embedding_model,
            contents=text,
            config=types.EmbedContentConfig(task_type="RETRIEVAL_QUERY"),
        )
    )
    return list(res.embeddings[0].values)
