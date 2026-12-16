from datetime import timedelta

from app.timeutil import now_local

from .conftest import at, book, make_event, make_session, open_all_week, tomorrow


def slots(client, slug, sid, day=None):
    day = day or tomorrow()
    r = client.get(f"/api/p/{slug}/services/{sid}/slots", params={"day": day.isoformat()})
    assert r.status_code == 200, r.text
    return r.json()["slots"]


# ---------- slots ----------
def test_slots_follow_availability_and_duration(client, sara):
    s = make_session(client, sara, duration=60)
    assert slots(client, "sara", s["id"]) == []  # لا توفر بعد
    client.put("/api/provider/availability", headers=sara, json=[
        {"weekday": d, "start_time": "09:00", "end_time": "12:00"} for d in range(7)])
    assert slots(client, "sara", s["id"]) == ["09:00", "10:00", "11:00"]
    s2 = make_session(client, sara, title="طويلة", duration=90)
    assert slots(client, "sara", s2["id"]) == ["09:00", "10:30"]


def test_slots_exclude_past_today(client, sara):
    open_all_week(client, sara, "00:00", "23:59")
    s = make_session(client, sara, duration=60)
    now = now_local()
    for t in slots(client, "sara", s["id"], now.date()):
        assert at(now.date(), t) > now


def test_slots_bad_inputs(client, sara):
    s = make_session(client, sara)
    e = make_event(client, sara)
    assert client.get(f"/api/p/sara/services/{s['id']}/slots", params={"day": "oops"}).status_code == 422
    assert client.get(f"/api/p/sara/services/{e['id']}/slots", params={"day": "2030-01-01"}).status_code == 404
    assert client.get("/api/p/sara/services/9999/slots", params={"day": "2030-01-01"}).status_code == 404


# ---------- session booking ----------
def test_book_session_and_slot_disappears(client, sara):
    open_all_week(client, sara)
    s = make_session(client, sara, price=100, deposit=30)
    r = book(client, "sara", s["id"], at(tomorrow(), "10:00"))
    assert r.status_code == 201
    j = r.json()
    assert j["status"] == "pending" and j["price"] == 100 and j["deposit"] == 30 and len(j["tracking_token"]) >= 16
    assert "10:00" not in slots(client, "sara", s["id"])


def test_double_booking_blocked(client, sara):
    open_all_week(client, sara)
    s = make_session(client, sara)
    assert book(client, "sara", s["id"], at(tomorrow(), "10:00")).status_code == 201
    assert book(client, "sara", s["id"], at(tomorrow(), "10:00"), phone="0955555555").status_code == 409


def test_overlap_across_services_blocked(client, sara):
    open_all_week(client, sara)
    short = make_session(client, sara, title="قصيرة", duration=60)
    long_ = make_session(client, sara, title="طويلة", duration=120)
    assert book(client, "sara", long_["id"], at(tomorrow(), "09:00")).status_code == 201  # 9-11
    assert book(client, "sara", short["id"], at(tomorrow(), "10:00"), phone="0955555555").status_code == 409
    assert book(client, "sara", short["id"], at(tomorrow(), "11:00"), phone="0955555555").status_code == 201


def test_book_outside_availability_or_off_grid(client, sara):
    open_all_week(client, sara, "09:00", "12:00")
    s = make_session(client, sara)
    assert book(client, "sara", s["id"], at(tomorrow(), "13:00")).status_code == 409
    assert book(client, "sara", s["id"], at(tomorrow(), "10:30")).status_code == 409


def test_book_in_past_and_missing_time(client, sara):
    open_all_week(client, sara)
    s = make_session(client, sara)
    assert book(client, "sara", s["id"], at(now_local().date() - timedelta(days=1), "10:00")).status_code == 409
    assert book(client, "sara", s["id"]).status_code == 422


def test_booking_input_validation(client, sara):
    open_all_week(client, sara)
    s = make_session(client, sara)
    base = {"service_id": s["id"], "starts_at": at(tomorrow(), "10:00").isoformat()}
    assert client.post("/api/p/sara/bookings", json={**base, "name": "منى", "phone": "123"}).status_code == 422
    assert client.post("/api/p/sara/bookings", json={**base, "name": "م", "phone": "0944444444"}).status_code == 422
    assert client.post("/api/p/nobody/bookings", json={**base, "name": "منى", "phone": "0944444444"}).status_code == 404


