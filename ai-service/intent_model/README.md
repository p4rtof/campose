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


## Perbandingan Model

Pada tahap eksperimen awal, dilakukan perbandingan terhadap 10 algoritma machine learning berbasis fitur TF-IDF. Seluruh algoritma menggunakan representasi teks TF-IDF yang sama agar performanya dapat dibandingkan pada data training dan validation yang sama.

Model yang dibandingkan:
1. Logistic Regression
2. Linear SVM
3. Multinomial Naive Bayes
4. Complement Naive Bayes
5. SGD Classifier
6. Random Forest
7. Ridge Classifier
8. Passive Aggressive
9. Perceptron
10. KNN (Cosine Similarity)

Evaluasi pada data validation menggunakan Accuracy, Macro Precision, Macro Recall, dan Macro F1. Berdasarkan hasil yang tercatat, tiga model dengan performa teratas adalah:

| Model | Accuracy (Validation) | Macro F1 (Validation) |
|---|---:|---:|
| SGD Classifier | 85.00% | 84.85% |
| Linear SVM | 84.67% | 84.54% |
| Ridge Classifier | 84.00% | 83.94% |

Hasil pengujian pada test set yang tersedia untuk dua model:

| Model | Accuracy (Test) | Macro F1 (Test) |
|---|---:|---:|
| SGD Classifier | 85.67% | 85.62% |
| Linear SVM | 86.00% | 85.94% |

> Catatan: angka validation di atas hanya mencantumkan tiga model teratas yang hasilnya tersedia. Hasil numerik lengkap untuk seluruh 10 model tidak dicantumkan karena tidak tersedia pada catatan eksperimen yang digunakan. IndoBERT merupakan eksperimen terpisah dan bukan bagian dari daftar 10 algoritma TF-IDF tersebut.

## Sumber Data

Dataset yang digunakan merupakan **data bangkitan (synthetic data)**, bukan data pertanyaan yang dikumpulkan langsung dari pengguna. Data disusun secara artifisial untuk merepresentasikan variasi pertanyaan yang mungkin diterima chatbot Campose pada setiap kelas intent.

Dataset eksperimen awal terdiri dari 2.000 data teks dengan distribusi seimbang, yaitu 200 data untuk masing-masing dari 10 kelas intent. Data dibagi menjadi:
- Training: 1.400 data (70%)
- Validation: 300 data (15%)
- Testing: 300 data (15%)

Data bangkitan digunakan untuk melatih dan mengevaluasi kemampuan model dalam mengenali maksud pesan berdasarkan label intent yang telah ditentukan.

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
