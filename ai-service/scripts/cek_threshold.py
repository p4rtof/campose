import json, joblib, numpy as np
rows = [json.loads(l) for l in open("intent_model/dataset/intents.jsonl", encoding="utf-8")]
test = [r for r in rows if r["split"] == "test"]
m = joblib.load("intent_model/artifacts/intent_classifier.joblib")
P = m.predict_proba([r["text"] for r in test])
pred, conf = m.classes_[P.argmax(1)], P.max(1)
ok = np.array([p == r["intent"] for p, r in zip(pred, test)])
for t in (0.3, 0.4, 0.5, 0.6, 0.65, 0.7):
    keep = conf >= t
    print(t, "cakupan", keep.mean().round(2), "akurasi di atas threshold", ok[keep].mean().round(2) if keep.any() else None)