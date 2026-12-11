# intent_model/ (dikerjakan terpisah)

Folder ini sengaja **dikosongkan**. Isinya dibuat oleh yang mengerjakan model intent,
lalu disambungkan ke `ai-service` lewat kontrak di bawah.

## Yang harus dibuat di folder ini

```
intent_model/
├── __init__.py
├── dataset/
│   └── intents.jsonl      # contoh kalimat user per label intent (train/eval)
├── artifacts/             # model/vectorizer/embedding hasil training (jangan di-commit)
├── train.py               # melatih + mengevaluasi model
└── classifier.py          # inference: predict(text) -> (label, confidence)
```

## Kontrak yang WAJIB dipenuhi

`classifier.py` harus punya class dengan method:

```python
def predict(self, text: str) -> tuple[str, float]:
    """Return (label_intent, confidence 0.0-1.0)."""
```

Contoh kerangka:

```python
# intent_model/classifier.py
from typing import Tuple

class IntentClassifier:
    def __init__(self):
        # load model dari intent_model/artifacts/
        ...

    def predict(self, text: str) -> Tuple[str, float]:
        ...
        return "harga_paket", 0.93
```

## Daftar label intent (harus persis sama dengan `config/intent_routing.json`)

| Label | Sumber data |
|---|---|
| `profil_layanan` | RAG |
| `fasilitas_desain_faq` | RAG |
| `harga_paket` | DB + RAG |
| `cek_jadwal` | DB + RAG |
| `promo_voucher` | DB + RAG |
| `aturan_booking_refund` | RAG |
| `lokasi_operasional` | DB + RAG |
| `kemitraan` | RAG |
| `ulasan_pelanggan` | DB |
| `komplain_eskalasi` | Eskalasi ke admin |
| `out_of_scope` | Ditolak sopan |

Kalau label ditambah/diubah, sesuaikan juga `config/intent_routing.json`.

## Format dataset (`dataset/intents.jsonl`)

Satu baris satu contoh:

```json
{"text": "kak paket photobooth event berapa ya?", "intent": "harga_paket"}
{"text": "tanggal 20 masih kosong gak?", "intent": "cek_jadwal"}
```

Tips: sertakan bahasa gaul/singkatan (misal "kak", "brp", "gmn"), minimal beberapa
puluh contoh per label, dan buat contoh `out_of_scope` yang cukup banyak.

## Cara menyambungkan ke ai-service

**Opsi 1: inject langsung di Python** (`api/routes.py`):

```python
from intent_model.classifier import IntentClassifier

chat_service = ChatService(intent_predictor=IntentClassifier())
```

**Opsi 2: lewat backend.** Backend memanggil intent_model lebih dulu, lalu mengirim
hasilnya di body `POST /api/v1/chat`:

```json
{ "message": "harga paket berapa?", "intent": "harga_paket", "confidence": 0.93 }
```

Jika `intent` dikirim, ai-service memakai nilai itu dan melewati prediktor internal.

## Catatan

- Selama folder ini kosong, ai-service memakai `DummyIntentPredictor` (keyword sederhana) di
  `services/router.py`. Hanya untuk testing, bukan produksi.
- Jika `confidence` < `INTENT_CONFIDENCE_THRESHOLD` (default 0.65), router otomatis
  fallback ke pencarian RAG di seluruh dokumen.
- Hapus `artifacts/` dari git (sudah ada di `.gitignore`).
