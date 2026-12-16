"""عزل المزوّدين + الأدمن + الصفحة العامة. شبيه بـ test_tenant_isolation في متجري."""
from .conftest import at, book, make_event, make_session, open_all_week, tomorrow


def _setup_both(client, sara, omar):
    open_all_week(client, sara)
    open_all_week(client, omar)
    s_sara = make_session(client, sara, title="خدمة سارة")
    s_omar = make_session(client, omar, title="خدمة عمر")
    w_sara = client.post("/api/provider/works", headers=sara, json={"title": "عمل سارة"}).json()
    client.post("/api/provider/works", headers=omar, json={"title": "عمل عمر"})
    pay = client.post("/api/provider/payment-accounts", headers=sara,
                      json={"holder_name": "سارة المبروك", "iban": "LY1"}).json()
    book(client, "sara", s_sara["id"], at(tomorrow(), "10:00"))
    book(client, "omar", s_omar["id"], at(tomorrow(), "10:00"), phone="0955555555")
    return s_sara, s_omar, w_sara, pay


def test_lists_are_scoped(client, sara, omar):
    _setup_both(client, sara, omar)
    for path, key in (("services", "title"), ("works", "title"), ("bookings", "service_title")):
        a = [x[key] for x in client.get(f"/api/provider/{path}", headers=sara).json()]
        b = [x[key] for x in client.get(f"/api/provider/{path}", headers=omar).json()]
        assert a and b and not (set(a) & set(b)), path
    assert client.get("/api/provider/payment-accounts", headers=omar).json() == []


def test_cannot_touch_other_providers_records(client, sara, omar):
    s_sara, _, w_sara, pay = _setup_both(client, sara, omar)
    sara_booking = client.get("/api/provider/bookings", headers=sara).json()[0]["id"]
    svc_body = {"kind": "session", "title": "اختراق"}
    checks = [
        client.put(f"/api/provider/services/{s_sara['id']}", headers=omar, json=svc_body),
        client.delete(f"/api/provider/services/{s_sara['id']}", headers=omar),
        client.put(f"/api/provider/works/{w_sara['id']}", headers=omar, json={"title": "x"}),
        client.delete(f"/api/provider/works/{w_sara['id']}", headers=omar),
        client.delete(f"/api/provider/payment-accounts/{pay['id']}", headers=omar),
        client.patch(f"/api/provider/bookings/{sara_booking}", headers=omar, json={"status": "confirmed"}),
    ]
    assert [c.status_code for c in checks] == [404] * 6
    still = client.get("/api/provider/services", headers=sara).json()
    assert still[0]["title"] == "خدمة سارة"
    assert client.get("/api/provider/bookings", headers=sara).json()[0]["status"] == "pending"


def test_review_moderation_is_scoped(client, sara, omar):
    open_all_week(client, sara)
    s = make_session(client, sara)
    tok = book(client, "sara", s["id"], at(tomorrow(), "10:00")).json()["tracking_token"]
    bid = client.get("/api/provider/bookings", headers=sara).json()[0]["id"]
    for st in ("confirmed", "completed"):
        client.patch(f"/api/provider/bookings/{bid}", headers=sara, json={"status": st})
    client.post(f"/api/bookings/track/{tok}/review", json={"rating": 4})
    rid = client.get("/api/provider/reviews", headers=sara).json()[0]["id"]
    assert client.patch(f"/api/provider/reviews/{rid}", headers=omar, json={"status": "approved"}).status_code == 404
    assert client.get("/api/provider/reviews", headers=omar).json() == []


def test_body_cannot_inject_provider_id(client, sara, omar):
    omar_id = client.get("/api/provider/profile", headers=omar).json()["id"]
    r = client.post("/api/provider/services", headers=sara,
                    json={"kind": "session", "title": "حقن", "provider_id": omar_id})
    assert r.status_code == 201
    assert client.get("/api/provider/services", headers=omar).json() == []
    assert len(client.get("/api/provider/services", headers=sara).json()) == 1


def test_cannot_book_other_providers_service_via_slug(client, sara, omar):
    open_all_week(client, omar)
    s_omar = make_session(client, omar)
    assert book(client, "sara", s_omar["id"], at(tomorrow(), "10:00")).status_code == 404


