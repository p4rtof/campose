# Campose Intent Classification

Model klasifikasi intent untuk mengidentifikasi maksud pesan pengguna
pada sistem chatbot Campose.

## Model Architecture

Model menggunakan kombinasi:
- Word-level TF-IDF
- Character-level TF-IDF
- SGD Classifier dengan loss log_loss

## Dataset

Dataset terdiri dari 2.200 data teks dengan 11 kelas intent.
Setiap kelas memiliki 200 data.

Pembagian dataset:
- Training: 1.540 data (70%)
- Validation: 330 data (15%)
- Testing: 330 data (15%)

## Intent Labels

1. booking
2. harga_paket
3. info_layanan
4. kebijakan
5. keluhan
6. kemitraan
7. lokasi_operasional
8. out_of_domain
9. pembayaran
10. tanya_jadwal
11. template_frame

## Evaluation

Final test results:

| Metric | Score |
|---|---:|
| Accuracy | 85.15% |
| Precision (Macro) | 85.33% |
| Recall (Macro) | 85.15% |
| Macro F1 | 85.02% |

## Installation

```bash
pip install -r requirements.txt
```

## Usage

```python
from intent_model.classifier import IntentClassifier

classifier = IntentClassifier()

result = classifier.predict(
    "Saya mau booking photobooth"
)

print(result)
```

Example output:

```python
{
    "intent": "booking",
    "confidence": 0.89
}
```

## Training

Run:

```bash
python train.py
```

The trained model and evaluation artifacts are saved
inside the artifacts directory.

## Project Structure

```text
intent_model/
├── artifacts/
│   ├── intent_classifier.joblib
│   ├── metadata.json
│   └── metrics.json
├── dataset/
│   └── intents.jsonl
├── __init__.py
├── classifier.py
├── train.py
├── requirements.txt
└── README.md
```
