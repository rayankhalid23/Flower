import io
from pathlib import Path

import pytest
from PIL import Image

from app import config

from .conftest import at, make_event, make_session, tomorrow, book, open_all_week


# ---------- profile ----------
def test_profile_update_and_section_merge(client, sara):
    r = client.patch("/api/provider/profile", headers=sara, json={
        "bio": "مصوّرة", "city": "طرابلس", "theme": "rose", "cover": "grad", "button_text": "تواصل معي",
        "whatsapp": "+218911111111", "sections": {"reviews": False}})
    assert r.status_code == 200
    j = r.json()
    assert (j["theme"], j["cover"], j["button_text"], j["whatsapp"]) == ("rose", "grad", "تواصل معي", "0911111111")
    assert j["sections"] == {"works": True, "services": True, "reviews": False, "contact": True}
    assert client.get("/api/provider/profile", headers=sara).json()["theme"] == "rose"


@pytest.mark.parametrize("payload", [
    {"theme": "neon"}, {"cover": "wave"}, {"sections": {"hack": True}}, {"whatsapp": "123"},
    {"name": "x"}, {"button_text": "x" * 31},
])
def test_profile_validation(client, sara, payload):
    assert client.patch("/api/provider/profile", headers=sara, json=payload).status_code == 422


def test_profile_cannot_change_slug_or_status(client, sara):
    client.patch("/api/provider/profile", headers=sara, json={"slug": "hacked", "status": "active"})
    p = client.get("/api/provider/profile", headers=sara).json()
    assert p["slug"] == "sara" and p["status"] == "trial"


# ---------- services ----------
def test_service_create_session_and_event(client, sara):
    s = make_session(client, sara, price=120, deposit=20, duration=45)
    e = make_event(client, sara, capacity=10)
    assert s["kind"] == "session" and s["capacity"] is None and s["starts_at"] is None
    assert e["kind"] == "event" and e["capacity"] == 10 and e["seats_taken"] == 0
    assert len(client.get("/api/provider/services", headers=sara).json()) == 2


@pytest.mark.parametrize("payload", [
    {"kind": "event", "title": "ورشة", "starts_at": "2099-01-01T10:00:00"},   # بلا مقاعد
    {"kind": "event", "title": "ورشة", "capacity": 5},                          # بلا موعد
    {"kind": "session", "title": "جلسة", "price": 10, "deposit": 20},           # عربون أكبر
    {"kind": "session", "title": "جلسة", "duration_min": 5},
    {"kind": "session", "title": "ج"},
    {"kind": "other", "title": "جلسة"},
    {"kind": "session", "title": "جلسة", "price": -1},
])
def test_service_validation(client, sara, payload):
    assert client.post("/api/provider/services", headers=sara, json=payload).status_code == 422


def test_event_in_past_rejected(client, sara):
    r = client.post("/api/provider/services", headers=sara, json={
        "kind": "event", "title": "قديمة", "capacity": 5, "starts_at": "2020-01-01T10:00:00"})
    assert r.status_code == 422


def test_session_ignores_capacity_fields(client, sara):
    r = client.post("/api/provider/services", headers=sara, json={
        "kind": "session", "title": "جلسة", "capacity": 99, "starts_at": "2099-01-01T10:00:00"})
    assert r.status_code == 201 and r.json()["capacity"] is None and r.json()["starts_at"] is None


def test_service_update_and_kind_locked(client, sara):
    s = make_session(client, sara)
    body = {"kind": "session", "title": "جديد", "price": 250, "duration_min": 90}
    r = client.put(f"/api/provider/services/{s['id']}", headers=sara, json=body)
    assert r.status_code == 200 and r.json()["title"] == "جديد" and r.json()["price"] == 250
    r = client.put(f"/api/provider/services/{s['id']}", headers=sara,
                   json={"kind": "event", "title": "x1", "capacity": 3, "starts_at": "2099-01-01T10:00:00"})
    assert r.status_code == 422


def test_event_capacity_cannot_drop_below_booked(client, sara):
    e = make_event(client, sara, capacity=5)
    assert book(client, "sara", e["id"], seats=3).status_code == 201
    r = client.put(f"/api/provider/services/{e['id']}", headers=sara, json={
        "kind": "event", "title": "ورشة", "capacity": 2, "starts_at": e["starts_at"], "duration_min": 120})
    assert r.status_code == 409


def test_delete_service_without_and_with_bookings(client, sara):
    open_all_week(client, sara)
    a, b = make_session(client, sara, title="خدمة أ"), make_session(client, sara, title="خدمة ب")
    assert client.delete(f"/api/provider/services/{a['id']}", headers=sara).json() == {
        "deleted": True, "deactivated": False}
    assert book(client, "sara", b["id"], at(tomorrow(), "10:00")).status_code == 201
    assert client.delete(f"/api/provider/services/{b['id']}", headers=sara).json()["deactivated"] is True
    rows = client.get("/api/provider/services", headers=sara).json()
    assert len(rows) == 1 and rows[0]["active"] is False
    assert client.delete("/api/provider/services/9999", headers=sara).status_code == 404


