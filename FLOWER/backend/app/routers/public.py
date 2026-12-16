import secrets
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Booking, PaymentAccount, Provider, Review, Service, Work
from ..scheduling import ACTIVE, free_slots, has_conflict, seats_taken
from ..schemas import BookingIn, ReviewIn
from ..timeutil import now_local

router = APIRouter(prefix="/api", tags=["public"])

MAX_PENDING_PER_PHONE = 3


def _provider(db: Session, slug: str) -> Provider:
    """العامة تعمل من الـslug فقط وبفلترة صريحة؛ الموقوف كأنه غير موجود."""
    p = db.scalar(select(Provider).where(Provider.slug == slug.lower()))
    if not p or p.status == "suspended":
        raise HTTPException(404, "الصفحة غير متاحة")
    return p


@router.get("/p/{slug}")
def public_page(slug: str, db: Session = Depends(get_db)):
    p = _provider(db, slug)
    sec = {"works": True, "services": True, "reviews": True, "contact": True, **(p.sections or {})}
    now = now_local()
    out = {
        "provider": {"slug": p.slug, "name": p.name, "bio": p.bio, "city": p.city, "field": p.field,
                     "avatar_url": p.avatar_url, "theme": p.theme, "cover": p.cover,
                     "button_text": p.button_text, "sections": sec,
                     "whatsapp": p.whatsapp if sec["contact"] or p.opts["booking_method"] != "online" else None,
                     "accepting_bookings": p.status in ("trial", "active"),
                     **{k: p.opts[k] for k in ("logo_url", "cover_url", "works_layout", "booking_method",
                                               "min_notice_hours", "max_days_ahead", "allow_cancel",
                                               "cancel_hours", "terms", "thanks_message")},
                     **{k: p.opts[k] if sec["contact"] else "" for k in ("instagram", "facebook", "tiktok",
                                                                          "address", "map_url", "hours_text")}},
        "works": [], "services": [], "reviews": [], "payment_accounts": [],
    }
    if sec["works"]:
        rows = db.scalars(select(Work).where(Work.provider_id == p.id, Work.visible.is_(True))
                          .order_by(Work.sort_order, Work.id)).all()
        out["works"] = [{"id": w.id, "title": w.title, "category": w.category, "media_url": w.media_url}
                        for w in rows]
    if sec["services"]:
        rows = db.scalars(select(Service).where(Service.provider_id == p.id, Service.active.is_(True))
                          .order_by(Service.id)).all()
        for s in rows:
            if s.kind == "event" and s.starts_at < now:
                continue
            d = {"id": s.id, "kind": s.kind, "title": s.title, "description": s.description, "price": s.price,
                 "deposit": s.deposit, "duration_min": s.duration_min, "location": s.location}
            if s.kind == "event":
                d.update(starts_at=s.starts_at.isoformat(), capacity=s.capacity,
                         seats_left=max(0, s.capacity - seats_taken(db, s.id)))
            out["services"].append(d)
    if sec["reviews"]:
        rows = db.scalars(select(Review).where(Review.provider_id == p.id, Review.status == "approved")
                          .order_by(Review.id.desc()).limit(20)).all()
        out["reviews"] = [{"first_name": r.first_name, "rating": r.rating, "text": r.text} for r in rows]
    accs = db.scalars(select(PaymentAccount).where(PaymentAccount.provider_id == p.id,
                                                   PaymentAccount.active.is_(True))).all()
    out["payment_accounts"] = [{"kind": a.kind, "holder_name": a.holder_name, "bank": a.bank, "iban": a.iban,
                                "note": a.note} for a in accs]
    return out


@router.get("/p/{slug}/services/{sid}/slots")
def slots(slug: str, sid: int, day: str, db: Session = Depends(get_db)):
    p = _provider(db, slug)
    s = db.scalar(select(Service).where(Service.id == sid, Service.provider_id == p.id, Service.active.is_(True)))
    if not s or s.kind != "session":
        raise HTTPException(404, "الخدمة غير متاحة")
    try:
        d = date.fromisoformat(day)
    except ValueError:
        raise HTTPException(422, "صيغة اليوم YYYY-MM-DD")
    return {"day": day, "slots": free_slots(db, p.id, s, d, now_local())}