def test_stats_are_scoped(client, sara, omar):
    _setup_both(client, sara, omar)
    assert client.get("/api/provider/stats", headers=sara).json()["pending"] == 1
    assert client.get("/api/provider/stats", headers=omar).json()["pending"] == 1


def test_tracking_token_is_not_guessable_across_providers(client, sara, omar):
    _setup_both(client, sara, omar)
    sara_tok = client.get("/api/provider/bookings", headers=sara).json()[0]["id"]
    assert client.get(f"/api/bookings/track/{sara_tok}").status_code == 404  # المعرّف الرقمي ليس توكن


# ---------- public page ----------
def test_public_page_content_and_hidden_things(client, sara):
    open_all_week(client, sara)
    make_session(client, sara, title="ظاهرة")
    hidden = make_session(client, sara, title="مخفية")
    client.put(f"/api/provider/services/{hidden['id']}", headers=sara,
               json={"kind": "session", "title": "مخفية", "active": False})
    client.post("/api/provider/works", headers=sara, json={"title": "ظاهر"})
    client.post("/api/provider/works", headers=sara, json={"title": "مخفي", "visible": False})
    client.patch("/api/provider/profile", headers=sara, json={"whatsapp": "0911111111", "bio": "نبذة"})
    j = client.get("/api/p/sara").json()
    assert [s["title"] for s in j["services"]] == ["ظاهرة"]
    assert [w["title"] for w in j["works"]] == ["ظاهر"]
    assert j["provider"]["whatsapp"] == "0911111111" and j["provider"]["bio"] == "نبذة"
    assert "phone" not in str(j).lower().replace("whatsapp", "")


def test_public_page_respects_section_toggles(client, sara):
    make_session(client, sara)
    client.post("/api/provider/works", headers=sara, json={"title": "ظاهر"})
    client.patch("/api/provider/profile", headers=sara, json={
        "whatsapp": "0911111111", "sections": {"works": False, "services": False, "contact": False}})
    j = client.get("/api/p/sara").json()
    assert j["works"] == [] and j["services"] == [] and j["provider"]["whatsapp"] is None


def test_public_page_hides_past_events_and_unknown_slug(client, sara):
    make_event(client, sara)
    assert len(client.get("/api/p/sara").json()["services"]) == 1
    assert client.get("/api/p/nobody").status_code == 404


def test_public_payment_accounts_only_active(client, sara):
    client.post("/api/provider/payment-accounts", headers=sara, json={"holder_name": "سارة", "iban": "LY1"})
    client.post("/api/provider/payment-accounts", headers=sara, json={"holder_name": "قديم", "active": False})
    accs = client.get("/api/p/sara").json()["payment_accounts"]
    assert [a["holder_name"] for a in accs] == ["سارة"]


# ---------- admin ----------
def test_admin_endpoints_guard(client, sara):
    assert client.get("/api/admin/providers").status_code == 401
    assert client.get("/api/admin/providers", headers=sara).status_code == 403
    assert client.patch("/api/admin/providers/1", headers=sara, json={"status": "active"}).status_code == 403


def test_admin_lists_and_updates(client, sara, omar, admin):
    rows = client.get("/api/admin/providers", headers=admin).json()
    assert {r["slug"] for r in rows} == {"sara", "omar"}
    pid = next(r["id"] for r in rows if r["slug"] == "sara")
    assert client.patch(f"/api/admin/providers/{pid}", headers=admin, json={"status": "active"}).json()["status"] == "active"
    assert client.patch(f"/api/admin/providers/{pid}", headers=admin, json={"status": "weird"}).status_code == 422
    assert client.patch("/api/admin/providers/9999", headers=admin, json={"status": "active"}).status_code == 404
    assert client.get("/api/provider/profile", headers=admin).status_code == 403  # الأدمن ليس مزوّداً


def test_suspend_blocks_everything(client, sara, admin):
    pid = client.get("/api/provider/profile", headers=sara).json()["id"]
    client.patch(f"/api/admin/providers/{pid}", headers=admin, json={"status": "suspended"})
    assert client.get("/api/p/sara").status_code == 404
    assert client.get("/api/provider/services", headers=sara).status_code == 403
    assert client.post("/api/auth/login", json={"phone": "0911111111", "pin": "123456"}).status_code == 403
