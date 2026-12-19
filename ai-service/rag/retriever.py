import logging
from typing import Dict, List, Optional

from config.settings import settings
from rag.embeddings import embed_query
from rag.store import get_collection

logger = logging.getLogger("campose.rag")


class RAGRetriever:
    def __init__(self) -> None:
        self._collection = get_collection()

    def reload(self) -> int:
        """Ambil ulang koleksi (dipanggil setelah reindex) dan kembalikan jumlah chunk."""
        self._collection = get_collection()
        return self._collection.count()

    def count(self) -> int:
        return self._collection.count()

    def _query(self, q_vec: List[float], k: int, allowed_files: Optional[List[str]]) -> List[Dict]:
        res = None
        if allowed_files:
            res = self._collection.query(
                query_embeddings=[q_vec],
                n_results=k,
                where={"source": {"$in": allowed_files}},
                include=["documents", "metadatas", "distances"],
            )
        if not res or not res["ids"] or not res["ids"][0]:
            # tanpa filter, atau file yang diminta tidak ada di index -> cari di semua dokumen
            res = self._collection.query(
                query_embeddings=[q_vec],
                n_results=k,
                include=["documents", "metadatas", "distances"],
            )

        results: List[Dict] = []
        for cid, doc, meta, dist in zip(
            res["ids"][0], res["documents"][0], res["metadatas"][0], res["distances"][0]
        ):
            results.append(
                {
                    "id": cid,
                    "source": meta.get("source", ""),
                    "text": doc,
                    "score": round(1.0 - float(dist), 4),  # cosine similarity
                }
            )
        return results

    def search(
        self,
        query: str,
        allowed_files: Optional[List[str]] = None,
        top_k: Optional[int] = None,
        extra_global_k: int = 0,
    ) -> List[Dict]:
        """Cari potongan dokumen paling relevan.

        allowed_files   : batasi ke file milik intent (None = semua dokumen).
        extra_global_k  : tambahan potongan terbaik dari SEMUA dokumen, di luar filter intent.
                          Menjadi jaring pengaman kalau label intent meleset (embedding query dipakai bersama,
                          jadi tidak ada panggilan API tambahan).
        """
        total = self._collection.count()
        if total == 0:
            logger.warning("Index RAG kosong. Jalankan: python -m rag.ingest")
            return []

        k = min(top_k or settings.rag_top_k, total)
        q_vec = embed_query(query)

        results = self._query(q_vec, k, allowed_files)

        if allowed_files and extra_global_k > 0:
            seen = {c["id"] for c in results}
            pool = self._query(q_vec, min(extra_global_k + len(results), total), None)
            extras = [c for c in pool if c["id"] not in seen][:extra_global_k]
            results.extend(extras)

        return results
