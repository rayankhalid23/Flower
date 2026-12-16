"""إعدادات النشر."""
from datetime import timezone

import pytest

from app import config

from .conftest import at, book, make_session, open_all_week, tomorrow


def test_db_url_normalized():
    for raw in ("postgres://u:p@h/db", "postgresql://u:p@h/db"):
        assert config.normalize_db_url(raw) == "postgresql+psycopg://u:p@h/db"
    assert config.normalize_db_url("sqlite:///x.db") == "sqlite:///x.db"


@pytest.mark.parametrize("secret", [None, "", "short"])
def test_production_requires_strong_secret(secret):
    with pytest.raises(RuntimeError):
        config.resolve_secret("production", secret)
    assert config.resolve_secret("production", "x" * 32) == "x" * 32


def test_timezone_aware_times_are_converted(client, sara):
    open_all_week(client, sara)
    s = make_session(client, sara)
    r = client.post("/api/provider/services", headers=sara, json={
        "kind": "event", "title": "ورشة", "capacity": 2, "starts_at": "2099-01-01T10:00:00Z"})
    assert r.status_code == 201 and r.json()["starts_at"] == "2099-01-01T12:00:00"
    utc = at(tomorrow(), "08:00").replace(tzinfo=timezone.utc)  # = 10:00 بتوقيت ليبيا
    r = book(client, "sara", s["id"], utc)
    assert r.status_code == 201 and r.json()["starts_at"].endswith("T10:00:00")


def test_long_first_name_review(client, sara):
    open_all_week(client, sara)
    s = make_session(client, sara)
    tok = book(client, "sara", s["id"], at(tomorrow(), "10:00"), name="م" * 70).json()["tracking_token"]
    bid = client.get("/api/provider/bookings", headers=sara).json()[0]["id"]
    for st in ("confirmed", "completed"):
        client.patch(f"/api/provider/bookings/{bid}", headers=sara, json={"status": st})
    assert client.post(f"/api/bookings/track/{tok}/review", json={"rating": 5}).status_code == 201
    assert len(client.get("/api/provider/reviews", headers=sara).json()[0]["first_name"]) == 40
