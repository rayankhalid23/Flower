import os
import tempfile
from datetime import datetime, time, timedelta
from pathlib import Path

_tmp = Path(tempfile.mkdtemp(prefix="fp_tests_"))
# TEST_DATABASE_URL يشغّل نفس الاختبارات على Postgres (قاعدة مؤقتة: تُمسح جداولها)
os.environ["DATABASE_URL"] = os.getenv("TEST_DATABASE_URL") or f"sqlite:///{_tmp / 'test.db'}"
os.environ["UPLOAD_DIR"] = str(_tmp / "uploads")
os.environ["PBKDF2_ITERS"] = "1000"
os.environ["SECRET_KEY"] = "test-secret-key-at-least-32-bytes-long-xx"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.database import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import User  # noqa: E402
from app.routers import auth as auth_router  # noqa: E402
from app.security import hash_pin  # noqa: E402
from app.timeutil import now_local  # noqa: E402


@pytest.fixture(autouse=True)
def fresh_db():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    auth_router._fails.clear()
    yield


@pytest.fixture
def client():
    return TestClient(app)


PIN = "123456"


def signup(client, phone="0911111111", slug="sara", name="سارة المبروك", field="تصوير"):
    r = client.post("/api/auth/signup", json={"name": name, "phone": phone, "pin": PIN, "slug": slug, "field": field})
    assert r.status_code == 201, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture
def sara(client):
    return signup(client)


@pytest.fixture
def omar(client):
    return signup(client, phone="0922222222", slug="omar", name="عمر الترهوني", field="تدريب")


@pytest.fixture
def admin(client):
    with SessionLocal() as db:
        db.add(User(phone="0933333333", pin_hash=hash_pin(PIN), is_platform_admin=True))
        db.commit()
    r = client.post("/api/auth/login", json={"phone": "0933333333", "pin": PIN})
    return {"Authorization": f"Bearer {r.json()['token']}"}


def tomorrow():
    return (now_local() + timedelta(days=1)).date()


def at(day, hhmm):
    h, m = hhmm.split(":")
    return datetime.combine(day, time(int(h), int(m)))


def open_all_week(client, headers, start="09:00", end="17:00"):
    rows = [{"weekday": d, "start_time": start, "end_time": end} for d in range(7)]
    r = client.put("/api/provider/availability", json=rows, headers=headers)
    assert r.status_code == 200, r.text


def make_session(client, headers, title="جلسة تصوير", price=100, deposit=0, duration=60):
    r = client.post("/api/provider/services", headers=headers, json={
        "kind": "session", "title": title, "price": price, "deposit": deposit, "duration_min": duration})
    assert r.status_code == 201, r.text
    return r.json()


def make_event(client, headers, title="ورشة", capacity=3, price=50, when=None):
    when = when or at(tomorrow(), "18:00")
    r = client.post("/api/provider/services", headers=headers, json={
        "kind": "event", "title": title, "price": price, "capacity": capacity,
        "starts_at": when.isoformat(), "duration_min": 120})
    assert r.status_code == 201, r.text
    return r.json()


def book(client, slug, service_id, starts_at=None, seats=1, phone="0944444444", name="منى الفيتوري"):
    body = {"service_id": service_id, "name": name, "phone": phone, "seats": seats}
    if starts_at:
        body["starts_at"] = starts_at.isoformat()
    return client.post(f"/api/p/{slug}/bookings", json=body)
