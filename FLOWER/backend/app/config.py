import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{BASE_DIR / 'freelancer.db'}")
SECRET_KEY = os.getenv("SECRET_KEY", "dev-only-change-me")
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
COVERS = {"orb", "grad", "solid"}
SECTIONS = {"works", "services", "reviews", "contact"}