def test_phone_normalized_on_booking(client, sara):
    open_all_week(client, sara)
    s = make_session(client, sara)
    assert book(client, "sara", s["id"], at(tomorrow(), "10:00"), phone="+218944444444").status_code == 201
    b = client.get("/api/provider/bookings", headers=sara).json()[0]
    assert b["customer_phone"] == "0944444444"


def test_pending_limit_per_phone(client, sara):
    open_all_week(client, sara)
    s = make_session(client, sara)
    for t in ("09:00", "10:00", "11:00"):
        assert book(client, "sara", s["id"], at(tomorrow(), t)).status_code == 201
    assert book(client, "sara", s["id"], at(tomorrow(), "12:00")).status_code == 429
    assert book(client, "sara", s["id"], at(tomorrow(), "12:00"), phone="0966666666").status_code == 201


def test_inactive_service_not_bookable(client, sara):
    open_all_week(client, sara)
    s = make_session(client, sara)
    client.put(f"/api/provider/services/{s['id']}", headers=sara,
               json={"kind": "session", "title": "جلسة تصوير", "active": False})
    assert book(client, "sara", s["id"], at(tomorrow(), "10:00")).status_code == 404


# ---------- event booking ----------
def test_event_seats_and_capacity(client, sara):
    e = make_event(client, sara, capacity=3)
    assert book(client, "sara", e["id"], seats=2).status_code == 201
    assert book(client, "sara", e["id"], seats=2, phone="0955555555").status_code == 409
    assert book(client, "sara", e["id"], seats=1, phone="0955555555").status_code == 201
    assert book(client, "sara", e["id"], seats=1, phone="0966666666").status_code == 409
    pub = client.get("/api/p/sara").json()["services"][0]
    assert pub["capacity"] == 3 and pub["seats_left"] == 0


def test_many_event_bookings_do_not_conflict_in_time(client, sara):
    e = make_event(client, sara, capacity=10)
    for i in range(3):
        assert book(client, "sara", e["id"], phone=f"09777777{i}0").status_code == 201


def test_event_seats_freed_on_cancel_and_reject(client, sara):
    e = make_event(client, sara, capacity=2)
    b1 = book(client, "sara", e["id"], seats=1).json()
    book(client, "sara", e["id"], seats=1, phone="0955555555")
    assert book(client, "sara", e["id"], phone="0966666666").status_code == 409
    bid = client.get("/api/provider/bookings", headers=sara).json()[0]["id"]
    assert client.patch(f"/api/provider/bookings/{bid}", headers=sara, json={"status": "rejected"}).status_code == 200
    assert book(client, "sara", e["id"], phone="0966666666").status_code == 201
    assert b1["status"] == "pending"


# ---------- provider booking management ----------
def test_confirm_flow_and_payment(client, sara):
    open_all_week(client, sara)
    s = make_session(client, sara, price=100)
    book(client, "sara", s["id"], at(tomorrow(), "10:00"))
    bid = client.get("/api/provider/bookings", headers=sara).json()[0]["id"]
    r = client.patch(f"/api/provider/bookings/{bid}", headers=sara, json={"status": "confirmed", "paid_amount": 40})
    assert r.status_code == 200 and r.json()["status"] == "confirmed" and r.json()["paid_amount"] == 40
    assert client.patch(f"/api/provider/bookings/{bid}", headers=sara, json={"paid_amount": 101}).status_code == 422
    assert client.patch(f"/api/provider/bookings/{bid}", headers=sara, json={"status": "completed"}).status_code == 200


def test_invalid_status_transitions(client, sara):
    open_all_week(client, sara)
    s = make_session(client, sara)
    book(client, "sara", s["id"], at(tomorrow(), "10:00"))
    bid = client.get("/api/provider/bookings", headers=sara).json()[0]["id"]
    patch = lambda st: client.patch(f"/api/provider/bookings/{bid}", headers=sara, json={"status": st})
    assert patch("completed").status_code == 409  # لا إتمام قبل التأكيد
    assert patch("rejected").status_code == 200
    assert patch("confirmed").status_code == 409  # المرفوض نهائي
    assert patch("bogus").status_code == 422


