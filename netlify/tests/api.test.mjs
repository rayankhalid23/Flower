// اختبارات على مكتبة @netlify/blobs الحقيقية مع خادمها المحلي BlobsServer.
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";

import { getStore } from "@netlify/blobs";
import { BlobsServer } from "@netlify/blobs/server";

import { createApp, normalizePhone, nowLocal } from "../lib/app.mjs";

let server, port, app, n = 0;
before(async () => {
  server = new BlobsServer({ directory: await mkdtemp(join(tmpdir(), "blobs-")), token: "t" });
  port = (await server.start()).port;
});
after(() => server.stop());
beforeEach(() => {
  n++; // مخزن جديد لكل اختبار
  const store = (name) => getStore({ name: name + n, siteID: "s", token: "t", consistency: "strong",
    edgeURL: `http://localhost:${port}`, uncachedEdgeURL: `http://localhost:${port}` });
  app = createApp({ db: store("data"), media: store("media") });
});

// BlobsServer المحلي يفحص الشرط ثم يكتب في خطوتين (غير ذرّي)، فاختبارات التزامن
// تستعمل مخزناً في الذاكرة بشرط ذرّي مثل الخدمة الحقيقية. (الخدمة الحقيقية تُفحص على الموقع الحي.)
function atomicStore() {
  const map = new Map();
  let v = 0;
  const tick = () => new Promise((r) => setTimeout(r, Math.random() * 3));
  const put = async (k, val, { onlyIfNew, onlyIfMatch } = {}) => {
    await tick();
    if ((onlyIfNew && map.has(k)) || (onlyIfMatch && map.get(k)?.etag !== onlyIfMatch)) return { modified: false };
    map.set(k, { val, etag: `e${++v}` });
    return { modified: true };
  };
  const read = (e, type) => (e === undefined ? null : type === "json" ? JSON.parse(e.val) : e.val);
  return {
    get: async (k, o) => { await tick(); return read(map.get(k), o?.type); },
    getWithMetadata: async (k, o) => { await tick(); const e = map.get(k); return e ? { data: read(e, o?.type), etag: e.etag } : null; },
    set: put,
    setJSON: (k, val, o) => put(k, JSON.stringify(val), o),
    delete: async (k) => { map.delete(k); },
  };
}
const useAtomicStore = () => { app = createApp({ db: atomicStore(), media: atomicStore() }); };

async function call(method, path, { body, token, form } = {}) {
  const headers = {};
  if (token) headers.authorization = "Bearer " + token;
  if (body !== undefined) headers["content-type"] = "application/json";
  const res = await app(new Request("http://x" + path, { method, headers, body: form ?? (body !== undefined ? JSON.stringify(body) : undefined) }));
  const type = res.headers.get("content-type") || "";
  return { status: res.status, data: type.includes("json") ? await res.json() : Buffer.from(await res.arrayBuffer()), type };
}
const ok = async (method, path, opts, status = 200) => {
  const r = await call(method, path, opts);
  assert.equal(r.status, status, `${method} ${path}: ${JSON.stringify(r.data)}`);
  return r.data;
};
const code = async (method, path, opts) => (await call(method, path, opts)).status;

const signup = async (phone = "0911111111", slug = "sara", name = "سارة المبروك") =>
  (await ok("POST", "/api/auth/signup", { body: { name, phone, pin: "123456", slug } }, 201)).token;
const tomorrow = () => new Date(Date.parse(nowLocal() + "Z") + 864e5).toISOString().slice(0, 10);
const openWeek = (token, start = "09:00", end = "17:00") => ok("PUT", "/api/provider/availability",
  { token, body: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start_time: start, end_time: end })) });
const session = (token, extra = {}) => ok("POST", "/api/provider/services",
  { token, body: { kind: "session", title: "جلسة", price: 100, deposit: 20, duration_min: 60, ...extra } }, 201);
const event = (token, extra = {}) => ok("POST", "/api/provider/services",
  { token, body: { kind: "event", title: "ورشة", price: 50, capacity: 3, duration_min: 120, starts_at: tomorrow() + "T18:00:00", ...extra } }, 201);
