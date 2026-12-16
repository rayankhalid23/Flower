import io
import uuid
from datetime import datetime, time, timedelta

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from PIL import Image, UnidentifiedImageError
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from .. import config
from ..database import get_db
from ..deps import current_provider
from ..models import Availability, Booking, PaymentAccount, Provider, Review, Service, Work
from ..scheduling import ACTIVE, TRANSITIONS, seats_taken
from ..schemas import (AvailabilityRow, BookingUpdate, PaymentAccountIn, ProfileUpdate, ReviewModerate,
                       ServiceIn, WorkIn)
from ..timeutil import now_local
from .auth import profile_dict

router = APIRouter(prefix="/api/provider", tags=["provider"])


def _own(db: Session, model, obj_id: int, provider: Provider):
    """كل جلب لسجل فرعي مقيَّد بـ provider_id؛ سجل مزوّد آخر يظهر كغير موجود."""
    obj = db.scalar(select(model).where(model.id == obj_id, model.provider_id == provider.id))
    if not obj:
        raise HTTPException(404, "غير موجود")
    return obj


# ---------- profile ----------
@router.get("/profile")
def get_profile(p: Provider = Depends(current_provider)):
    return profile_dict(p)


@router.patch("/profile")
def update_profile(body: ProfileUpdate, p: Provider = Depends(current_provider), db: Session = Depends(get_db)):
    data = body.model_dump(exclude_unset=True)
    if "sections" in data and data["sections"] is not None:
        data["sections"] = {**p.sections, **data["sections"]}
    settings = dict(p.settings or {})
    for k, v in data.items():
        if k in config.SETTINGS_DEFAULTS:
            if v is None and k not in ("logo_url", "cover_url"):
                continue
            settings[k] = v
            continue
        if v is None and k in ("name", "button_text", "theme", "cover", "sections"):
            continue
        setattr(p, k, v)
    p.settings = settings
    opts = p.opts
    error = None
    if p.cover == "image" and not opts["cover_url"]:
        error = "ارفع صورة الغلاف أولاً"
    elif opts["booking_method"] == "whatsapp" and not p.whatsapp:
        error = "الحجز عبر واتساب يحتاج رقم واتساب"
    if error:
        db.rollback()
        raise HTTPException(422, error)
    db.commit()
    return profile_dict(p)


# ---------- services ----------
def service_dict(db: Session, s: Service) -> dict:
    d = {c: getattr(s, c) for c in ("id", "kind", "title", "description", "price", "deposit", "duration_min",
                                    "capacity", "location", "active")}
    d["starts_at"] = s.starts_at.isoformat() if s.starts_at else None
    if s.kind == "event":
        d["seats_taken"] = seats_taken(db, s.id)
    return d


@router.get("/services")
def list_services(p: Provider = Depends(current_provider), db: Session = Depends(get_db)):
    rows = db.scalars(select(Service).where(Service.provider_id == p.id).order_by(Service.id)).all()
    return [service_dict(db, s) for s in rows]


@router.post("/services", status_code=201)
def create_service(body: ServiceIn, p: Provider = Depends(current_provider), db: Session = Depends(get_db)):
    if body.kind == "event" and body.starts_at <= now_local():
        raise HTTPException(422, "موعد الفعالية يجب أن يكون في المستقبل")
    s = Service(provider_id=p.id, **body.model_dump())
    db.add(s)
    db.commit()
    return service_dict(db, s)


@router.put("/services/{sid}")
def update_service(sid: int, body: ServiceIn, p: Provider = Depends(current_provider), db: Session = Depends(get_db)):
    s = _own(db, Service, sid, p)
    if s.kind != body.kind:
        raise HTTPException(422, "لا يمكن تغيير نوع الخدمة")
    if body.kind == "event" and body.capacity < seats_taken(db, s.id):
        raise HTTPException(409, "المقاعد أقل من المحجوز فعلاً")
    for k, v in body.model_dump().items():
        setattr(s, k, v)
    db.commit()
    return service_dict(db, s)


