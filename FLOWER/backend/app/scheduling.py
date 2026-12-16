from datetime import date, datetime, time, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .models import Availability, Booking, Provider, Service

ACTIVE = ("pending", "confirmed")

TRANSITIONS = {
    "pending": {"confirmed", "rejected", "cancelled"},
    "confirmed": {"cancelled", "completed"},
}


def _t(s: str) -> time:
    h, m = s.split(":")
    return time(int(h), int(m))


def has_conflict(db: Session, provider_id: int, start: datetime, end: datetime) -> bool:
    q = select(func.count(Booking.id)).where(
        Booking.provider_id == provider_id,
        Booking.status.in_(ACTIVE),
        Booking.starts_at < end,
        Booking.ends_at > start,
    )
    return db.scalar(q) > 0


def free_slots(db: Session, provider_id: int, service: Service, day: date, now: datetime) -> list[str]:
    """أوقات الجلسة المتاحة في يوم معيّن: من جدول التوفر، بخطوة مدة الخدمة، بلا تعارض ولا ماضٍ."""
    rows = db.scalars(
        select(Availability).where(Availability.provider_id == provider_id, Availability.weekday == day.weekday())
    ).all()
    step = timedelta(minutes=service.duration_min)
    opts = db.get(Provider, provider_id).opts  # مهلة الحجز ومداه
    earliest = now + timedelta(hours=opts["min_notice_hours"])
    if day > (now + timedelta(days=opts["max_days_ahead"])).date():
        return []
    out: set[str] = set()
    for r in rows:
        cur = datetime.combine(day, _t(r.start_time))
        limit = datetime.combine(day, _t(r.end_time))
        while cur + step <= limit:
            if cur > earliest and not has_conflict(db, provider_id, cur, cur + step):
                out.add(cur.strftime("%H:%M"))
            cur += step
    return sorted(out)


def seats_taken(db: Session, service_id: int) -> int:
    return db.scalar(
        select(func.coalesce(func.sum(Booking.seats), 0)).where(
            Booking.service_id == service_id, Booking.status.in_(ACTIVE)
        )
    )
