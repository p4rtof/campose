"""Membangun index RAG (ChromaDB) dari semua file .md di folder knowledge_base/.

Jalankan: python -m rag.ingest
"""
from typing import Dict, List

from config.settings import BASE_DIR, settings
from rag.embeddings import embed_documents
from rag.store import get_collection

KNOWLEDGE_DIR = BASE_DIR / "knowledge_base"


def chunk_markdown(text: str, source_file: str, chunk_size: int, overlap: int) -> List[Dict]:
    """Memecah dokumen Markdown berdasarkan heading level 2, lalu panjang karakter dengan overlap."""
    sections = text.split("\n## ")
    raw_blocks = []
    for idx, sec in enumerate(sections):
        block = sec if idx == 0 else f"## {sec}"
        block = block.strip()
        if block:
            raw_blocks.append(block)

    chunks: List[Dict] = []
    chunk_idx = 0
    for block in raw_blocks:
        if len(block) <= chunk_size:
            chunks.append({"id": f"{source_file}::chunk_{chunk_idx}", "source": source_file, "text": block})
            chunk_idx += 1
            continue

        start = 0
        while start < len(block):
            end = start + chunk_size
            piece = block[start:end].strip()
            if piece:
                chunks.append({"id": f"{source_file}::chunk_{chunk_idx}", "source": source_file, "text": piece})
                chunk_idx += 1
            if end >= len(block):
                break
            start = max(0, end - overlap)
    return chunks


def build_index() -> int:
    all_chunks: List[Dict] = []
    for md_path in sorted(KNOWLEDGE_DIR.glob("*.md")):
        content = md_path.read_text(encoding="utf-8")
        all_chunks.extend(
            chunk_markdown(
                text=content,
                source_file=md_path.name,
                chunk_size=settings.rag_chunk_size,
                overlap=settings.rag_chunk_overlap,
            )
        )

    if not all_chunks:
        raise RuntimeError(f"Tidak ada file .md ditemukan di {KNOWLEDGE_DIR}")

    texts = [c["text"] for c in all_chunks]
    # Embed dulu sebelum koleksi lama dihapus, supaya index lama aman kalau API gagal.
    embeddings = embed_documents(texts)

    collection = get_collection(reset=True)
    collection.add(
        ids=[c["id"] for c in all_chunks],
        documents=texts,
        embeddings=embeddings,
        metadatas=[{"source": c["source"]} for c in all_chunks],
    )
    return len(all_chunks)


if __name__ == "__main__":
    total = build_index()
    print(f"Berhasil mengindeks {total} chunks ke ChromaDB ({settings.vector_store_dir})")
