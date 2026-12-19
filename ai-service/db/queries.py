"""Query read-only terparameterisasi ke PostgreSQL (skema Prisma backend Campose).

Hanya mengambil data non-rahasia. Jangan pernah query tabel AdminUser, Payment, atau
data kontak pelanggan di sini.
"""
from datetime import date, datetime
from typing import Callable, Dict, List, Optional

from sqlalchemy import text

from db.connection import get_db_session
from services.timeutils import hari_ini_wib, nama_hari


def _serialize(rows) -> List[Dict]:
    result = []
    for r in rows:
        item = dict(r)
        # Nama hari dihitung di sini supaya Gemini tidak menebaknya sendiri
        for key in ("date", "event_date"):
            value = item.get(key)
            if isinstance(value, (date, datetime)):
                d = value.date() if isinstance(value, datetime) else value
                item["hari"] = nama_hari(d)
        for key, value in list(item.items()):
            if isinstance(value, (date, datetime)):
                item[key] = value.isoformat()
        result.append(item)
    return result


def get_active_packages() -> List[Dict]:
    sql = text(
        'SELECT id, name, hours, price, "isPopular" FROM "Package" '
        'WHERE "isActive" = TRUE ORDER BY price ASC'
    )
    with get_db_session() as db:
        return _serialize(db.execute(sql).mappings().all())


def get_active_addons() -> List[Dict]:
    sql = text(
        'SELECT id, name, price, unit FROM "Addon" '
        'WHERE "isActive" = TRUE ORDER BY id'
    )
    with get_db_session() as db:
        return _serialize(db.execute(sql).mappings().all())


def get_availability_summary(start_date: Optional[date] = None, limit: int = 14) -> List[Dict]:
    target_start = start_date or hari_ini_wib()
    sql = text(
        'SELECT date, CAST(status AS text) AS status, note FROM "Availability" '
        "WHERE date >= :start_date ORDER BY date ASC LIMIT :limit"
    )
    with get_db_session() as db:
        rows = db.execute(sql, {"start_date": target_start, "limit": limit}).mappings().all()
        return _serialize(rows)


def get_booking_slot_counts(start_date: Optional[date] = None, limit: int = 14) -> List[Dict]:
    """Agregasi jumlah booking aktif per tanggal (tanpa data pribadi pelanggan)."""
    target_start = start_date or hari_ini_wib()
    sql = text(
        'SELECT "eventDate" AS event_date, "startTime" AS start_time, "endTime" AS end_time, '
        "COUNT(*) AS total_booked "
        'FROM "Booking" '
        'WHERE "eventDate" >= :start_date '
        "AND CAST(status AS text) NOT IN ('CANCELLED', 'REJECTED', 'EXPIRED') "
        'GROUP BY "eventDate", "startTime", "endTime" '
        'ORDER BY "eventDate" ASC, "startTime" ASC LIMIT :limit'
    )
    with get_db_session() as db:
        rows = db.execute(sql, {"start_date": target_start, "limit": limit}).mappings().all()
        return _serialize(rows)


def get_active_vouchers() -> List[Dict]:
    now = datetime.now()
    sql = text(
        'SELECT code, "discountAmount" AS discount_amount, "validFrom" AS valid_from, '
        '"validUntil" AS valid_until, quota, used FROM "Voucher" '
        'WHERE "isActive" = TRUE AND "validFrom" <= :now AND "validUntil" >= :now '
        "AND used < quota ORDER BY \"validUntil\" ASC"
    )
    with get_db_session() as db:
        rows = db.execute(sql, {"now": now}).mappings().all()
        result = _serialize(rows)
    for item in result:
        item["remaining_quota"] = max(0, int(item["quota"]) - int(item["used"]))
    return result


def get_published_reviews(limit: int = 5) -> List[Dict]:
    sql = text(
        'SELECT name, rating, text, "createdAt" AS created_at FROM "Review" '
        'WHERE "isPublished" = TRUE ORDER BY "createdAt" DESC LIMIT :limit'
    )
    with get_db_session() as db:
        return _serialize(db.execute(sql, {"limit": limit}).mappings().all())


def get_public_settings() -> Dict[str, str]:
    """Hanya mengambil key pengaturan non-rahasia yang ditampilkan."""
    allowed_keys = (
        "operational_hours",
        "admin_whatsapp",
        "instagram_handle",
        "booth_location",
        "web_booking_enabled",
    )
    sql = text('SELECT key, value FROM "Setting" WHERE key = ANY(:keys)')
    with get_db_session() as db:
        rows = db.execute(sql, {"keys": list(allowed_keys)}).mappings().all()
        return {r["key"]: r["value"] for r in rows}


def run_named_queries(query_names: List[str]) -> Dict[str, object]:
    """Menjalankan kumpulan query sesuai intent routing dengan isolasi error per query."""
    dispatch: Dict[str, Callable[[], object]] = {
        "packages": get_active_packages,
        "addons": get_active_addons,
        "availability": get_availability_summary,
        "bookings_summary": get_booking_slot_counts,
        "vouchers": get_active_vouchers,
        "reviews": get_published_reviews,
        "settings": get_public_settings,
    }
    output: Dict[str, object] = {}
    for name in query_names:
        fn = dispatch.get(name)
        if not fn:
            continue
        try:
            output[name] = fn()
        except Exception as exc:  # noqa: BLE001
            output[name] = {"error": f"Gagal mengambil data {name}: {exc}"}
    return output