@router.delete("/services/{sid}")
def delete_service(sid: int, p: Provider = Depends(current_provider), db: Session = Depends(get_db)):
    s = _own(db, Service, sid, p)
    if db.scalar(select(func.count(Booking.id)).where(Booking.service_id == s.id)):
        s.active = False  # لا نحذف خدمة لها حجوزات؛ نخفيها
        db.commit()
        return {"deleted": False, "deactivated": True}
    db.delete(s)
    db.commit()
    return {"deleted": True, "deactivated": False}


# ---------- availability ----------
@router.get("/availability")
def get_availability(p: Provider = Depends(current_provider), db: Session = Depends(get_db)):
    rows = db.scalars(select(Availability).where(Availability.provider_id == p.id)
                      .order_by(Availability.weekday, Availability.start_time)).all()
    return [{"weekday": r.weekday, "start_time": r.start_time, "end_time": r.end_time} for r in rows]


@router.put("/availability")
def set_availability(rows: list[AvailabilityRow], p: Provider = Depends(current_provider),
                     db: Session = Depends(get_db)):
    db.execute(delete(Availability).where(Availability.provider_id == p.id))
    for r in rows:
        db.add(Availability(provider_id=p.id, **r.model_dump()))
    db.commit()
    return get_availability(p, db)


# ---------- works ----------
def work_dict(w: Work) -> dict:
    return {"id": w.id, "title": w.title, "category": w.category, "media_url": w.media_url,
            "sort_order": w.sort_order, "visible": w.visible}


@router.get("/works")
def list_works(p: Provider = Depends(current_provider), db: Session = Depends(get_db)):
    rows = db.scalars(select(Work).where(Work.provider_id == p.id).order_by(Work.sort_order, Work.id)).all()
    return [work_dict(w) for w in rows]


@router.post("/works", status_code=201)
def create_work(body: WorkIn, p: Provider = Depends(current_provider), db: Session = Depends(get_db)):
    w = Work(provider_id=p.id, **body.model_dump())
    db.add(w)
    db.commit()
    return work_dict(w)


@router.put("/works/{wid}")
def update_work(wid: int, body: WorkIn, p: Provider = Depends(current_provider), db: Session = Depends(get_db)):
    w = _own(db, Work, wid, p)
    for k, v in body.model_dump().items():
        setattr(w, k, v)
    db.commit()
    return work_dict(w)


@router.delete("/works/{wid}")
def delete_work(wid: int, p: Provider = Depends(current_provider), db: Session = Depends(get_db)):
    db.delete(_own(db, Work, wid, p))
    db.commit()
    return {"deleted": True}


@router.post("/uploads", status_code=201)
async def upload_image(file: UploadFile = File(...), p: Provider = Depends(current_provider)):
    """صورة فقط، حتى 5MB؛ تُعاد ترميزاً WebP بحد 1600px (يحذف EXIF). لاحقاً: R2 بدل القرص."""
    raw = await file.read(config.MAX_UPLOAD_BYTES + 1)
    if len(raw) > config.MAX_UPLOAD_BYTES:
        raise HTTPException(413, "الصورة أكبر من 5MB")
    try:
        img = Image.open(io.BytesIO(raw))
        img.load()
    except (UnidentifiedImageError, OSError):
        raise HTTPException(415, "الملف ليس صورة صالحة")
    img = img.convert("RGB")
    img.thumbnail((1600, 1600))
    folder = config.UPLOAD_DIR / str(p.id)
    folder.mkdir(parents=True, exist_ok=True)
    name = f"{uuid.uuid4().hex}.webp"
    img.save(folder / name, "WEBP", quality=82)
    return {"url": f"/media/{p.id}/{name}"}


# ---------- payment accounts ----------
def pay_dict(a: PaymentAccount) -> dict:
    return {"id": a.id, "kind": a.kind, "holder_name": a.holder_name, "bank": a.bank, "iban": a.iban,
            "note": a.note, "active": a.active}


@router.get("/payment-accounts")
def list_pay(p: Provider = Depends(current_provider), db: Session = Depends(get_db)):
    return [pay_dict(a) for a in db.scalars(select(PaymentAccount).where(PaymentAccount.provider_id == p.id))]


@router.post("/payment-accounts", status_code=201)
def create_pay(body: PaymentAccountIn, p: Provider = Depends(current_provider), db: Session = Depends(get_db)):
    a = PaymentAccount(provider_id=p.id, **body.model_dump())
    db.add(a)
    db.commit()
    return pay_dict(a)