# ---------- availability ----------
def test_availability_replace_and_validate(client, sara):
    r = client.put("/api/provider/availability", headers=sara, json=[
        {"weekday": 0, "start_time": "09:00", "end_time": "12:00"},
        {"weekday": 2, "start_time": "14:00", "end_time": "18:00"}])
    assert r.status_code == 200 and len(r.json()) == 2
    r = client.put("/api/provider/availability", headers=sara,
                   json=[{"weekday": 4, "start_time": "10:00", "end_time": "11:00"}])
    assert [x["weekday"] for x in r.json()] == [4]
    for bad in ({"weekday": 7, "start_time": "09:00", "end_time": "10:00"},
                {"weekday": 1, "start_time": "9:00", "end_time": "10:00"},
                {"weekday": 1, "start_time": "12:00", "end_time": "10:00"},
                {"weekday": 1, "start_time": "25:00", "end_time": "26:00"}):
        assert client.put("/api/provider/availability", headers=sara, json=[bad]).status_code == 422
    assert len(client.get("/api/provider/availability", headers=sara).json()) == 1  # الفاشل لم يمسح شيئاً


# ---------- works ----------
def test_works_crud_and_order(client, sara):
    w1 = client.post("/api/provider/works", headers=sara, json={"title": "ب", "sort_order": 2}).json()
    w2 = client.post("/api/provider/works", headers=sara, json={"title": "أ", "sort_order": 1,
                                                                 "media_url": "https://x.com/a.jpg"}).json()
    assert [w["title"] for w in client.get("/api/provider/works", headers=sara).json()] == ["أ", "ب"]
    r = client.put(f"/api/provider/works/{w1['id']}", headers=sara, json={"title": "ب2", "visible": False})
    assert r.status_code == 200 and r.json()["visible"] is False
    assert client.delete(f"/api/provider/works/{w2['id']}", headers=sara).status_code == 200
    assert len(client.get("/api/provider/works", headers=sara).json()) == 1


@pytest.mark.parametrize("url", ["javascript:alert(1)", "ftp://x/y.jpg", "file:///c/x.jpg", "data:text/html,hi"])
def test_work_rejects_unsafe_media_url(client, sara, url):
    assert client.post("/api/provider/works", headers=sara, json={"title": "x", "media_url": url}).status_code == 422


def test_work_accepts_local_media_path(client, sara):
    assert client.post("/api/provider/works", headers=sara,
                       json={"title": "x", "media_url": "/media/1/a.webp"}).status_code == 201


# ---------- uploads ----------
def _png(size=(3000, 2000)):
    buf = io.BytesIO()
    Image.new("RGB", size, (20, 90, 80)).save(buf, "PNG")
    return buf.getvalue()


def test_upload_image_converted_and_resized(client, sara):
    r = client.post("/api/provider/uploads", headers=sara, files={"file": ("a.png", _png(), "image/png")})
    assert r.status_code == 201
    url = r.json()["url"]
    assert url.startswith("/media/") and url.endswith(".webp")
    saved = Path(config.UPLOAD_DIR) / url.removeprefix("/media/")
    assert saved.exists() and max(Image.open(saved).size) <= 1600
    assert client.get(url).status_code == 200


def test_upload_rejects_non_image_and_oversize_and_anonymous(client, sara):
    assert client.post("/api/provider/uploads", headers=sara,
                       files={"file": ("a.txt", b"hello", "text/plain")}).status_code == 415
    big = b"0" * (config.MAX_UPLOAD_BYTES + 10)
    assert client.post("/api/provider/uploads", headers=sara,
                       files={"file": ("a.png", big, "image/png")}).status_code == 413
    assert client.post("/api/provider/uploads", files={"file": ("a.png", _png((10, 10)), "image/png")}).status_code == 401


# ---------- payment accounts ----------
def test_payment_accounts(client, sara):
    r = client.post("/api/provider/payment-accounts", headers=sara, json={
        "kind": "bank", "holder_name": "سارة المبروك", "bank": "الجمهورية", "iban": "LY00 1234"})
    assert r.status_code == 201
    assert len(client.get("/api/provider/payment-accounts", headers=sara).json()) == 1
    assert client.post("/api/provider/payment-accounts", headers=sara,
                       json={"kind": "crypto", "holder_name": "سارة"}).status_code == 422
    assert client.delete(f"/api/provider/payment-accounts/{r.json()['id']}", headers=sara).status_code == 200
    assert client.get("/api/provider/payment-accounts", headers=sara).json() == []


# ---------- stats ----------
def test_stats_counts(client, sara):
    open_all_week(client, sara)
    s = make_session(client, sara, price=100)
    e = make_event(client, sara, capacity=4, price=50)
    st = client.get("/api/provider/stats", headers=sara).json()
    assert st["today"] == 0 and st["pending"] == 0 and st["month_revenue"] == 0
    assert st["next_event"]["id"] == e["id"] and st["next_event"]["seats_taken"] == 0
    assert book(client, "sara", s["id"], at(tomorrow(), "10:00")).status_code == 201
    assert book(client, "sara", e["id"], seats=2, phone="0955555555").status_code == 201
    st = client.get("/api/provider/stats", headers=sara).json()
    assert st["pending"] == 2 and st["next_event"]["seats_taken"] == 2
