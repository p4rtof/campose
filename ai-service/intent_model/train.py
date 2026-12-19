
import re
import json
import joblib
import pandas as pd
import sklearn

from pathlib import Path
from sklearn.pipeline import Pipeline, FeatureUnion
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import SGDClassifier
from sklearn.model_selection import GridSearchCV, StratifiedKFold
from sklearn.metrics import (
    accuracy_score,
    precision_score,
    recall_score,
    f1_score,
    classification_report
)

BASE_DIR = Path(__file__).resolve().parent
DATA_PATH = BASE_DIR / "dataset" / "intents.jsonl"
ARTIFACT_DIR = BASE_DIR / "artifacts"

ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)


def preprocess_text(text):
    text = str(text).lower()
    text = re.sub(r"http\S+|www\S+", " ", text)
    text = re.sub(r"@\w+", " ", text)
    text = re.sub(r"[^a-zA-Z0-9\s]", " ", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def main():

    df = pd.read_json(DATA_PATH, lines=True)

    required_columns = {"text", "intent", "split"}
    if not required_columns.issubset(df.columns):
        raise ValueError("Kolom dataset tidak lengkap.")

    df = df.dropna(subset=["text", "intent", "split"]).copy()
    df["clean_text"] = df["text"].apply(preprocess_text)

    X_train = df.loc[df["split"] == "train", "clean_text"]
    y_train = df.loc[df["split"] == "train", "intent"]

    X_val = df.loc[df["split"] == "validation", "clean_text"]
    y_val = df.loc[df["split"] == "validation", "intent"]

    X_test = df.loc[df["split"] == "test", "clean_text"]
    y_test = df.loc[df["split"] == "test", "intent"]

    word_tfidf = TfidfVectorizer(
        analyzer="word",
        ngram_range=(1, 2),
        max_features=5000,
        min_df=1,
        sublinear_tf=True
    )

    char_tfidf = TfidfVectorizer(
        analyzer="char_wb",
        ngram_range=(3, 5),
        max_features=10000,
        min_df=1,
        sublinear_tf=True
    )

    features = FeatureUnion([
        ("word", word_tfidf),
        ("char", char_tfidf)
    ])

    pipeline = Pipeline([
        ("features", features),
        ("classifier", SGDClassifier(
            loss="log_loss",
            random_state=42,
            max_iter=2000,
            tol=1e-3
        ))
    ])

    param_grid = {
        "features__word__ngram_range": [(1, 1), (1, 2)],
        "features__char__ngram_range": [(2, 4), (3, 5)],
        "classifier__alpha": [0.0001, 0.001, 0.01],
        "classifier__penalty": ["l2", "l1"]
    }

    cv = StratifiedKFold(
        n_splits=4,
        shuffle=True,
        random_state=42
    )

    search = GridSearchCV(
        pipeline,
        param_grid,
        scoring="f1_macro",
        cv=cv,
        n_jobs=-1,
        verbose=1
    )

    search.fit(X_train, y_train)

    model = search.best_estimator_

    # Evaluasi validation
    val_pred = model.predict(X_val)

    # Evaluasi test satu kali setelah pemilihan model
    test_pred = model.predict(X_test)

    def calculate_metrics(y_true, y_pred):
        return {
            "accuracy": float(accuracy_score(y_true, y_pred)),
            "precision": float(precision_score(
                y_true, y_pred, average="macro", zero_division=0
            )),
            "recall": float(recall_score(
                y_true, y_pred, average="macro", zero_division=0
            )),
            "macro_f1": float(f1_score(
                y_true, y_pred, average="macro", zero_division=0
            ))
        }

    validation_metrics = calculate_metrics(y_val, val_pred)
    test_metrics = calculate_metrics(y_test, test_pred)

    joblib.dump(
        model,
        ARTIFACT_DIR / "intent_classifier.joblib"
    )

    metadata = {
        "model_name": "Campose Intent Classifier",
        "model_version": "tfidf-sgd-v1",
        "algorithm": "SGDClassifier",
        "feature_extraction": [
            "Word-level TF-IDF",
            "Character-level TF-IDF"
        ],
        "loss": "log_loss",
        "number_of_classes": int(df["intent"].nunique()),
        "labels": sorted(df["intent"].unique().tolist()),
        "best_parameters": search.best_params_,
        "cross_validation_macro_f1": float(search.best_score_),
        "sklearn_version": sklearn.__version__
    }

    metrics = {
        "validation": validation_metrics,
        "test": test_metrics,
        "test_classification_report": classification_report(
            y_test, test_pred, output_dict=True, zero_division=0
        )
    }

    with open(ARTIFACT_DIR / "metadata.json", "w") as f:
        json.dump(metadata, f, indent=4)

    with open(ARTIFACT_DIR / "metrics.json", "w") as f:
        json.dump(metrics, f, indent=4)

    print("\\nBest parameters:", search.best_params_)
    print("CV Macro F1:", search.best_score_)
    print("Validation:", validation_metrics)
    print("Test:", test_metrics)


if __name__ == "__main__":
    main()
