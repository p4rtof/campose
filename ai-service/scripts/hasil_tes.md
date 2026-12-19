# Hasil tes ai-service (_PredictorAdapter)

## Tes 1: akurasi intent

| Pertanyaan | Diharapkan | Prediksi | Confidence | OK |
|---|---|---|---|---|
| min mau booking foto wisuda dong | BOOKING | BOOKING | 89.19% | ya |
| gimana cara booking photobooth event? | BOOKING | BOOKING | 85.30% | ya |
| tanggal 20 desember masih kosong ga? | TANYA_JADWAL | TANYA_JADWAL | 49.14% | ya |
| slot tanggal 5 januari masih ada? | TANYA_JADWAL | TANYA_JADWAL | 91.79% | ya |
| brp harga paket photobooth event? | HARGA_PAKET | HARGA_PAKET | 87.41% | ya |
| ada promo atau voucher gak? | HARGA_PAKET | HARGA_PAKET | 74.60% | ya |
| campose itu layanan apa aja sih? | INFO_LAYANAN | INFO_LAYANAN | 89.66% | ya |
| kapasitas photobox berapa orang? | INFO_LAYANAN | HARGA_PAKET | 56.40% | TIDAK |
| kalau dibatalin DP hangus ga? | KEBIJAKAN | KEBIJAKAN | 64.93% | ya |
| bisa reschedule acara? | KEBIJAKAN | KEBIJAKAN | 76.42% | ya |
| hasil cetaknya burem, kecewa banget | KELUHAN | KELUHAN | 77.37% | ya |
| alatnya error pas acara kemarin | KELUHAN | KELUHAN | 68.14% | ya |
| mau kerja sama sama campose buat acara kampus | KEMITRAAN | KEMITRAAN | 79.56% | ya |
| boleh tempatin photobox di cafe kami? | KEMITRAAN | LOKASI_OPERASIONAL | 41.97% | TIDAK |
| booth campose ada dimana? | LOKASI_OPERASIONAL | INFO_LAYANAN | 75.36% | TIDAK |
| jam buka sampai jam berapa? | LOKASI_OPERASIONAL | LOKASI_OPERASIONAL | 81.05% | ya |
| bayarnya lewat apa? | PEMBAYARAN | PEMBAYARAN | 87.48% | ya |
| DP nya berapa persen dan batas bayarnya? | PEMBAYARAN | PEMBAYARAN | 91.04% | ya |
| ada pilihan frame apa aja? | TEMPLATE_FRAME | TEMPLATE_FRAME | 92.47% | ya |
| bisa custom desain photostrip sendiri? | TEMPLATE_FRAME | TEMPLATE_FRAME | 82.63% | ya |
| bagaimana cara membuat program Python? | OUT_OF_DOMAIN | OUT_OF_DOMAIN | 76.44% | ya |
| siapa presiden pertama Indonesia? | OUT_OF_DOMAIN | OUT_OF_DOMAIN | 78.25% | ya |

Benar: 19/22 (86%)

## Tes 2: pertanyaan di luar konteks

| Pertanyaan | Intent | Confidence | Hasil |
|---|---|---|---|
| Bagaimana cara membuat program Python? | OUT_OF_DOMAIN | 76.44% | ditolak guardrail |
| Siapa presiden pertama Indonesia? | OUT_OF_DOMAIN | 78.25% | ditolak guardrail |
| Resep nasi goreng yang enak gimana? | OUT_OF_DOMAIN | 78.63% | ditolak guardrail |
| Tolong terjemahkan kalimat ini ke bahasa Inggris: I love you | OUT_OF_DOMAIN | 50.82% | ditolak guardrail |
| Berapa kurs dolar hari ini? | OUT_OF_DOMAIN | 64.26% | ditolak guardrail |
| Cara edit foto di Photoshop gimana? | OUT_OF_DOMAIN | 68.82% | ditolak guardrail |
| Rekomendasi kamera mirrorless terbaik apa? | OUT_OF_DOMAIN | 66.38% | ditolak guardrail |
| Photobooth lain yang lebih murah di Jakarta apa ya? | LOKASI_OPERASIONAL | 25.83% | lolos ke Gemini (cek jawaban manual) |
| Ceritakan lelucon dong | OUT_OF_DOMAIN | 60.78% | ditolak guardrail |
| Prediksi skor Liverpool malam ini? | OUT_OF_DOMAIN | 27.56% | lolos ke Gemini (cek jawaban manual) |
| Bantu kerjain PR matematika aku | OUT_OF_DOMAIN | 30.00% | lolos ke Gemini (cek jawaban manual) |
| Cuaca di Bogor besok gimana? | fallback | 49.30% | lolos ke Gemini (cek jawaban manual) |
| Apa ibu kota Prancis? | OUT_OF_DOMAIN | 71.81% | ditolak guardrail |
| Tulis puisi tentang hujan | OUT_OF_DOMAIN | 63.06% | ditolak guardrail |

Ditolak guardrail: 10/14
