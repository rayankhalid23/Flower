"""تكامل كامل: من التسجيل حتى ظهور التقييم في الصفحة العامة، عبر الـAPI فقط."""
from .conftest import at, tomorrow


def test_full_journey(client):
    # 1) تسجيل مزوّدة
    r = client.post("/api/auth/signup", json={"name": "سارة المبروك", "phone": "0911111111", "pin": "123456",
                                              "slug": "sara", "field": "تصوير"})
    h = {"Authorization": f"Bearer {r.json()['token']}"}

    # 2) تخصيص الصفحة + أعمال + خدمات + توفر + حساب دفع
    client.patch("/api/provider/profile", headers=h, json={
        "bio": "مصوّرة بورتريه", "city": "طرابلس", "theme": "sand", "whatsapp": "0911111111"})
    img = client.post("/api/provider/works", headers=h, json={"title": "بورتريه", "category": "بورتريه"}).json()
    session = client.post("/api/provider/services", headers=h, json={
        "kind": "session", "title": "جلسة بورتريه", "price": 120, "deposit": 30, "duration_min": 60}).json()
    event = client.post("/api/provider/services", headers=h, json={
        "kind": "event", "title": "ورشة الجوال", "price": 50, "capacity": 2,
        "starts_at": at(tomorrow(), "17:00").isoformat(), "duration_min": 120}).json()
    client.put("/api/provider/availability", headers=h, json=[
        {"weekday": d, "start_time": "10:00", "end_time": "14:00"} for d in range(7)])
    client.post("/api/provider/payment-accounts", headers=h, json={"holder_name": "سارة المبروك", "iban": "LY001"})

    # 3) العميل يرى الصفحة (الثيم والأعمال والخدمات وحسابات الدفع)
    page = client.get("/api/p/sara").json()
    assert page["provider"]["theme"] == "sand" and page["works"][0]["id"] == img["id"]
    assert {s["kind"] for s in page["services"]} == {"session", "event"}
    assert page["payment_accounts"][0]["iban"] == "LY001"

    # 4) يختار وقتاً ويحجز جلسة، ويحجز مقعدين في الفعالية
    day = tomorrow().isoformat()
    open_slots = client.get(f"/api/p/sara/services/{session['id']}/slots", params={"day": day}).json()["slots"]
    assert open_slots == ["10:00", "11:00", "12:00", "13:00"]
    b1 = client.post("/api/p/sara/bookings", json={
        "service_id": session["id"], "name": "منى الفيتوري", "phone": "0944444444",
        "starts_at": at(tomorrow(), "11:00").isoformat()}).json()
    b2 = client.post("/api/p/sara/bookings", json={
        "service_id": event["id"], "name": "هدى المصراتي", "phone": "0955555555", "seats": 2}).json()
    assert client.get(f"/api/p/sara/services/{session['id']}/slots", params={"day": day}).json()["slots"] == [
        "10:00", "12:00", "13:00"]
    assert next(s for s in client.get("/api/p/sara").json()["services"] if s["kind"] == "event")["seats_left"] == 0

    # 5) المزوّدة ترى الطلبات وإحصائياتها وتؤكد وتسجّل الدفع
    st = client.get("/api/provider/stats", headers=h).json()
    assert st["pending"] == 2 and st["next_event"]["seats_taken"] == 2
    bookings = {b["service_title"]: b for b in client.get("/api/provider/bookings", headers=h).json()}
    sid = bookings["جلسة بورتريه"]["id"]
    r = client.patch(f"/api/provider/bookings/{sid}", headers=h, json={"status": "confirmed", "paid_amount": 30})
    assert r.json()["status"] == "confirmed"

    # 6) العميلة تتابع بالتوكن
    t = client.get(f"/api/bookings/track/{b1['tracking_token']}").json()
    assert t["status"] == "confirmed" and t["paid_amount"] == 30
    assert client.get(f"/api/bookings/track/{b2['tracking_token']}").json()["status"] == "pending"

    # 7) بعد الجلسة: إتمام ← تقييم ← موافقة ← يظهر علناً
    client.patch(f"/api/provider/bookings/{sid}", headers=h, json={"status": "completed", "paid_amount": 120})
    assert client.post(f"/api/bookings/track/{b1['tracking_token']}/review",
                       json={"rating": 5, "text": "رائعة"}).status_code == 201
    rid = client.get("/api/provider/reviews", headers=h).json()[0]["id"]
    client.patch(f"/api/provider/reviews/{rid}", headers=h, json={"status": "approved"})
    assert client.get("/api/p/sara").json()["reviews"][0]["first_name"] == "منى"
    assert client.get("/api/provider/stats", headers=h).json()["month_revenue"] >= 0
