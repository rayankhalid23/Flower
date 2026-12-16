import re
from datetime import datetime, timedelta, timezone
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from . import config
from .security import normalize_phone

SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]{2,29}$")
TIME_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


def to_local(v: datetime | None) -> datetime | None:
    """موعد بمنطقة زمنية (مثلاً Z) يُحوَّل لتوقيت ليبيا؛ كل المواعيد تُخزَّن naive محلية."""
    if v and v.tzinfo:
        v = v.astimezone(timezone(timedelta(hours=config.LIBYA_UTC_OFFSET_HOURS))).replace(tzinfo=None)
    return v


def _phone(v: str) -> str:
    n = normalize_phone(v)
    if not n:
        raise ValueError("رقم الهاتف غير صحيح (09XXXXXXXX)")
    return n


def _pin(v: str) -> str:
    if not re.fullmatch(r"\d{6,20}", v or ""):
        raise ValueError("الرقم السري 6 أرقام على الأقل")
    return v


class SignupIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    phone: str
    pin: str
    slug: str
    field: str = Field(default="أخرى", max_length=30)

    _p = field_validator("phone")(_phone)
    _n = field_validator("pin")(_pin)

    @field_validator("slug")
    @classmethod
    def _slug(cls, v):
        v = v.lower().strip()
        if not SLUG_RE.match(v):
            raise ValueError("الرابط: 3–30 حرفاً إنجليزياً صغيراً أو أرقاماً أو شرطة")
        if v in config.RESERVED_SLUGS:
            raise ValueError("هذا الرابط محجوز")
        return v


class LoginIn(BaseModel):
    phone: str
    pin: str
    _p = field_validator("phone")(_phone)


class ProfileUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=80)
    bio: str | None = Field(default=None, max_length=240)
    city: str | None = Field(default=None, max_length=40)
    field: str | None = Field(default=None, max_length=30)
    whatsapp: str | None = None
    theme: str | None = None
    cover: str | None = None
    button_text: str | None = Field(default=None, min_length=2, max_length=30)
    avatar_url: str | None = Field(default=None, max_length=300)
    sections: dict[str, bool] | None = None
    logo_url: str | None = Field(default=None, max_length=300)
    cover_url: str | None = Field(default=None, max_length=300)
    works_layout: str | None = None
    booking_method: str | None = None
    auto_confirm: bool | None = None
    min_notice_hours: int | None = Field(default=None, ge=0, le=168)
    max_days_ahead: int | None = Field(default=None, ge=1, le=365)
    allow_cancel: bool | None = None
    cancel_hours: int | None = Field(default=None, ge=0, le=168)
    terms: list[str] | None = Field(default=None, max_length=10)
    thanks_message: str | None = Field(default=None, max_length=200)
    address: str | None = Field(default=None, max_length=120)
    hours_text: str | None = Field(default=None, max_length=120)
    map_url: str | None = Field(default=None, max_length=300)
    instagram: str | None = Field(default=None, max_length=60)
    facebook: str | None = Field(default=None, max_length=60)
    tiktok: str | None = Field(default=None, max_length=60)

    @field_validator("logo_url", "cover_url")
    @classmethod
    def _image(cls, v):
        if v and not re.fullmatch(r"(https://|/media/)[^'\"()\s<>]*", v):
            raise ValueError("رابط الصورة غير صالح")
        return v or None

    @field_validator("works_layout")
    @classmethod
    def _layout(cls, v):
        if v is not None and v not in config.LAYOUTS:
            raise ValueError("طريقة عرض غير معروفة")
        return v

    @field_validator("booking_method")
    @classmethod
    def _method(cls, v):
        if v is not None and v not in config.METHODS:
            raise ValueError("طريقة حجز غير معروفة")
        return v

    @field_validator("terms")
    @classmethod
    def _terms(cls, v):
        if v is None:
            return v
        if any(len(t) > 200 for t in v):
            raise ValueError("الشرط 200 حرف كحد أقصى")
        return [t.strip() for t in v if t.strip()]

    @field_validator("instagram", "facebook", "tiktok")
    @classmethod
    def _handle(cls, v):
        if v is None:
            return v
        v = v.strip().removeprefix("@")
        if not re.fullmatch(r"[A-Za-z0-9._-]*", v):
            raise ValueError("اكتب اسم المستخدم فقط")
        return v

    @field_validator("map_url")
    @classmethod
    def _map(cls, v):
        if v and not re.fullmatch(r"https://[^'\"\s<>]+", v):
            raise ValueError("رابط الخريطة يبدأ بـ https://")
        return v

    @field_validator("whatsapp")
    @classmethod
    def _wa(cls, v):
        return _phone(v) if v else v

    @field_validator("theme")
    @classmethod
    def _theme(cls, v):
        if v is not None and v not in config.THEMES:
            raise ValueError("لون غير معروف")
        return v

    @field_validator("cover")
    @classmethod
    def _cover(cls, v):
        if v is not None and v not in config.COVERS:
            raise ValueError("نمط غلاف غير معروف")
        return v

    @field_validator("sections")
    @classmethod
    def _sections(cls, v):
        if v is not None and not set(v) <= config.SECTIONS:
            raise ValueError("قسم غير معروف")
        return v


