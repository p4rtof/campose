
import os
import torch

from transformers import (
    AutoTokenizer,
    AutoModelForSequenceClassification
)


class IntentClassifier:
    def __init__(self, model_dir=None):

        # Model dari Hugging Face
        if model_dir is None:
            model_dir = "andhias/campose-indobert-intent-classification"

        self.device = torch.device(
            "cuda" if torch.cuda.is_available() else "cpu"
        )

        # Token Hugging Face diambil dari environment variable
        hf_token = os.getenv("HF_TOKEN") or None

        # Load tokenizer
        self.tokenizer = AutoTokenizer.from_pretrained(
            model_dir,
            token=hf_token
        )

        # Load model
        self.model = AutoModelForSequenceClassification.from_pretrained(
            model_dir,
            token=hf_token
        ).to(self.device)

        self.model.eval()

        # Mapping label dari config model
        self.id2label = {
            int(k): v
            for k, v in self.model.config.id2label.items()
        }

        if not self.id2label or all(
            label.startswith("LABEL_")
            for label in self.id2label.values()
        ):
            raise ValueError(
                "Mapping label intent tidak ditemukan pada model."
            )

    def predict(self, text: str) -> tuple[str, float]:

        if not isinstance(text, str) or not text.strip():
            raise ValueError("Input teks tidak boleh kosong.")

        inputs = self.tokenizer(
            text,
            return_tensors="pt",
            truncation=True,
            padding=True,
            max_length=64
        ).to(self.device)

        with torch.no_grad():
            outputs = self.model(**inputs)
            probabilities = torch.softmax(
                outputs.logits,
                dim=1
            )

        confidence, prediction = probabilities.max(dim=1)

        intent = self.id2label[prediction.item()]

        return intent, float(confidence.item())
