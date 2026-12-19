
import re
import joblib
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "artifacts" / "intent_classifier.joblib"


def preprocess_text(text: str) -> str:
    text = str(text).lower()
    text = re.sub(r"http\S+|www\S+", " ", text)
    text = re.sub(r"@\w+", " ", text)
    text = re.sub(r"[^a-zA-Z0-9\s]", " ", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()


class IntentClassifier:

    def __init__(self):
        if not MODEL_PATH.exists():
            raise FileNotFoundError(
                f"Model tidak ditemukan: {MODEL_PATH}"
            )

        self.model = joblib.load(MODEL_PATH)

    def predict(self, text: str) -> dict:
        if not isinstance(text, str) or not text.strip():
            raise ValueError("Input teks tidak boleh kosong")

        processed_text = preprocess_text(text)

        probabilities = self.model.predict_proba(
            [processed_text]
        )[0]

        index = probabilities.argmax()

        return {
            "intent": str(self.model.classes_[index]),
            "confidence": float(probabilities[index])
        }
