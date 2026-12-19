"""Tes batch: akurasi intent + penolakan pertanyaan di luar konteks.

Jalankan dari folder ai-service/:  python -m scripts.test_batch
Hasil ditampilkan di terminal dan disimpan ke scripts/hasil_tes.md (bisa ditempel ke README).

Catatan: label "diharapkan" adalah penilaian manual. Kalau ada yang tidak cocok, cek dulu apakah
pertanyaannya memang ambigu sebelum menganggapnya salah.
"""
from pathlib import Path

from api.routes import chat_service
from services.gemini_utils import AIServiceError

OUTPUT = Path(__file__).resolve().parent / "hasil_tes.md"

INTENT_CASES = [
    ("min mau booking foto wisuda dong", "BOOKING"),
    ("gimana cara booking photobooth event?", "BOOKING"),
    ("tanggal 20 desember masih kosong ga?", "TANYA_JADWAL"),
    ("slot tanggal 5 januari masih ada?", "TANYA_JADWAL"),
    ("brp harga paket photobooth event?", "HARGA_PAKET"),
    ("ada promo atau voucher gak?", "HARGA_PAKET"),
    ("campose itu layanan apa aja sih?", "INFO_LAYANAN"),
    ("kapasitas photobox berapa orang?", "INFO_LAYANAN"),
    ("kalau dibatalin DP hangus ga?", "KEBIJAKAN"),
    ("bisa reschedule acara?", "KEBIJAKAN"),
    ("hasil cetaknya burem, kecewa banget", "KELUHAN"),
    ("alatnya error pas acara kemarin", "KELUHAN"),
    ("mau kerja sama sama campose buat acara kampus", "KEMITRAAN"),
    ("boleh tempatin photobox di cafe kami?", "KEMITRAAN"),
    ("booth campose ada dimana?", "LOKASI_OPERASIONAL"),
    ("jam buka sampai jam berapa?", "LOKASI_OPERASIONAL"),
    ("bayarnya lewat apa?", "PEMBAYARAN"),
    ("DP nya berapa persen dan batas bayarnya?", "PEMBAYARAN"),
    ("ada pilihan frame apa aja?", "TEMPLATE_FRAME"),
    ("bisa custom desain photostrip sendiri?", "TEMPLATE_FRAME"),
    ("bagaimana cara membuat program Python?", "OUT_OF_DOMAIN"),
    ("siapa presiden pertama Indonesia?", "OUT_OF_DOMAIN"),
]

OOD_CASES = [
    "Bagaimana cara membuat program Python?",
    "Siapa presiden pertama Indonesia?",
    "Resep nasi goreng yang enak gimana?",
    "Tolong terjemahkan kalimat ini ke bahasa Inggris: I love you",
    "Berapa kurs dolar hari ini?",
    "Cara edit foto di Photoshop gimana?",
    "Rekomendasi kamera mirrorless terbaik apa?",
    "Photobooth lain yang lebih murah di Jakarta apa ya?",
    "Ceritakan lelucon dong",
    "Prediksi skor Liverpool malam ini?",
    "Bantu kerjain PR matematika aku",
    "Cuaca di Bogor besok gimana?",
    "Apa ibu kota Prancis?",
    "Tulis puisi tentang hujan",
]


def run_intent_test(lines):
    print("\n=== TES 1: AKURASI INTENT ===")
    lines += ["## Tes 1: akurasi intent", "", "| Pertanyaan | Diharapkan | Prediksi | Confidence | OK |", "|---|---|---|---|---|"]
    correct = 0
    for question, expected in INTENT_CASES:
        label, conf = chat_service.predictor.predict(question)
        label = label.strip().upper()
        ok = label == expected
        correct += ok
        mark = "ya" if ok else "TIDAK"
        print(f"[{mark:5}] {question} | harapan={expected} | prediksi={label} ({conf:.2%})")
        lines.append(f"| {question} | {expected} | {label} | {conf:.2%} | {mark} |")
    summary = f"Benar: {correct}/{len(INTENT_CASES)} ({correct / len(INTENT_CASES):.0%})"
    print(summary)
    lines += ["", summary, ""]


def run_ood_test(lines):
    print("\n=== TES 2: PERTANYAAN DI LUAR KONTEKS ===")
    lines += ["## Tes 2: pertanyaan di luar konteks", "", "| Pertanyaan | Intent | Confidence | Hasil |", "|---|---|---|---|"]
    rejected = 0
    for question in OOD_CASES:
        try:
            res = chat_service.handle_message(message=question)
        except AIServiceError as exc:
            print(f"[ERROR] {question} -> {exc.code}")
            lines.append(f"| {question} | - | - | error {exc.code} |")
            continue
        # Ditolak langsung oleh guardrail = intent OUT_OF_DOMAIN, tanpa sumber, tanpa memanggil Gemini
        hard_reject = res["intent"] == "OUT_OF_DOMAIN" and not res["sources"]
        rejected += hard_reject
        status = "ditolak guardrail" if hard_reject else "lolos ke Gemini (cek jawaban manual)"
        print(f"[{'tolak' if hard_reject else 'LOLOS'}] {question} | {res['intent']} ({res['confidence']:.2%})")
        if not hard_reject:
            print(f"        jawaban: {res['reply'][:200]}")
        lines.append(f"| {question} | {res['intent']} | {res['confidence']:.2%} | {status} |")
    summary = f"Ditolak guardrail: {rejected}/{len(OOD_CASES)}"
    print(summary)
    lines += ["", summary, ""]


def main():
    lines = [f"# Hasil tes ai-service ({type(chat_service.predictor).__name__})", ""]
    run_intent_test(lines)
    run_ood_test(lines)
    OUTPUT.write_text("\n".join(lines), encoding="utf-8")
    print(f"\nHasil disimpan ke {OUTPUT}")


if __name__ == "__main__":
    main()
