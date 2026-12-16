import hashlib
import hmac
import os
import re
from datetime import datetime, timedelta, timezone

import jwt

from . import config

PHONE_RE = re.compile(r"^09\d{8}$")


def hash_pin(pin: str) -> str:
    salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac("sha256", pin.encode(), salt, config.PBKDF2_ITERS)
    return f"{config.PBKDF2_ITERS}${salt.hex()}${dk.hex()}"


def verify_pin(pin: str, stored: str) -> bool:
    try:
        iters, salt, digest = stored.split("$")
        dk = hashlib.pbkdf2_hmac("sha256", pin.encode(), bytes.fromhex(salt), int(iters))
    except ValueError:
        return False
    return hmac.compare_digest(dk.hex(), digest)


def normalize_phone(raw: str) -> str | None:
    """09XXXXXXXX أو +2189XXXXXXXX أو 2189XXXXXXXX أو 9XXXXXXXX → 09XXXXXXXX."""
    digits = re.sub(r"\D", "", raw or "")
    if digits.startswith("00218"):
        digits = digits[5:]
    elif digits.startswith("218"):
        digits = digits[3:]
    if len(digits) == 9 and digits.startswith("9"):
        digits = "0" + digits
    return digits if PHONE_RE.match(digits) else None


def make_token(user_id: int) -> str:
    exp = datetime.now(timezone.utc) + timedelta(hours=config.TOKEN_HOURS)
    return jwt.encode({"sub": str(user_id), "exp": exp}, config.SECRET_KEY, algorithm="HS256")


def read_token(token: str) -> int | None:
    try:
        data = jwt.decode(token, config.SECRET_KEY, algorithms=["HS256"])
        return int(data["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        return None
