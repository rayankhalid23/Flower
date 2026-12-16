"""python -m app.cli create-admin 09XXXXXXXX PIN"""
import sys

from .database import Base, SessionLocal, engine
from .models import User
from .security import hash_pin, normalize_phone


def create_admin(phone: str, pin: str) -> None:
    Base.metadata.create_all(engine)
    n = normalize_phone(phone)
    if not n or len(pin) < 6:
        sys.exit("رقم أو رقم سري غير صالح")
    with SessionLocal() as db:
        db.add(User(phone=n, pin_hash=hash_pin(pin), is_platform_admin=True))
        db.commit()
    print("admin created:", n)


if __name__ == "__main__":
    if len(sys.argv) == 4 and sys.argv[1] == "create-admin":
        create_admin(sys.argv[2], sys.argv[3])
    else:
        sys.exit(__doc__)