class ServiceIn(BaseModel):
    kind: Literal["session", "event"]
    title: str = Field(min_length=2, max_length=100)
    description: str = Field(default="", max_length=1000)
    price: int = Field(default=0, ge=0, le=1_000_000)
    deposit: int = Field(default=0, ge=0)
    duration_min: int = Field(default=60, ge=10, le=720)
    capacity: int | None = Field(default=None, ge=1, le=500)
    starts_at: datetime | None = None
    location: str = Field(default="", max_length=120)
    active: bool = True

    @field_validator("starts_at")
    @classmethod
    def _local(cls, v):
        return to_local(v)

    @model_validator(mode="after")
    def _check(self):
        if self.deposit > self.price:
            raise ValueError("العربون أكبر من السعر")
        if self.kind == "event":
            if not self.capacity or not self.starts_at:
                raise ValueError("الفعالية تحتاج عدد مقاعد وموعداً")
        else:
            self.capacity = None
            self.starts_at = None
        return self


class AvailabilityRow(BaseModel):
    weekday: int = Field(ge=0, le=6)
    start_time: str
    end_time: str

    @model_validator(mode="after")
    def _check(self):
        if not (TIME_RE.match(self.start_time) and TIME_RE.match(self.end_time)):
            raise ValueError("صيغة الوقت HH:MM")
        if self.start_time >= self.end_time:
            raise ValueError("وقت النهاية يجب أن يكون بعد البداية")
        return self


class WorkIn(BaseModel):
    title: str = Field(min_length=1, max_length=80)
    category: str = Field(default="", max_length=40)
    media_url: str | None = Field(default=None, max_length=300)
    sort_order: int = 0
    visible: bool = True

    @field_validator("media_url")
    @classmethod
    def _url(cls, v):
        if v and not (v.startswith("https://") or v.startswith("http://") or v.startswith("/media/")):
            raise ValueError("رابط الوسائط غير صالح")
        return v


class PaymentAccountIn(BaseModel):
    kind: Literal["bank", "wallet", "cash"] = "bank"
    holder_name: str = Field(min_length=2, max_length=80)
    bank: str = Field(default="", max_length=60)
    iban: str = Field(default="", max_length=40)
    note: str = Field(default="", max_length=160)
    active: bool = True


class BookingUpdate(BaseModel):
    status: Literal["confirmed", "rejected", "cancelled", "completed"] | None = None
    paid_amount: int | None = Field(default=None, ge=0)


class BookingIn(BaseModel):
    service_id: int
    name: str = Field(min_length=2, max_length=80)
    phone: str
    starts_at: datetime | None = None
    seats: int = Field(default=1, ge=1, le=10)
    notes: str = Field(default="", max_length=240)
    accept_terms: bool = False
    _p = field_validator("phone")(_phone)

    @field_validator("starts_at")
    @classmethod
    def _local(cls, v):
        return to_local(v)


class ReviewIn(BaseModel):
    rating: int = Field(ge=1, le=5)
    text: str = Field(default="", max_length=400)


class ReviewModerate(BaseModel):
    status: Literal["approved", "hidden"]


class AdminProviderUpdate(BaseModel):
    status: Literal["trial", "active", "expired", "suspended"]
