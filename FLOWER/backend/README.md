# Backend — Freelancer Platform

FastAPI + SQLAlchemy 2 (SQLite محلياً، `DATABASE_URL` لأي قاعدة أخرى). يخدم الواجهة من `../design` والـAPI تحت `/api`.

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload      # http://localhost:8000
.\.venv\Scripts\python.exe -m pytest -q                          # 101 اختباراً
.\.venv\Scripts\python.exe -m app.cli create-admin 09XXXXXXXX PIN
```

متغيرات: `DATABASE_URL`, `SECRET_KEY` (إلزامي في الإنتاج), `UPLOAD_DIR`, `TRIAL_DAYS`.

## الجداول
`providers`, `users`, `payment_accounts`, `services` (session|event), `availability`, `works`, `bookings`, `reviews`.
كل جدول فرعي فيه `provider_id`؛ في لوحة المزوّد يُؤخذ من هوية التوكن، وفي العامة من الـslug.

## المسارات
- عامة: `GET /api/p/{slug}`، `GET /api/p/{slug}/services/{id}/slots?day=`، `POST /api/p/{slug}/bookings`، `GET /api/bookings/track/{token}`، `POST …/review`
- مزوّد: `/api/provider/{profile,services,availability,works,uploads,payment-accounts,bookings,reviews,stats}`
- أدمن: `/api/admin/providers`
- صفحات: `/u/{slug}` (صفحة المزوّد العامة)

## ما لم يُبنَ بعد
Alembic (الآن `create_all`)، تخزين R2 للصور (الآن قرص محلي)، Web Push والإشعارات، رفع إثبات التحويل، شاشات إدارة الخدمات/التوفر في الواجهة (متاحة عبر الـAPI فقط)، صفحة الأدمن.
