import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


def normalize_db_url(url: str) -> str:
    """Render وأمثاله يعطون postgres:// أو postgresql:// ؛ SQLAlchemy يحتاج تحديد psycopg."""
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


def resolve_secret(env: str, secret: str | None) -> str:
    """في الإنتاج لا نقبل المفتاح الافتراضي (المستودع عام)."""
    if env == "production" and (not secret or len(secret) < 32):
        raise RuntimeError("SECRET_KEY (32 حرفاً على الأقل) إلزامي في الإنتاج")
    return secret or "dev-only-change-me"


APP_ENV = os.getenv("APP_ENV", "development")
DATABASE_URL = normalize_db_url(os.getenv("DATABASE_URL", f"sqlite:///{BASE_DIR / 'freelancer.db'}"))
SECRET_KEY = resolve_secret(APP_ENV, os.getenv("SECRET_KEY"))
TOKEN_HOURS = int(os.getenv("TOKEN_HOURS", "720"))
PBKDF2_ITERS = int(os.getenv("PBKDF2_ITERS", "200000"))
TRIAL_DAYS = int(os.getenv("TRIAL_DAYS", "30"))
UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", str(BASE_DIR / "uploads")))
MAX_UPLOAD_BYTES = 5 * 1024 * 1024
WEB_DIR = Path(os.getenv("WEB_DIR", str(BASE_DIR.parent / "design")))
LIBYA_UTC_OFFSET_HOURS = 2  # ليبيا UTC+2 بلا توقيت صيفي

RESERVED_SLUGS = {
    "admin", "api", "app", "login", "signup", "landing", "dashboard", "customize", "www",
    "p", "u", "static", "media", "help", "support", "about", "terms", "privacy",
    "freelancer", "platform", "root", "index", "me", "settings",
}
THEMES = {"green", "sand", "blue", "rose", "ink"}
COVERS = {"orb", "grad", "solid", "image"}
LAYOUTS = {"grid", "large", "slider", "list"}
METHODS = {"online", "whatsapp", "both"}
# إعدادات التخصيص (عمود JSON واحد) وقيمها الافتراضية
SETTINGS_DEFAULTS = {
    "logo_url": None, "cover_url": None, "works_layout": "grid", "booking_method": "online", "auto_confirm": False,
    "min_notice_hours": 0, "max_days_ahead": 60, "allow_cancel": True, "cancel_hours": 24, "terms": [],
    "thanks_message": "", "instagram": "", "facebook": "", "tiktok": "", "address": "", "map_url": "",
    "hours_text": "",
}
SECTIONS = {"works", "services", "reviews", "contact"}
