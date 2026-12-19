# Campose AI Service

Chatbot Campose: **intent-routed RAG + PostgreSQL + Gemini API** (FastAPI).

Alur satu pesan:

1. Klasifikasi intent menggunakan SGD Classifier (loss="log_loss"),
   dengan DummyIntentPredictor sebagai fallback jika model gagal dimuat.
2. Guardrail (tolak topik di luar Campose, eskalasi keluhan/refund ke admin)
3. Routing berdasarkan `config/intent_routing.json`: RAG (dokumen .md), DB (PostgreSQL), atau keduanya
4. Gemini API menyusun jawaban dengan gaya bahasa Campose ("POSERS!")

## Struktur

```
ai-service/
├── config/            settings, system prompt, intent routing
├── knowledge_base/    dokumen statis .md untuk RAG
├── intent_model/      model klasifikasi intent berbasis SGD Classifier
├── rag/               ingest (chunk + embedding), retriever, ChromaDB (vector_store/)
├── db/                koneksi dan query read-only PostgreSQL
├── services/          router, guardrails, gemini_client, gemini_utils (retry + error), chat_service
├── api/               FastAPI (main.py, routes.py)
└── scripts/           test_chat_cli.py
```

## Cara menjalankan

```bash
python -m venv .venv && source .venv/bin/activate    # Windows: .venv\Scripts\activate
pip install -r requirements.txt

python -m rag.ingest                                   # bangun index RAG
uvicorn api.main:app --host 0.0.0.0 --port 8001 --reload
python -m scripts.test_chat_cli                        # uji lewat terminal
```

## Endpoint

| Method | Path | Fungsi |
|---|---|---|
| GET | `/api/v1/health` | cek service |
| POST | `/api/v1/chat` | kirim pesan user |
| POST | `/api/v1/rag/reindex` | bangun ulang index RAG setelah edit `knowledge_base/` |

Contoh request `/api/v1/chat`:

```json
{
  "message": "paket photobooth event berapa?",
  "sessionId": "abc123",
  "history": [
    {
      "role": "user",
      "content": "halo"
    },
    {
      "role": "assistant",
      "content": "Halo POSERS!"
    }
  ],
  "intent": null,
  "confidence": null
}
```

Batas input: `message` 1-1000 karakter, `history` maksimal 20 giliran, `confidence` 0-1.

Response sukses: `reply`, `intent`, `confidence`, `latencyMs`, `sources`. Field `intent`, `confidence`, dan `latencyMs`
cocok dengan kolom di tabel `ChatMessage`, jadi backend tinggal menyimpannya.

## Format error

Semua error memakai bentuk yang sama:

```json
{ "error": { "code": "AI_QUOTA_EXCEEDED", "message": "Maaf, bot sedang melayani terlalu banyak pertanyaan..." } }
```

`message` aman ditampilkan langsung ke pengguna.

| HTTP | code | Kapan |
|---|---|---|
| 422 | `INVALID_INPUT` | input tidak valid (kosong, terlalu panjang, role salah); ada field `details` |
| 429 | `AI_QUOTA_EXCEEDED` | kuota Gemini habis / terlalu banyak request |
| 504 | `AI_TIMEOUT` | Gemini lebih lambat dari `GEMINI_TIMEOUT_SECONDS` (setelah retry) |
| 503 | `AI_UNAVAILABLE` | Gemini sedang down |
| 503 | `AI_NOT_CONFIGURED` | `GEMINI_API_KEY` kosong atau ditolak |
| 502 | `AI_EMPTY_RESPONSE` / `AI_UNKNOWN_ERROR` | Gemini tidak mengembalikan jawaban / error tak terduga |
| 500 | `INTERNAL_ERROR` | error lain di server |

Timeout, 429, dan 5xx dari Gemini di-retry otomatis (`GEMINI_MAX_RETRIES`, default 1) sebelum error dikembalikan.
Sesuaikan kode ini dengan kontrak API yang sudah disepakati dengan tim Full-stack.

## Catatan penting

- **Intent classifier:** menggunakan SGD Classifier dengan
  `loss="log_loss"` untuk klasifikasi intent. Model dimuat
  melalui `intent_model/classifier.py`. Jika model gagal dimuat,
  sistem menggunakan `DummyIntentPredictor` sebagai fallback.
- **Sumber kebenaran:** harga, add-on, jadwal, voucher, dan review diambil dari PostgreSQL (`db/queries.py`);
  aturan, SOP, FAQ, dan profil dari dokumen di `knowledge_base/`. Jangan menaruh harga atau promo di dokumen .md.
- **Nama tabel/kolom** di `db/queries.py` mengikuti skema Prisma (`Package`, `Addon`, `Availability`, `Booking`,
  `Voucher`, `Review`, `Setting`). Cocokkan dengan skema asli, terutama nilai enum `BookingStatus`.
- **Tabel `Setting`:** key yang diambil dibatasi di `get_public_settings()`; sesuaikan dengan key yang kamu punya.
- **Keamanan:** pakai user PostgreSQL read-only, dan perketat `allow_origins` di `api/main.py`.
- **Vector database:** ChromaDB (disimpan di `rag/vector_store/`). Embedding memakai Gemini API; tidak ada model
  embedding yang dilatih sendiri.
- **Model Gemini:** `GEMINI_MODEL` dan `GEMINI_EMBEDDING_MODEL` bisa diganti lewat `.env`. Jika mengganti
  model embedding, jalankan ulang `python -m rag.ingest`.
- **Cek index:** `GET /api/v1/health` menampilkan `rag_chunks`; jika 0, jalankan `python -m rag.ingest`.