const book = (slug, service_id, time, extra = {}) => call("POST", `/api/p/${slug}/bookings`, {
  body: { service_id, name: "منى الفيتوري", phone: "0944444444", ...(time ? { starts_at: `${tomorrow()}T${time}:00` } : {}), ...extra } });
const bookings = (token) => ok("GET", "/api/provider/bookings", { token });
const setStatus = (token, id, body) => call("PATCH", `/api/provider/bookings/${id}`, { token, body });

describe("المصادقة", () => {
  test("توحيد صيغ الهاتف", () => {
    for (const v of ["0912345678", "+218912345678", "00218912345678", "912345678", "091 234 5678"]) assert.equal(normalizePhone(v), "0912345678");
    for (const v of ["0812345678", "123", "", "abc"]) assert.equal(normalizePhone(v), null);
  });

  test("تسجيل ودخول و/me", async () => {
    await signup();
    const r = await ok("POST", "/api/auth/login", { body: { phone: "+218911111111", pin: "123456" } });
    assert.equal(r.provider.slug, "sara");
    assert.equal(r.provider.status, "trial");
    assert.equal((await ok("GET", "/api/me", { token: r.token })).phone, "0911111111");
  });

  test("تكرار الهاتف والرابط، وتحقق المدخلات", async () => {
    await signup();
    const base = { name: "أخرى", phone: "0955555555", pin: "123456", slug: "other" };
    assert.equal(await code("POST", "/api/auth/signup", { body: { ...base, phone: "0911111111" } }), 409);
    assert.equal(await code("POST", "/api/auth/signup", { body: { ...base, slug: "sara" } }), 409);
    for (const patch of [{ slug: "admin" }, { slug: "ab" }, { slug: "bad slug" }, { slug: "../x" }, { pin: "123" }, { phone: "12" }, { name: "x" }])
      assert.equal(await code("POST", "/api/auth/signup", { body: { ...base, ...patch } }), 422, JSON.stringify(patch));
    // الرابط المستخدم لم يحجز الهاتف
    await ok("POST", "/api/auth/signup", { body: base }, 201);
  });

  test("رقم سري خاطئ ثم قفل بعد 5 محاولات", async () => {
    await signup();
    const login = (pin) => code("POST", "/api/auth/login", { body: { phone: "0911111111", pin } });
    for (let i = 0; i < 5; i++) assert.equal(await login("000000"), 401);
    assert.equal(await login("123456"), 429);
  });

  test("التوكن المزوّر أو المفقود مرفوض", async () => {
    const token = await signup();
    assert.equal(await code("GET", "/api/me"), 401);
    assert.equal(await code("GET", "/api/me", { token: "a.b" }), 401);
    const forged = Buffer.from(JSON.stringify({ ph: "0911111111", exp: Date.now() + 1e7 })).toString("base64url");
    assert.equal(await code("GET", "/api/me", { token: forged + "." + token.split(".")[1] }), 401);
    for (const p of ["profile", "services", "works", "bookings", "stats"]) assert.equal(await code("GET", "/api/provider/" + p), 401);
  });

  test("فحص الرابط", async () => {
    await signup();
    const chk = async (s) => (await ok("GET", "/api/auth/slug-check?slug=" + s)).reason;
    assert.equal(await chk("fresh"), "ok");
    assert.equal(await chk("sara"), "taken");
    assert.equal(await chk("admin"), "reserved");
    assert.equal(await chk("a!"), "invalid");
  });
});