def test_cancel_frees_slot(client, sara):
    open_all_week(client, sara)
    s = make_session(client, sara)
    book(client, "sara", s["id"], at(tomorrow(), "10:00"))
    bid = client.get("/api/provider/bookings", headers=sara).json()[0]["id"]
    client.patch(f"/api/provider/bookings/{bid}", headers=sara, json={"status": "confirmed"})
    assert "10:00" not in slots(client, "sara", s["id"])
    client.patch(f"/api/provider/bookings/{bid}", headers=sara, json={"status": "cancelled"})
    assert "10:00" in slots(client, "sara", s["id"])


def test_booking_list_filters(client, sara):
    open_all_week(client, sara)
    s = make_session(client, sara)
    book(client, "sara", s["id"], at(tomorrow(), "10:00"))
    book(client, "sara", s["id"], at(tomorrow() + timedelta(days=1), "10:00"), phone="0955555555")
    ids = client.get("/api/provider/bookings", headers=sara).json()
    client.patch(f"/api/provider/bookings/{ids[0]['id']}", headers=sara, json={"status": "confirmed"})
    q = lambda **p: client.get("/api/provider/bookings", headers=sara, params=p).json()
    assert len(q()) == 2 and len(q(status="confirmed")) == 1 and len(q(status="pending")) == 1
    assert len(q(day=tomorrow().isoformat())) == 1
    assert client.get("/api/provider/bookings", headers=sara, params={"day": "x"}).status_code == 422


# ---------- provider status ----------
def test_expired_provider_page_visible_but_no_bookings(client, sara, admin):
    open_all_week(client, sara)
    s = make_session(client, sara)
    pid = client.get("/api/provider/profile", headers=sara).json()["id"]
    client.patch(f"/api/admin/providers/{pid}", headers=admin, json={"status": "expired"})
    page = client.get("/api/p/sara").json()
    assert page["provider"]["accepting_bookings"] is False
    assert book(client, "sara", s["id"], at(tomorrow(), "10:00")).status_code == 403


# ---------- tracking + reviews ----------
def _confirmed_booking(client, sara, complete=False):
    open_all_week(client, sara)
    s = make_session(client, sara)
    tok = book(client, "sara", s["id"], at(tomorrow(), "10:00")).json()["tracking_token"]
    bid = client.get("/api/provider/bookings", headers=sara).json()[0]["id"]
    client.patch(f"/api/provider/bookings/{bid}", headers=sara, json={"status": "confirmed"})
    if complete:
        client.patch(f"/api/provider/bookings/{bid}", headers=sara, json={"status": "completed"})
    return tok


def test_tracking_shows_status_without_phone(client, sara):
    tok = _confirmed_booking(client, sara)
    j = client.get(f"/api/bookings/track/{tok}").json()
    assert j["status"] == "confirmed" and j["customer_first_name"] == "منى" and j["provider"]["slug"] == "sara"
    assert "phone" not in str(j).lower() and "0944444444" not in str(j)
    assert client.get("/api/bookings/track/unknown-token").status_code == 404


def test_review_requires_completed_then_moderation(client, sara):
    tok = _confirmed_booking(client, sara)
    rv = lambda: client.post(f"/api/bookings/track/{tok}/review", json={"rating": 5, "text": "ممتازة"})
    assert rv().status_code == 409  # لم تكتمل
    bid = client.get("/api/provider/bookings", headers=sara).json()[0]["id"]
    client.patch(f"/api/provider/bookings/{bid}", headers=sara, json={"status": "completed"})
    assert client.post(f"/api/bookings/track/{tok}/review", json={"rating": 9}).status_code == 422
    assert rv().status_code == 201 and rv().status_code == 409
    assert client.get("/api/p/sara").json()["reviews"] == []  # pending لا تظهر
    rid = client.get("/api/provider/reviews", headers=sara).json()[0]["id"]
    client.patch(f"/api/provider/reviews/{rid}", headers=sara, json={"status": "approved"})
    pub = client.get("/api/p/sara").json()["reviews"]
    assert pub == [{"first_name": "منى", "rating": 5, "text": "ممتازة"}]
    client.patch(f"/api/provider/reviews/{rid}", headers=sara, json={"status": "hidden"})
    assert client.get("/api/p/sara").json()["reviews"] == []
