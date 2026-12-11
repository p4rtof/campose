# intent_model/

Klasifikasi intent pertanyaan pelanggan Campose (IndoBERT, `indobenchmark/indobert-base-p1`).

## Isi folder

```
intent_model/
├── __init__.py
├── classifier.py        # inference: IntentClassifier().predict(text) -> (label, confidence)
├── train.py             # training + evaluasi (val dan test)
├── dataset/
│   └── intents.jsonl    # data latih
└── artifacts/           # hasil training (tidak di-commit; model disimpan di Hugging Face)
```

## Label intent (10 kelas)

| Label | Diarahkan ke |
|---|---|
| `BOOKING` | database (jadwal) + dokumen booking |
| `HARGA_PAKET` | database (paket, add-on, voucher) + dokumen |
| `INFO_LAYANAN` | dokumen profil dan fasilitas |
| `KEBIJAKAN` | dokumen kebijakan (refund, reschedule, dll.) |
| `KELUHAN` | eskalasi ke admin WhatsApp |
| `KEMITRAAN` | dokumen kemitraan |
| `LOKASI_OPERASIONAL` | database (setting) + dokumen lokasi |
| `OUT_OF_DOMAIN` | ditolak dengan sopan |
| `PEMBAYARAN` | dokumen pembayaran |
| `TEMPLATE_FRAME` | dokumen template dan desain |

Pemetaan ada di `config/intent_routing.json`. Jika label berubah, ubah kunci di file itu dan
tiga label yang dipakai langsung di `services/guardrails.py` (`OUT_OF_DOMAIN`, `KELUHAN`, `KEBIJAKAN`, `BOOKING`).

## Format dataset (`dataset/intents.jsonl`)

Satu baris satu contoh, wajib ada `split` (`train` / `validation` / `test`):

```json
{"text": "kak paket photobooth event berapa?", "intent": "HARGA_PAKET", "split": "train"}
```

Semua label yang ada di validation/test harus ada juga di train.

## Training

Dari folder `ai-service/` (butuh `scikit-learn` untuk metrik, selain torch dan transformers):

```bash
pip install scikit-learn
python -m intent_model.train
```

Hasil model dan tokenizer ada di `artifacts/` lalu di-upload ke Hugging Face Hub.

## Dipakai di ai-service

- `api/routes.py` memuat `IntentClassifier` saat server start. Repo Hugging Face default ada di `classifier.py`;
  bisa diganti lewat `INTENT_MODEL_REPO` di `.env`.
- Jika repo private, isi `HF_TOKEN` (token tipe Read) di `.env`.
- Jika model gagal dimuat, service memakai prediktor keyword sementara dan menulis pesan error di log.
  `GET /api/v1/health` menampilkan `intent_predictor` yang sedang aktif.
- Confidence di bawah `INTENT_CONFIDENCE_THRESHOLD` (default 0.65) otomatis jatuh ke fallback RAG.