describe("لوحة المزوّد", () => {
  test("تخصيص الصفحة ودمج الأقسام", async () => {
    const token = await signup();
    const p = await ok("PATCH", "/api/provider/profile", { token, body: { theme: "rose", cover: "grad", button_text: "تواصل معي", whatsapp: "+218911111111", sections: { reviews: false }, slug: "hacked", status: "active" } });
    assert.deepEqual([p.theme, p.cover, p.whatsapp, p.slug, p.status], ["rose", "grad", "0911111111", "sara", "trial"]);
    assert.deepEqual(p.sections, { works: true, services: true, reviews: false, contact: true });
    for (const body of [{ theme: "neon" }, { cover: "x" }, { sections: { hack: true } }, { whatsapp: "1" }, { name: "x" }])
      assert.equal(await code("PATCH", "/api/provider/profile", { token, body }), 422, JSON.stringify(body));
  });

  test("الخدمات: إنشاء وتحقق وتعديل وحذف", async () => {
    const token = await signup();
    const s = await session(token);
    const e = await event(token);
    assert.equal(s.capacity, null);
    assert.equal(e.seats_taken, 0);
    for (const body of [{ kind: "event", title: "ورشة" }, { kind: "session", title: "جلسة", price: 5, deposit: 9 }, { kind: "x", title: "جلسة" },
      { kind: "session", title: "ج" }, { kind: "session", title: "جلسة", price: -1 }, { kind: "event", title: "قديمة", capacity: 2, starts_at: "2020-01-01T10:00:00" }])
      assert.equal(await code("POST", "/api/provider/services", { token, body }), 422, JSON.stringify(body));
    const u = await ok("PUT", `/api/provider/services/${s.id}`, { token, body: { kind: "session", title: "جديد", price: 200 } });
    assert.equal(u.title, "جديد");
    assert.equal(await code("PUT", `/api/provider/services/${s.id}`, { token, body: { kind: "event", title: "xx", capacity: 2, starts_at: "2099-01-01T10:00:00" } }), 422);
    assert.deepEqual(await ok("DELETE", `/api/provider/services/${s.id}`, { token }), { deleted: true, deactivated: false });
    assert.equal((await book("sara", e.id, null, { seats: 3 })).status, 201);
    assert.equal(await code("PUT", `/api/provider/services/${e.id}`, { token, body: { kind: "event", title: "ورشة", capacity: 2, starts_at: e.starts_at } }), 409);
    assert.equal((await ok("DELETE", `/api/provider/services/${e.id}`, { token })).deactivated, true);
  });

  test("التوفر", async () => {
    const token = await signup();
    await openWeek(token);
    for (const row of [{ weekday: 7, start_time: "09:00", end_time: "10:00" }, { weekday: 1, start_time: "9:00", end_time: "10:00" }, { weekday: 1, start_time: "12:00", end_time: "10:00" }])
      assert.equal(await code("PUT", "/api/provider/availability", { token, body: [row] }), 422);
    assert.equal((await ok("GET", "/api/provider/availability", { token })).length, 7);
  });

  test("الأعمال وحسابات الدفع", async () => {
    const token = await signup();
    const a = await ok("POST", "/api/provider/works", { token, body: { title: "ب", sort_order: 2 } }, 201);
    await ok("POST", "/api/provider/works", { token, body: { title: "أ", sort_order: 1, media_url: "https://x.com/a.jpg" } }, 201);
    assert.deepEqual((await ok("GET", "/api/provider/works", { token })).map((w) => w.title), ["أ", "ب"]);
    for (const media_url of ["javascript:alert(1)", "data:text/html,x", "https://x.com/a') url('"])
      assert.equal(await code("POST", "/api/provider/works", { token, body: { title: "x", media_url } }), 422);
    await ok("PUT", `/api/provider/works/${a.id}`, { token, body: { title: "ب2", visible: false } });
    assert.equal((await ok("GET", "/api/p/sara")).works.length, 1);
    await ok("DELETE", `/api/provider/works/${a.id}`, { token });
    const acc = await ok("POST", "/api/provider/payment-accounts", { token, body: { holder_name: "سارة", iban: "LY1" } }, 201);
    assert.equal((await ok("GET", "/api/p/sara")).payment_accounts[0].iban, "LY1");
    await ok("DELETE", `/api/provider/payment-accounts/${acc.id}`, { token });
    assert.equal((await ok("GET", "/api/p/sara")).payment_accounts.length, 0);
  });

  test("رفع الصور", async () => {
    const token = await signup();
    const png = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(64, 7)]);
    const form = (bytes, type = "image/png") => { const f = new FormData(); f.append("file", new Blob([bytes], { type }), "a.png"); return f; };
    const { url } = await ok("POST", "/api/provider/uploads", { token, form: form(png) }, 201);
    const got = await call("GET", url);
    assert.equal(got.status, 200);
    assert.equal(got.type, "image/png");
    assert.deepEqual(got.data, png);
    assert.equal(await code("POST", "/api/provider/uploads", { token, form: form(Buffer.from("<script>")) }), 415);
    assert.equal(await code("POST", "/api/provider/uploads", { token, form: form(Buffer.alloc(4 * 1024 * 1024 + 1)) }), 413);
    assert.equal(await code("POST", "/api/provider/uploads", { form: form(png) }), 401);
    assert.equal(await code("GET", "/media/sara/nope.png"), 404);
  });
});

