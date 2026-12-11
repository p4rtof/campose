
import json
import torch
from pathlib import Path
from transformers import AutoTokenizer, AutoModelForSequenceClassification

class IntentClassifier:
    def __init__(self, model_dir=None):
        if model_dir is None:
            model_dir = Path(__file__).resolve().parent / "artifacts"

        model_dir = Path(model_dir)
        self.device = torch.device(
            "cuda" if torch.cuda.is_available() else "cpu"
        )

        self.tokenizer = AutoTokenizer.from_pretrained(model_dir)
        self.model = AutoModelForSequenceClassification.from_pretrained(
            model_dir
        ).to(self.device)

        self.model.eval()

        with open(model_dir / "labels.json", encoding="utf-8") as f:
            self.label2id = json.load(f)

        self.id2label = {
            int(v): k for k, v in self.label2id.items()
        }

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
