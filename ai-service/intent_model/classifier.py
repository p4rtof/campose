
import torch
from pathlib import Path
from transformers import AutoTokenizer, AutoModelForSequenceClassification


class IntentClassifier:
    def __init__(self, model_dir=None):
        # Model Hugging Face sebagai default
        if model_dir is None:
            model_dir = "andhias/campose-indobert-intent-classification"

        self.device = torch.device(
            "cuda" if torch.cuda.is_available() else "cpu"
        )

        # Load tokenizer
        self.tokenizer = AutoTokenizer.from_pretrained(model_dir)

        # Load model
        self.model = AutoModelForSequenceClassification.from_pretrained(
            model_dir
        ).to(self.device)

        self.model.eval()

        # Ambil mapping label dari konfigurasi model
        self.id2label = {
            int(k): v
            for k, v in self.model.config.id2label.items()
        }

        # Pastikan mapping label bukan label default
        if not self.id2label or all(
            label.startswith("LABEL_")
            for label in self.id2label.values()
        ):
            raise ValueError(
                "Mapping intent belum tersedia. "
                "Periksa id2label pada config model."
            )

    def predict(self, text: str) -> tuple[str, float]:
        inputs = self.tokenizer(
            text,
            return_tensors="pt",
            truncation=True,
            padding=True,
            max_length=64
        ).to(self.device)

        with torch.no_grad():
            logits = self.model(**inputs).logits
            probs = torch.softmax(logits, dim=1)

        confidence, prediction = probs.max(dim=1)

        intent = self.id2label[prediction.item()]

        return intent, float(confidence.item())