describe("الحجز", () => {
  test("الأوقات المتاحة", async () => {
    const token = await signup();
    const s = await session(token);
    const slots = async (id) => (await ok("GET", `/api/p/sara/services/${id}/slots?day=${tomorrow()}`)).slots;
    assert.deepEqual(await slots(s.id), []);
    await openWeek(token, "09:00", "12:00");
    assert.deepEqual(await slots(s.id), ["09:00", "10:00", "11:00"]);
    const long = await session(token, { duration_min: 90 });
    assert.deepEqual(await slots(long.id), ["09:00", "10:30"]);
    assert.equal(await code("GET", `/api/p/sara/services/${s.id}/slots?day=oops`), 422);
  });

  test("حجز، ومنع المزدوج والمتداخل وخارج الأوقات والماضي", async () => {
    const token = await signup();
    await openWeek(token);
    const s = await session(token);
    const long = await session(token, { duration_min: 120 });
    const r = await book("sara", long.id, "09:00");
    assert.equal(r.status, 201);
    assert.equal(r.data.price, 100);
    const other = { phone: "0955555555" };
    assert.equal((await book("sara", long.id, "09:00", other)).status, 409);
    assert.equal((await book("sara", s.id, "10:00", other)).status, 409);
    assert.equal((await book("sara", s.id, "10:30", other)).status, 409);
    assert.equal((await book("sara", s.id, "20:00", other)).status, 409);
    assert.equal((await book("sara", s.id, null, other)).status, 422);
    assert.equal((await book("sara", s.id, null, { starts_at: "2020-01-01T10:00:00" })).status, 409);
    assert.equal((await book("sara", s.id, "11:00", { phone: "1" })).status, 422);
    assert.equal((await book("nobody", s.id, "11:00")).status, 404);
    assert.equal((await book("sara", s.id, "11:00", other)).status, 201);
  });

  test("طلبات متزامنة على نفس الوقت: واحد فقط ينجح", async () => {
    useAtomicStore();
    const token = await signup();
    await openWeek(token);
    const s = await session(token);
    const rs = await Promise.all([1, 2, 3, 4].map((i) => book("sara", s.id, "10:00", { phone: `095555555${i}` })));
    assert.equal(rs.filter((r) => r.status === 201).length, 1, JSON.stringify(rs.map((r) => r.status)));
    assert.equal((await bookings(token)).length, 1);
  });

  test("مقاعد الفعالية وتحريرها بالرفض، وتزامن آخر مقعد", async () => {
    useAtomicStore();
    const token = await signup();
    const e = await event(token, { capacity: 2 });
    const rs = await Promise.all([1, 2, 3, 4].map((i) => book("sara", e.id, null, { phone: `095555555${i}` })));
    assert.equal(rs.filter((r) => r.status === 201).length, 2);
    assert.equal((await ok("GET", "/api/p/sara")).services[0].seats_left, 0);
    const [first] = await bookings(token);
    assert.equal((await setStatus(token, first.id, { status: "rejected" })).status, 200);
    assert.equal((await book("sara", e.id, null)).status, 201);
  });

  test("حد الحجوزات المعلّقة لكل هاتف", async () => {
    const token = await signup();
    await openWeek(token);
    const s = await session(token);
    for (const t of ["09:00", "10:00", "11:00"]) assert.equal((await book("sara", s.id, t)).status, 201);
    assert.equal((await book("sara", s.id, "12:00")).status, 429);
  });

  test("الحالات والدفع والتتبع والتقييم", async () => {
    const token = await signup();
    await openWeek(token);
    const s = await session(token);
    const tok = (await book("sara", s.id, "10:00")).data.tracking_token;
    const [b] = await bookings(token);
    assert.equal(b.tracking_token, undefined);
    const review = (body = { rating: 5, text: "ممتازة" }) => code("POST", `/api/bookings/track/${tok}/review`, { body });
    assert.equal((await setStatus(token, b.id, { status: "completed" })).status, 409);
    assert.equal((await setStatus(token, b.id, { status: "confirmed", paid_amount: 40 })).data.paid_amount, 40);
    assert.equal((await setStatus(token, b.id, { paid_amount: 101 })).status, 422);
    assert.equal(await review(), 409);
    await setStatus(token, b.id, { status: "completed" });
    assert.equal(await review({ rating: 9 }), 422);
    assert.equal(await review(), 201);
    assert.equal(await review(), 409);
    const t = await ok("GET", "/api/bookings/track/" + tok);
    assert.equal(t.status, "completed");
    assert.ok(!JSON.stringify(t).includes("0944444444"));
    assert.equal(await code("GET", "/api/bookings/track/sara.wrong"), 404);
    assert.equal((await ok("GET", "/api/p/sara")).reviews.length, 0);
    const [rv] = await ok("GET", "/api/provider/reviews", { token });
    await ok("PATCH", `/api/provider/reviews/${rv.id}`, { token, body: { status: "approved" } });
    assert.deepEqual((await ok("GET", "/api/p/sara")).reviews, [{ first_name: "منى", rating: 5, text: "ممتازة" }]);
    const st = await ok("GET", "/api/provider/stats", { token });
    assert.equal(st.pending, 0);
  });
});

