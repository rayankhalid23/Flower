"""تخصيص الصفحة: الحقول الجديدة، طريقة الحجز، الشروط، المهلة، وإلغاء العميل."""
from datetime import timedelta

import pytest

from app.timeutil import now_local


@pytest.fixture()
def shop(client):
    r = client.post("/api/auth/signup", json={"name": "سارة", "phone": "0917777777", "pin": "123456",
                                              "slug": "custom-sara", "field": "تصوير"})
    h = {"Authorization": "Bearer " + r.json()["token"]}
    client.put("/api/provider/availability", headers=h,
               json=[{"weekday": d, "start_time": "09:00", "end_time": "17:00"} for d in range(7)])
    sid = client.post("/api/provider/services", headers=h, json={"kind": "session", "title": "جلسة", "price": 10}).json()["id"]
    return h, sid


def tomorrow():
    return (now_local() + timedelta(days=1)).date().isoformat()


def patch(client, h, **body):
    return client.patch("/api/provider/profile", headers=h, json=body)


def book(client, sid, **extra):
    return client.post("/api/p/custom-sara/bookings", json={
        "service_id": sid, "name": "منى", "phone": "0944444444", "starts_at": tomorrow() + "T10:00:00", **extra})


def test_new_accounts_use_photographer_look(client, shop):
    h, _ = shop
    me = client.get("/api/me", headers=h).json()["provider"]
    assert (me["theme"], me["cover"], me["works_layout"]) == ("ink", "grad", "large")


def test_settings_saved_and_validated(client, shop):
    h, _ = shop
    r = patch(client, h, logo_url="/media/a.jpg", cover_url="https://x.com/c.jpg", cover="image",
              works_layout="slider", instagram="@sara.ly", terms=["  شرط  ", ""])
    assert r.status_code == 200, r.text
    p = client.get("/api/p/custom-sara").json()["provider"]
    assert (p["cover"], p["works_layout"], p["instagram"], p["terms"]) == ("image", "slider", "sara.ly", ["شرط"])
    for body in ({"works_layout": "x"}, {"booking_method": "x"}, {"logo_url": "javascript:1"}, {"instagram": "a b"},
                 {"map_url": "http://x"}, {"cancel_hours": 999}, {"terms": ["x"] * 11}):
        assert patch(client, h, **body).status_code == 422, body
    patch(client, h, cover="orb", cover_url=None)
    assert patch(client, h, cover="image").status_code == 422


def test_method_terms_autoconfirm(client, shop):
    h, sid = shop
    assert patch(client, h, booking_method="whatsapp").status_code == 422
    patch(client, h, booking_method="whatsapp", whatsapp="0917777777")
    assert book(client, sid).status_code == 403
    patch(client, h, booking_method="both", auto_confirm=True, terms=["شرط"])
    assert book(client, sid).status_code == 422
    assert book(client, sid, accept_terms=True).json()["status"] == "confirmed"


def test_notice_window_and_cancel(client, shop):
    h, sid = shop
    patch(client, h, min_notice_hours=48)
    assert book(client, sid).status_code == 409
    patch(client, h, min_notice_hours=0, allow_cancel=False)
    url = "/api/bookings/track/" + book(client, sid).json()["tracking_token"]
    assert client.get(url).json()["can_cancel"] is False
    assert client.post(url + "/cancel").status_code == 409
    patch(client, h, allow_cancel=True, cancel_hours=72)
    assert client.post(url + "/cancel").status_code == 409
    patch(client, h, cancel_hours=0)
    assert client.post(url + "/cancel").status_code == 200
    assert book(client, sid).status_code == 201
