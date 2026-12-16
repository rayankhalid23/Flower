import time
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import config
from ..database import get_db
from ..deps import current_user
from ..models import Provider, User
from ..schemas import SLUG_RE, LoginIn, SignupIn
from ..security import hash_pin, make_token, verify_pin
from ..timeutil import now_local

router = APIRouter(prefix="/api", tags=["auth"])

_fails: dict[str, list[float]] = {}
MAX_FAILS, WINDOW = 5, 15 * 60


def _locked(phone: str) -> bool:
    now = time.time()
    _fails[phone] = [t for t in _fails.get(phone, []) if now - t < WINDOW]
    return len(_fails[phone]) >= MAX_FAILS


def profile_dict(p: Provider) -> dict:
    return {
        **p.opts,
        "id": p.id, "slug": p.slug, "name": p.name, "field": p.field, "bio": p.bio, "city": p.city,
        "whatsapp": p.whatsapp, "avatar_url": p.avatar_url, "theme": p.theme, "cover": p.cover,
        "button_text": p.button_text, "sections": p.sections, "status": p.status,
        "trial_ends_at": p.trial_ends_at.isoformat() if p.trial_ends_at else None,
    }


def slug_state(db: Session, slug: str) -> tuple[bool, str]:
    slug = (slug or "").lower().strip()
    if not SLUG_RE.match(slug):
        return False, "invalid"
    if slug in config.RESERVED_SLUGS:
        return False, "reserved"
    if db.scalar(select(Provider.id).where(Provider.slug == slug)):
        return False, "taken"
    return True, "ok"


@router.get("/auth/slug-check")
def slug_check(slug: str, db: Session = Depends(get_db)):
    ok, reason = slug_state(db, slug)
    return {"available": ok, "reason": reason}


@router.post("/auth/signup", status_code=201)
def signup(body: SignupIn, db: Session = Depends(get_db)):
    if db.scalar(select(User.id).where(User.phone == body.phone)):
        raise HTTPException(409, "رقم الهاتف مسجّل مسبقاً")
    ok, reason = slug_state(db, body.slug)
    if not ok:
        raise HTTPException(409, "الرابط مستخدم" if reason == "taken" else "الرابط غير صالح")
    provider = Provider(
        theme="ink", cover="grad", settings={"works_layout": "large"},  # قالب المصوّر
        slug=body.slug, name=body.name.strip(), field=body.field, status="trial",
        trial_ends_at=now_local() + timedelta(days=config.TRIAL_DAYS),
    )
    db.add(provider)
    db.flush()
    user = User(provider_id=provider.id, phone=body.phone, pin_hash=hash_pin(body.pin))
    db.add(user)
    db.commit()
    return {"token": make_token(user.id), "provider": profile_dict(provider)}


@router.post("/auth/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    if _locked(body.phone):
        raise HTTPException(429, "محاولات كثيرة، حاول بعد قليل")
    user = db.scalar(select(User).where(User.phone == body.phone))
    if not user or not verify_pin(body.pin, user.pin_hash):
        _fails.setdefault(body.phone, []).append(time.time())
        raise HTTPException(401, "الهاتف أو الرقم السري غير صحيح")
    _fails.pop(body.phone, None)
    provider = db.get(Provider, user.provider_id) if user.provider_id else None
    if provider and provider.status == "suspended":
        raise HTTPException(403, "الحساب موقوف")
    return {
        "token": make_token(user.id),
        "is_admin": user.is_platform_admin,
        "provider": profile_dict(provider) if provider else None,
    }


@router.get("/me")
def me(user: User = Depends(current_user), db: Session = Depends(get_db)):
    provider = db.get(Provider, user.provider_id) if user.provider_id else None
    return {"phone": user.phone, "is_admin": user.is_platform_admin,
            "provider": profile_dict(provider) if provider else None}
