"""Akses ChromaDB (vector database) yang disimpan di rag/vector_store/."""
from typing import Optional

import chromadb

from config.settings import settings


def get_client() -> "chromadb.api.ClientAPI":
    return chromadb.PersistentClient(path=settings.vector_store_dir)


def get_collection(client=None, reset: bool = False):
    client = client or get_client()
    if reset:
        try:
            client.delete_collection(settings.chroma_collection)
        except Exception:  # noqa: BLE001  (koleksi belum ada)
            pass
    return client.get_or_create_collection(
        name=settings.chroma_collection,
        metadata={"hnsw:space": "cosine"},
    )
