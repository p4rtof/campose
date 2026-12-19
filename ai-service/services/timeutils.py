"""Waktu dan nama hari dalam bahasa Indonesia (WIB, UTC+7; tidak butuh database zona waktu OS)."""
from datetime import date, datetime, timedelta, timezone
from typing import Optional

WIB = timezone(timedelta(hours=7))

HARI = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"]
BULAN = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
]


def hari_ini_wib() -> date:
    return datetime.now(WIB).date()


def nama_hari(d: date) -> str:
    return HARI[d.weekday()]


def sekarang_wib_teks(now: Optional[datetime] = None) -> str:
    now = now or datetime.now(WIB)
    return f"{HARI[now.weekday()]}, {now.day} {BULAN[now.month - 1]} {now.year}, pukul {now:%H.%M} WIB"
