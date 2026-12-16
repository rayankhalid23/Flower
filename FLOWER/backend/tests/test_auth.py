import pytest

from app.security import hash_pin, normalize_phone, verify_pin

from .conftest import PIN, signup


@pytest.mark.parametrize("raw,expected", [
    ("0912345678", "0912345678"), ("+218912345678", "0912345678"), ("218912345678", "0912345678"),
    ("00218912345678", "0912345678"), ("912345678", "0912345678"), ("091 234 5678", "0912345678"),
    ("0812345678", None), ("12345", None), ("", None), ("abcdefghij", None),
])
def test_normalize_phone(raw, expected):
    assert normalize_phone(raw) == expected


def test_pin_hash_roundtrip_and_salt():
    h1, h2 = hash_pin("123456"), hash_pin("123456")
    assert h1 != h2 and "123456" not in h1
    assert verify_pin("123456", h1) and not verify_pin("654321", h1)
    assert not verify_pin("123456", "garbage")


def test_signup_ok(client):
    r = client.post("/api/auth/signup", json={"name": "سارة", "phone": "0911111111", "pin": PIN, "slug": "Sara"})
    assert r.status_code == 201
    j = r.json()
    assert j["token"] and j["provider"]["slug"] == "sara" and j["provider"]["status"] == "trial"
    assert j["provider"]["trial_ends_at"]


def test_signup_duplicate_phone_even_other_format(client, sara):
    r = client.post("/api/auth/signup", json={"name": "سارة ٢", "phone": "+218911111111", "pin": PIN, "slug": "sara2"})
    assert r.status_code == 409


def test_signup_duplicate_slug(client, sara):
    r = client.post("/api/auth/signup", json={"name": "ثانية", "phone": "0955555555", "pin": PIN, "slug": "sara"})
    assert r.status_code == 409


@pytest.mark.parametrize("payload", [
    {"slug": "admin"}, {"slug": "api"}, {"slug": "ab"}, {"slug": "Bad Slug"}, {"slug": "-abc"},
    {"slug": "x" * 31}, {"pin": "123"}, {"pin": "abcdef"}, {"phone": "12345"}, {"name": "x"},
])
def test_signup_validation(client, payload):
    base = {"name": "سارة", "phone": "0911111111", "pin": PIN, "slug": "sara"}
    r = client.post("/api/auth/signup", json={**base, **payload})
    assert r.status_code == 422


def test_login_ok_and_formats(client, sara):
    for phone in ("0911111111", "+218911111111"):
        r = client.post("/api/auth/login", json={"phone": phone, "pin": PIN})
        assert r.status_code == 200 and r.json()["provider"]["slug"] == "sara"


def test_login_wrong_pin_unknown_user(client, sara):
    assert client.post("/api/auth/login", json={"phone": "0911111111", "pin": "000000"}).status_code == 401
    assert client.post("/api/auth/login", json={"phone": "0999999999", "pin": PIN}).status_code == 401


def test_login_lockout_after_five_failures(client, sara):
    for _ in range(5):
        assert client.post("/api/auth/login", json={"phone": "0911111111", "pin": "000000"}).status_code == 401
    assert client.post("/api/auth/login", json={"phone": "0911111111", "pin": PIN}).status_code == 429


def test_me(client, sara):
    assert client.get("/api/me").status_code == 401
    assert client.get("/api/me", headers={"Authorization": "Bearer nope"}).status_code == 401
    j = client.get("/api/me", headers=sara).json()
    assert j["phone"] == "0911111111" and j["provider"]["slug"] == "sara" and not j["is_admin"]


def test_slug_check(client, sara):
    chk = lambda s: client.get("/api/auth/slug-check", params={"slug": s}).json()
    assert chk("fresh-one") == {"available": True, "reason": "ok"}
    assert chk("sara")["reason"] == "taken"
    assert chk("admin")["reason"] == "reserved"
    assert chk("A!")["reason"] == "invalid"


def test_provider_routes_require_auth(client):
    for path in ("/api/provider/profile", "/api/provider/services", "/api/provider/bookings",
                 "/api/provider/works", "/api/provider/stats"):
        assert client.get(path).status_code == 401


def test_signup_creates_independent_providers(client, sara, omar):
    a = client.get("/api/provider/profile", headers=sara).json()
    b = client.get("/api/provider/profile", headers=omar).json()
    assert a["slug"] == "sara" and b["slug"] == "omar" and a["id"] != b["id"]


def test_health(client):
    assert client.get("/api/health").json() == {"ok": True}