@router.post("/p/{slug}/bookings", status_code=201)
def create_booking(slug: str, body: BookingIn, db: Session = Depends(get_db)):
    p = _provider(db, slug)
    if p.status not in ("trial", "active"):
        raise HTTPException(403, "هذه الصفحة لا تستقبل حجوزات حالياً")
    opts = p.opts
    if opts["booking_method"] == "whatsapp":
        raise HTTPException(403, "الحجز في هذه الصفحة عبر واتساب")
    if opts["terms"] and not body.accept_terms:
        raise HTTPException(422, "يجب الموافقة على الشروط")
    s = db.scalar(select(Service).where(Service.id == body.service_id, Service.provider_id == p.id,
                                        Service.active.is_(True)))
    if not s:
        raise HTTPException(404, "الخدمة غير متاحة")
    now = now_local()
    pending = db.scalar(select(func.count(Booking.id)).where(
        Booking.provider_id == p.id, Booking.customer_phone == body.phone, Booking.status == "pending"))
    if pending >= MAX_PENDING_PER_PHONE:
        raise HTTPException(429, "لديك حجوزات معلّقة كثيرة، انتظر ردّ المزوّد")

    if s.kind == "session":
        if not body.starts_at:
            raise HTTPException(422, "اختر موعداً")
        start = body.starts_at.replace(second=0, microsecond=0, tzinfo=None)
        if start.strftime("%H:%M") not in free_slots(db, p.id, s, start.date(), now):
            raise HTTPException(409, "هذا الموعد غير متاح")
        seats = 1
        end = start + timedelta(minutes=s.duration_min)
        if has_conflict(db, p.id, start, end):  # حماية إضافية من سباق الطلبات
            raise HTTPException(409, "هذا الموعد غير متاح")
    else:
        if s.starts_at <= now:
            raise HTTPException(409, "انتهى موعد الفعالية")
        seats = body.seats
        if seats > s.capacity - seats_taken(db, s.id):
            raise HTTPException(409, "لا توجد مقاعد كافية")
        start, end = s.starts_at, s.starts_at + timedelta(minutes=s.duration_min)

    b = Booking(provider_id=p.id, service_id=s.id, customer_name=body.name.strip(), customer_phone=body.phone,
                starts_at=start, ends_at=end, seats=seats, notes=body.notes, status="confirmed" if opts["auto_confirm"] else "pending",
                tracking_token=secrets.token_urlsafe(18)[:24])
    db.add(b)
    db.commit()
    return {"tracking_token": b.tracking_token, "status": b.status, "starts_at": start.isoformat(),
            "price": s.price * seats, "deposit": s.deposit * seats}


def _by_token(db: Session, token: str) -> Booking:
    b = db.scalar(select(Booking).where(Booking.tracking_token == token))
    if not b:
        raise HTTPException(404, "الحجز غير موجود")
    return b


def can_cancel(p: Provider, b: Booking) -> bool:
    """هل يقدر العميل يلغي بنفسه الآن؟ حسب سياسة المزوّد."""
    o = p.opts
    return bool(o["allow_cancel"] and b.status in ACTIVE
                and now_local() + timedelta(hours=o["cancel_hours"]) < b.starts_at)


@router.post("/bookings/track/{token}/cancel")
def cancel(token: str, db: Session = Depends(get_db)):
    b = _by_token(db, token)
    if not can_cancel(db.get(Provider, b.provider_id), b):
        raise HTTPException(409, "لا يمكن إلغاء هذا الحجز الآن، تواصل مع المزوّد")
    b.status = "cancelled"
    db.commit()
    return {"status": "cancelled"}


@router.get("/bookings/track/{token}")
def track(token: str, db: Session = Depends(get_db)):
    b = _by_token(db, token)
    p = db.get(Provider, b.provider_id)
    return {"can_cancel": can_cancel(p, b), "allow_cancel": p.opts["allow_cancel"],
            "cancel_hours": p.opts["cancel_hours"], "status": b.status, "service_title": b.service.title, "starts_at": b.starts_at.isoformat(),
            "seats": b.seats, "price": b.service.price * b.seats, "paid_amount": b.paid_amount,
            "customer_first_name": b.customer_name.split()[0],
            "provider": {"slug": p.slug, "name": p.name, "whatsapp": p.whatsapp}}


@router.post("/bookings/track/{token}/review", status_code=201)
def add_review(token: str, body: ReviewIn, db: Session = Depends(get_db)):
    b = _by_token(db, token)
    if b.status != "completed":
        raise HTTPException(409, "التقييم بعد إتمام الخدمة")
    if db.scalar(select(Review.id).where(Review.booking_id == b.id)):
        raise HTTPException(409, "تم التقييم مسبقاً")
    r = Review(provider_id=b.provider_id, booking_id=b.id, first_name=b.customer_name.split()[0][:40],
               rating=body.rating, text=body.text, status="pending")
    db.add(r)
    db.commit()
    return {"status": r.status}