@router.delete("/payment-accounts/{aid}")
def delete_pay(aid: int, p: Provider = Depends(current_provider), db: Session = Depends(get_db)):
    db.delete(_own(db, PaymentAccount, aid, p))
    db.commit()
    return {"deleted": True}


# ---------- bookings ----------
def booking_dict(b: Booking) -> dict:
    return {"id": b.id, "service_id": b.service_id, "service_title": b.service.title, "kind": b.service.kind,
            "customer_name": b.customer_name, "customer_phone": b.customer_phone,
            "starts_at": b.starts_at.isoformat(), "ends_at": b.ends_at.isoformat(), "seats": b.seats,
            "status": b.status, "paid_amount": b.paid_amount, "price": b.service.price * b.seats,
            "notes": b.notes, "created_at": b.created_at.isoformat()}


@router.get("/bookings")
def list_bookings(status: str | None = None, day: str | None = None, p: Provider = Depends(current_provider),
                  db: Session = Depends(get_db)):
    q = select(Booking).where(Booking.provider_id == p.id).order_by(Booking.starts_at)
    if status:
        q = q.where(Booking.status == status)
    if day:
        try:
            d = datetime.strptime(day, "%Y-%m-%d")
        except ValueError:
            raise HTTPException(422, "صيغة اليوم YYYY-MM-DD")
        q = q.where(Booking.starts_at >= d, Booking.starts_at < d + timedelta(days=1))
    return [booking_dict(b) for b in db.scalars(q).all()]


@router.patch("/bookings/{bid}")
def update_booking(bid: int, body: BookingUpdate, p: Provider = Depends(current_provider),
                   db: Session = Depends(get_db)):
    b = _own(db, Booking, bid, p)
    if body.status:
        if body.status not in TRANSITIONS.get(b.status, set()):
            raise HTTPException(409, f"لا يمكن الانتقال من {b.status} إلى {body.status}")
        b.status = body.status
    if body.paid_amount is not None:
        if body.paid_amount > b.service.price * b.seats:
            raise HTTPException(422, "المدفوع أكبر من المطلوب")
        b.paid_amount = body.paid_amount
    db.commit()
    return booking_dict(b)


# ---------- reviews ----------
@router.get("/reviews")
def list_reviews(p: Provider = Depends(current_provider), db: Session = Depends(get_db)):
    rows = db.scalars(select(Review).where(Review.provider_id == p.id).order_by(Review.id.desc())).all()
    return [{"id": r.id, "first_name": r.first_name, "rating": r.rating, "text": r.text, "status": r.status}
            for r in rows]


@router.patch("/reviews/{rid}")
def moderate_review(rid: int, body: ReviewModerate, p: Provider = Depends(current_provider),
                    db: Session = Depends(get_db)):
    r = _own(db, Review, rid, p)
    r.status = body.status
    db.commit()
    return {"id": r.id, "status": r.status}


# ---------- stats ----------
@router.get("/stats")
def stats(p: Provider = Depends(current_provider), db: Session = Depends(get_db)):
    now = now_local()
    day0 = datetime.combine(now.date(), time.min)
    month0 = day0.replace(day=1)
    next_month = (month0 + timedelta(days=32)).replace(day=1)
    today = db.scalar(select(func.count(Booking.id)).where(
        Booking.provider_id == p.id, Booking.status.in_(ACTIVE),
        Booking.starts_at >= day0, Booking.starts_at < day0 + timedelta(days=1)))
    pending = db.scalar(select(func.count(Booking.id)).where(Booking.provider_id == p.id, Booking.status == "pending"))
    revenue = db.scalar(select(func.coalesce(func.sum(Booking.paid_amount), 0)).where(
        Booking.provider_id == p.id, Booking.status.in_(("confirmed", "completed")),
        Booking.starts_at >= month0, Booking.starts_at < next_month))
    ev = db.scalar(select(Service).where(Service.provider_id == p.id, Service.kind == "event", Service.active.is_(True),
                                         Service.starts_at >= now).order_by(Service.starts_at))
    return {"today": today, "pending": pending, "month_revenue": revenue,
            "next_event": service_dict(db, ev) if ev else None}