describe("تخصيص الصفحة والحجز", () => {
  const set = (token, body) => call("PATCH", "/api/provider/profile", { token, body });

  test("الحقول الجديدة تُحفظ وتظهر للعامة، وغير الصالح مرفوض", async () => {
    const token = await signup();
    const me = (await ok("GET", "/api/me", { token })).provider;
    assert.deepEqual([me.theme, me.cover, me.works_layout], ["ink", "grad", "large"]); // قالب المصوّر
    const r = await set(token, { logo_url: "/media/sara/a.jpg", cover_url: "https://x.com/c.jpg", cover: "image", works_layout: "slider",
      instagram: "@sara.ly", address: "طرابلس", terms: ["  شرط  ", ""], thanks_message: "شكراً", sections: { works: true } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const p = (await ok("GET", "/api/p/sara")).provider;
    assert.deepEqual([p.cover, p.works_layout, p.instagram, p.terms], ["image", "slider", "sara.ly", ["شرط"]]);
    for (const body of [{ works_layout: "x" }, { booking_method: "x" }, { logo_url: "javascript:1" }, { cover_url: "https://a.com/')x" },
      { instagram: "a b" }, { map_url: "http://x" }, { cancel_hours: 999 }, { max_days_ahead: 0 }, { terms: Array(11).fill("x") }])
      assert.equal((await set(token, body)).status, 422, JSON.stringify(body));
    await set(token, { sections: { contact: false } });
    assert.equal((await ok("GET", "/api/p/sara")).provider.instagram, "");
    await set(token, { cover: "orb", cover_url: null });
    assert.equal((await set(token, { cover: "image" })).status, 422);
  });

  test("طريقة الحجز والشروط والتأكيد التلقائي", async () => {
    const token = await signup();
    await openWeek(token);
    const s = await session(token);
    assert.equal((await set(token, { booking_method: "whatsapp" })).status, 422);
    await set(token, { booking_method: "whatsapp", whatsapp: "0911111111" });
    assert.equal((await book("sara", s.id, "10:00")).status, 403);
    await set(token, { booking_method: "both", auto_confirm: true, terms: ["شرط"] });
    assert.equal((await book("sara", s.id, "10:00")).status, 422);
    const r = await book("sara", s.id, "10:00", { accept_terms: true });
    assert.equal(r.data.status, "confirmed");
  });

  test("مهلة الحجز ومداه", async () => {
    const token = await signup();
    await openWeek(token);
    const s = await session(token);
    const slots = async () => (await ok("GET", `/api/p/sara/services/${s.id}/slots?day=${tomorrow()}`)).slots;
    await set(token, { min_notice_hours: 48 });
    assert.deepEqual(await slots(), []);
    assert.equal((await book("sara", s.id, "10:00")).status, 409);
    await set(token, { min_notice_hours: 0, max_days_ahead: 1 });
    assert.ok((await slots()).length);
  });

  test("إلغاء العميل حسب السياسة، ويحرّر الموعد", async () => {
    const token = await signup();
    await openWeek(token);
    const s = await session(token);
    const tok = (await book("sara", s.id, "10:00")).data.tracking_token;
    const cancel = () => code("POST", `/api/bookings/track/${tok}/cancel`);
    await set(token, { allow_cancel: false });
    assert.equal((await ok("GET", "/api/bookings/track/" + tok)).can_cancel, false);
    assert.equal(await cancel(), 409);
    await set(token, { allow_cancel: true, cancel_hours: 72 });
    assert.equal(await cancel(), 409);
    await set(token, { cancel_hours: 0 });
    assert.equal(await cancel(), 200);
    assert.equal(await cancel(), 409);
    assert.equal((await book("sara", s.id, "10:00")).status, 201);
  });
});

describe("تزامن التسجيل", () => {
  test("نفس الرابط أو الهاتف معاً: حساب واحد فقط", async () => {
    useAtomicStore();
    const reg = (phone, slug) => code("POST", "/api/auth/signup", { body: { name: "اسم", phone, pin: "123456", slug } });
    assert.equal((await Promise.all([reg("0911111111", "aaa"), reg("0922222222", "aaa")])).filter((c) => c === 201).length, 1);
    assert.equal((await Promise.all([reg("0933333333", "bbb"), reg("0933333333", "ccc")])).filter((c) => c === 201).length, 1);
  });
});

describe("العزل والصفحة العامة", () => {
  test("مزوّد لا يرى ولا يعدّل بيانات غيره", async () => {
    const sara = await signup();
    const omar = await signup("0922222222", "omar", "عمر");
    await openWeek(sara);
    const s = await session(sara);
    const w = await ok("POST", "/api/provider/works", { token: sara, body: { title: "سر" } }, 201);
    await book("sara", s.id, "10:00");
    const [b] = await bookings(sara);
    for (const [m, p, body] of [["PUT", `services/${s.id}`, { kind: "session", title: "اختراق" }], ["DELETE", `services/${s.id}`],
      ["PUT", `works/${w.id}`, { title: "x" }], ["DELETE", `works/${w.id}`], ["PATCH", `bookings/${b.id}`, { status: "confirmed" }]])
      assert.equal(await code(m, "/api/provider/" + p, { token: omar, body }), 404, p);
    for (const p of ["services", "works", "bookings"]) assert.deepEqual(await ok("GET", "/api/provider/" + p, { token: omar }), []);
    assert.equal((await book("omar", s.id, "11:00")).status, 404);
  });

  test("إخفاء الأقسام والخدمات غير الفعالة", async () => {
    const token = await signup();
    await session(token, { active: false });
    await ok("POST", "/api/provider/works", { token, body: { title: "ظاهر" } }, 201);
    assert.equal((await ok("GET", "/api/p/sara")).services.length, 0);
    await ok("PATCH", "/api/provider/profile", { token, body: { whatsapp: "0911111111", sections: { works: false, contact: false } } });
    const p = await ok("GET", "/api/p/SARA");
    assert.equal(p.works.length, 0);
    assert.equal(p.provider.whatsapp, null);
    assert.ok(!JSON.stringify(p).includes("pin"));
  });
});
