
import json
import torch
import numpy as np

from pathlib import Path
from torch.utils.data import Dataset, DataLoader
from transformers import AutoTokenizer, AutoModelForSequenceClassification
from sklearn.metrics import accuracy_score, f1_score, classification_report

BASE = Path(__file__).resolve().parent
DATA = BASE / "dataset" / "intents.jsonl"
OUT = BASE / "artifacts"

MODEL_NAME = "indobenchmark/indobert-base-p1"
EPOCHS = 5
BATCH_SIZE = 16
MAX_LENGTH = 64
LR = 2e-5
SEED = 42

torch.manual_seed(SEED)
np.random.seed(SEED)

# Baca data
with open(DATA, encoding="utf-8") as f:
    rows = [json.loads(line) for line in f]

train_rows = [r for r in rows if r["split"] == "train"]
val_rows = [r for r in rows if r["split"] == "validation"]
test_rows = [r for r in rows if r["split"] == "test"]

labels = sorted(set(r["intent"] for r in train_rows))
label2id = {label: i for i, label in enumerate(labels)}
id2label = {i: label for label, i in label2id.items()}

for r in rows:
    if r["intent"] not in label2id:
        raise ValueError(f"Label tidak dikenal: {r['intent']}")

print("Train:", len(train_rows))
print("Validation:", len(val_rows))
print("Test:", len(test_rows))
print("Labels:", labels)

tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)

class IntentDataset(Dataset):
    def __init__(self, data):
        self.data = data

    def __len__(self):
        return len(self.data)

    def __getitem__(self, idx):
        row = self.data[idx]
        enc = tokenizer(
            row["text"],
            truncation=True,
            padding="max_length",
            max_length=MAX_LENGTH,
            return_tensors="pt"
        )
        item = {k: v.squeeze(0) for k, v in enc.items()}
        item["labels"] = torch.tensor(
            label2id[row["intent"]], dtype=torch.long
        )
        return item

train_loader = DataLoader(
    IntentDataset(train_rows),
    batch_size=BATCH_SIZE,
    shuffle=True
)
val_loader = DataLoader(
    IntentDataset(val_rows),
    batch_size=BATCH_SIZE
)
test_loader = DataLoader(
    IntentDataset(test_rows),
    batch_size=BATCH_SIZE
)

device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
print("Device:", device)

model = AutoModelForSequenceClassification.from_pretrained(
    MODEL_NAME,
    num_labels=len(labels),
    id2label=id2label,
    label2id=label2id
).to(device)

optimizer = torch.optim.AdamW(
    model.parameters(),
    lr=LR,
    weight_decay=0.01
)

best_f1 = -1

for epoch in range(EPOCHS):
    model.train()
    losses = []

    for batch in train_loader:
        batch = {k: v.to(device) for k, v in batch.items()}

        optimizer.zero_grad()
        outputs = model(**batch)
        outputs.loss.backward()

        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        optimizer.step()

        losses.append(outputs.loss.item())

    # Validasi
    model.eval()
    y_true, y_pred = [], []

    with torch.no_grad():
        for batch in val_loader:
            batch = {k: v.to(device) for k, v in batch.items()}
            logits = model(**batch).logits
            preds = logits.argmax(dim=1)

            y_true.extend(batch["labels"].cpu().tolist())
            y_pred.extend(preds.cpu().tolist())

    val_acc = accuracy_score(y_true, y_pred)
    val_f1 = f1_score(
        y_true, y_pred, average="macro", zero_division=0
    )

    print(
        f"Epoch {epoch+1}/{EPOCHS} | "
        f"Loss {np.mean(losses):.4f} | "
        f"Val Accuracy {val_acc:.4f} | "
        f"Val Macro F1 {val_f1:.4f}"
    )

    # Simpan checkpoint terbaik berdasarkan Macro F1
    if val_f1 > best_f1:
        best_f1 = val_f1
        model.save_pretrained(OUT, safe_serialization=True)
        tokenizer.save_pretrained(OUT)

        with open(OUT / "labels.json", "w", encoding="utf-8") as f:
            json.dump(label2id, f, indent=4, ensure_ascii=False)

print("\nTraining selesai.")
print("Best validation Macro F1:", best_f1)

# Evaluasi test menggunakan model terbaik
best_model = AutoModelForSequenceClassification.from_pretrained(
    OUT
).to(device)
best_model.eval()

y_true, y_pred = [], []

with torch.no_grad():
    for batch in test_loader:
        batch = {k: v.to(device) for k, v in batch.items()}
        logits = best_model(**batch).logits
        preds = logits.argmax(dim=1)

        y_true.extend(batch["labels"].cpu().tolist())
        y_pred.extend(preds.cpu().tolist())

print("\nTEST ACCURACY:", accuracy_score(y_true, y_pred))
print(
    "TEST MACRO F1:",
    f1_score(y_true, y_pred, average="macro", zero_division=0)
)
print(
    classification_report(
        y_true, y_pred,
        labels=list(range(len(labels))),
        target_names=labels,
        zero_division=0
    )
)
