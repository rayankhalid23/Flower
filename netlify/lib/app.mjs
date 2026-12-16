// باك اند Freelancer Platform على Netlify Functions + Blobs — نفس مسارات نسخة FastAPI.
// كل مزوّد = مستند JSON واحد (p/<slug>) يُعدَّل بكتابة مشروطة بالـETag، فلا يحدث حجز مزدوج.
import { createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";

const THEMES = ["green", "sand", "blue", "rose", "ink"];
const COVERS = ["orb", "grad", "solid", "image"];
const LAYOUTS = ["grid", "large", "slider", "list"];
const METHODS = ["online", "whatsapp", "both"];
/* إعدادات التخصيص وقيمها الافتراضية (تُدمج مع المستندات القديمة عند القراءة) */
export const DEFAULTS = {
  logo_url: null, cover_url: null, works_layout: "grid", booking_method: "online", auto_confirm: false,
  min_notice_hours: 0, max_days_ahead: 60, allow_cancel: true, cancel_hours: 24, terms: [], thanks_message: "",
  instagram: "", facebook: "", tiktok: "", address: "", map_url: "", hours_text: "",
};
const full = (p) => ({ ...DEFAULTS, ...p });
const SECTIONS = ["works", "services", "reviews", "contact"];
const RESERVED = new Set(["admin", "api", "app", "login", "signup", "landing", "dashboard", "customize", "www",
  "p", "u", "static", "media", "help", "support", "about", "terms", "privacy", "freelancer", "platform", "root",
  "index", "me", "settings"]);
const ACTIVE = ["pending", "confirmed"];
const TRANSITIONS = { pending: ["confirmed", "rejected", "cancelled"], confirmed: ["cancelled", "completed"] };
const TOKEN_HOURS = 720, TRIAL_DAYS = 30, MAX_UPLOAD = 4 * 1024 * 1024;
const MAX_FAILS = 5, LOCK_MS = 15 * 60 * 1000;

class HttpError extends Error {
  constructor(status, detail) { super(detail); this.status = status; }
}
const fail = (status, detail) => { throw new HttpError(status, detail); };
const bad = (detail) => fail(422, detail);

// ---------- الوقت (ليبيا UTC+2، نصوص محلية قابلة للمقارنة) ----------
const iso = (ms) => new Date(ms).toISOString().slice(0, 19);
export const nowLocal = () => iso(Date.now() + 2 * 3600e3);
const addMin = (s, m) => iso(Date.parse(s + "Z") + m * 60e3);
const weekday = (day) => (new Date(day + "T00:00:00Z").getUTCDay() + 6) % 7; // 0=الاثنين
const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "") && !Number.isNaN(Date.parse(d)) && iso(Date.parse(d)).startsWith(d);
function localTime(v) {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/.exec(v || "");
  if (!m || !isDay(m[1]) || m[2] > "23:59" || m[2].slice(3) > "59") bad("موعد غير صالح");
  return m[5] ? iso(Date.parse(v) + 2 * 3600e3) : `${m[1]}T${m[2]}:00`;
}

// ---------- التحقق ----------
export function normalizePhone(raw) {
  let d = String(raw ?? "").replace(/\D/g, "");
  if (d.startsWith("00218")) d = d.slice(5);
  else if (d.startsWith("218")) d = d.slice(3);
  if (d.length === 9 && d.startsWith("9")) d = "0" + d;
  return /^09\d{8}$/.test(d) ? d : null;
}
const phone = (v) => normalizePhone(v) ?? bad("رقم الهاتف غير صحيح (09XXXXXXXX)");
function str(v, name, min, max, def) {
  if (v === undefined || v === null) return def !== undefined ? def : bad(`${name} مطلوب`);
  if (typeof v !== "string") bad(`${name} غير صالح`);
  if (v.trim().length < min || v.length > max) bad(`${name}: من ${min} إلى ${max} حرفاً`);
  return v.trim();
}
function int(v, name, min, max, def) {
  if (v === undefined || v === null) return def !== undefined ? def : bad(`${name} مطلوب`);
  if (!Number.isInteger(v) || v < min || v > max) bad(`${name} خارج الحدود`);
  return v;
}
const oneOf = (v, list, name) => (list.includes(v) ? v : bad(`${name} غير معروف`));
const slugState = (slug) => !/^[a-z0-9][a-z0-9-]{2,29}$/.test(slug) ? "invalid" : RESERVED.has(slug) ? "reserved" : "ok";

// ---------- كلمات السر والتوكن ----------
const hashPin = (pin, salt = randomBytes(16).toString("hex")) => `${salt}$${scryptSync(pin, salt, 32).toString("hex")}`;
const verifyPin = (pin, stored) => {
  const a = Buffer.from(hashPin(pin, stored.split("$")[0])), b = Buffer.from(stored);
  return a.length === b.length && timingSafeEqual(a, b);
};
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const sign = (data, secret) => createHmac("sha256", secret).update(data).digest("base64url");

export function createApp({ db, media, secretEnv }) {
  let cached = secretEnv;
  async function secret() {
    if (cached) return cached;
    // يُولَّد مرة واحدة ويُحفظ في مخزن الموقع الخاص
    await db.set("system/secret", randomBytes(48).toString("hex"), { onlyIfNew: true });
    return (cached = await db.get("system/secret"));
  }
  async function makeToken(user) {
    const body = b64({ ph: user.phone, exp: Date.now() + TOKEN_HOURS * 3600e3 });
    return `${body}.${sign(body, await secret())}`;
  }
  async function currentUser(req) {
    const [body, sig] = (req.headers.get("authorization") || "").replace(/^Bearer /, "").split(".");
    if (body && sig) {
      const good = Buffer.from(sign(body, await secret())), got = Buffer.from(sig);
      if (good.length === got.length && timingSafeEqual(good, got)) {
        const data = JSON.parse(Buffer.from(body, "base64url"));
        const user = data.exp > Date.now() && (await db.get("phone/" + data.ph, { type: "json" }));
        if (user) return user;
      }
    }
    return fail(401, "يلزم تسجيل الدخول");
  }

  const readDoc = (slug) => db.get("p/" + slug, { type: "json" });
  /** قراءة ← تعديل ← كتابة مشروطة، مع إعادة المحاولة لو سبقنا طلب آخر. */
  async function mutate(slug, fn) {
    for (let i = 0; i < 8; i++) {
      const cur = await db.getWithMetadata("p/" + slug, { type: "json" });
      if (!cur) fail(404, "غير موجود");
      const result = await fn(cur.data);
      const w = await db.setJSON("p/" + slug, cur.data, { onlyIfMatch: cur.etag });
      if (w.modified) return result;
      await new Promise((r) => setTimeout(r, 20 + Math.random() * 80 * (i + 1)));
    }
    return fail(409, "الخادم مشغول، حاول مرة أخرى");
  }
  async function provider(req) {
    const user = await currentUser(req);
    const doc = await readDoc(user.slug);
    if (!doc) fail(403, "هذا الحساب ليس مزوّد خدمة");
    if (doc.profile.status === "suspended") fail(403, "الحساب موقوف");
    return { user, doc, slug: user.slug };
  }
  async function publicDoc(slug) {
    slug = slug.toLowerCase();
    const doc = slugState(slug) === "ok" ? await readDoc(slug) : null;
    if (!doc || doc.profile.status === "suspended") fail(404, "الصفحة غير متاحة");
    return doc;
  }

  // ---------- أدوات المستند ----------
  const find = (list, id) => list.find((x) => x.id === Number(id)) ?? fail(404, "غير موجود");
  const nextId = (doc) => ++doc.seq;
  const seatsTaken = (doc, sid) => doc.bookings
    .filter((b) => b.service_id === sid && ACTIVE.includes(b.status)).reduce((n, b) => n + b.seats, 0);
  const conflict = (doc, start, end) =>
    doc.bookings.some((b) => ACTIVE.includes(b.status) && b.starts_at < end && b.ends_at > start);
  /** أقرب وأبعد وقت يقبله المزوّد (مهلة الحجز ومداه). */
  function freeSlots(doc, service, day, now) {
    const out = new Set(), p = full(doc.profile);
    const earliest = addMin(now, p.min_notice_hours * 60), lastDay = addMin(now, p.max_days_ahead * 1440).slice(0, 10);
    if (day > lastDay) return [];
    for (const r of doc.availability.filter((r) => r.weekday === weekday(day))) {
      let cur = `${day}T${r.start_time}:00`;
      const limit = `${day}T${r.end_time}:00`;
      for (let end = addMin(cur, service.duration_min); end <= limit; cur = end, end = addMin(cur, service.duration_min)) {
        if (cur > earliest && !conflict(doc, cur, end)) out.add(cur.slice(11, 16));
      }
    }
    return [...out].sort();
  }
  const serviceOut = (doc, s) => (s.kind === "event" ? { ...s, seats_taken: seatsTaken(doc, s.id) } : { ...s });
  const bookingOut = (doc, b) => {
    const s = doc.services.find((x) => x.id === b.service_id);
    const { tracking_token, ...rest } = b;
    return { ...rest, service_title: s.title, kind: s.kind, price: s.price * b.seats };
  };

  function serviceIn(body) {
    const s = {
      kind: oneOf(body.kind, ["session", "event"], "النوع"),
      title: str(body.title, "العنوان", 2, 100),
      description: str(body.description, "الوصف", 0, 1000, ""),
      price: int(body.price, "السعر", 0, 1_000_000, 0),
      deposit: int(body.deposit, "العربون", 0, 1_000_000, 0),
      duration_min: int(body.duration_min, "المدة", 10, 720, 60),
      location: str(body.location, "المكان", 0, 120, ""),
      active: body.active === undefined ? true : !!body.active,
      capacity: null, starts_at: null,
    };
    if (s.deposit > s.price) bad("العربون أكبر من السعر");
    if (s.kind === "event") {
      if (!body.capacity || !body.starts_at) bad("الفعالية تحتاج عدد مقاعد وموعداً");
      s.capacity = int(body.capacity, "المقاعد", 1, 500);
      s.starts_at = localTime(body.starts_at);
    }
    return s;
  }
  function workIn(body) {
    const url = body.media_url ?? null;
    if (url && (typeof url !== "string" || url.length > 300 || !/^(https?:\/\/|\/media\/)[^'"()\s]*$/.test(url))) bad("رابط الوسائط غير صالح");
    return { title: str(body.title, "العنوان", 1, 80), category: str(body.category, "التصنيف", 0, 40, ""),
      media_url: url, sort_order: int(body.sort_order, "الترتيب", -1000, 1000, 0),
      visible: body.visible === undefined ? true : !!body.visible };
  }
  function profilePatch(body, current) {
    const out = {};
    const has = (k) => body[k] !== undefined && body[k] !== null;
    if (has("name")) out.name = str(body.name, "الاسم", 2, 80);
    for (const [k, max] of [["bio", 240], ["city", 40], ["field", 30]]) if (has(k)) out[k] = str(body[k], k, 0, max);
    if (body.whatsapp !== undefined) out.whatsapp = body.whatsapp ? phone(body.whatsapp) : null;
    if (has("theme")) out.theme = oneOf(body.theme, THEMES, "اللون");
    if (has("cover")) out.cover = oneOf(body.cover, COVERS, "الغلاف");
    if (has("button_text")) out.button_text = str(body.button_text, "نص الزر", 2, 30);
    for (const k of ["logo_url", "cover_url"]) if (body[k] !== undefined) {
      const u = body[k] || null;
      if (u && (typeof u !== "string" || u.length > 300 || !/^(https:\/\/|\/media\/)[^'"()\s<>]*$/.test(u))) bad("رابط الصورة غير صالح");
      out[k] = u;
    }
    if (has("works_layout")) out.works_layout = oneOf(body.works_layout, LAYOUTS, "طريقة العرض");
    if (has("booking_method")) out.booking_method = oneOf(body.booking_method, METHODS, "طريقة الحجز");
    for (const k of ["auto_confirm", "allow_cancel"]) if (has(k)) out[k] = !!body[k];
    if (has("min_notice_hours")) out.min_notice_hours = int(body.min_notice_hours, "مهلة الحجز", 0, 168);
    if (has("max_days_ahead")) out.max_days_ahead = int(body.max_days_ahead, "مدى الحجز", 1, 365);
    if (has("cancel_hours")) out.cancel_hours = int(body.cancel_hours, "مهلة الإلغاء", 0, 168);
    if (has("terms")) {
      if (!Array.isArray(body.terms) || body.terms.length > 10) bad("10 شروط كحد أقصى");
      out.terms = body.terms.map((t) => str(t, "الشرط", 0, 200)).filter(Boolean);
    }
    for (const [k, max] of [["thanks_message", 200], ["address", 120], ["hours_text", 120]])
      if (has(k)) out[k] = str(body[k], k, 0, max);
    for (const k of ["instagram", "facebook", "tiktok"]) if (has(k)) {
      const v = str(body[k], k, 0, 60).replace(/^@/, "");
      if (!/^[A-Za-z0-9._-]*$/.test(v)) bad("اكتب اسم المستخدم فقط");
      out[k] = v;
    }
    if (has("map_url")) {
      const v = str(body.map_url, "رابط الخريطة", 0, 300);
      if (v && !/^https:\/\/[^'"\s<>]+$/.test(v)) bad("رابط الخريطة يبدأ بـ https://");
      out.map_url = v;
    }
    const cover = out.cover ?? current.cover, image = out.cover_url !== undefined ? out.cover_url : current.cover_url;
    if (cover === "image" && !image) bad("ارفع صورة الغلاف أولاً");
    if ((out.booking_method ?? current.booking_method) === "whatsapp" && !(out.whatsapp !== undefined ? out.whatsapp : current.whatsapp))
      bad("الحجز عبر واتساب يحتاج رقم واتساب");
    if (has("sections")) {
      if (typeof body.sections !== "object" || !Object.keys(body.sections).every((k) => SECTIONS.includes(k))) bad("قسم غير معروف");
      out.sections = { ...current.sections };
      for (const [k, v] of Object.entries(body.sections)) out.sections[k] = !!v;
    }
    return out;
  }

  // ---------- المسارات ----------
  const routes = [];
  const on = (method, path, handler) =>
    routes.push({ method, re: new RegExp("^" + path.replace(/:(\w+)/g, "(?<$1>[^/]+)") + "$"), handler });

  on("GET", "/api/health", () => ({ ok: true }));

  on("GET", "/api/auth/slug-check", async ({ query }) => {
    const slug = (query.get("slug") || "").toLowerCase().trim();
    let reason = slugState(slug);
    if (reason === "ok" && (await readDoc(slug))) reason = "taken";
    return { available: reason === "ok", reason };
  });

  on("POST", "/api/auth/signup", async ({ body }) => {
    const name = str(body.name, "الاسم", 2, 80), ph = phone(body.phone);
    if (!/^\d{6,20}$/.test(body.pin || "")) bad("الرقم السري 6 أرقام على الأقل");
    const slug = str(body.slug, "الرابط", 3, 30).toLowerCase();
    const state = slugState(slug);
    if (state !== "ok") bad(state === "reserved" ? "هذا الرابط محجوز" : "الرابط: 3–30 حرفاً إنجليزياً صغيراً أو أرقاماً أو شرطة");
    if (await db.get("phone/" + ph, { type: "json" })) fail(409, "رقم الهاتف مسجّل مسبقاً");
    const profile = {
      id: slug, slug, name, field: str(body.field, "المجال", 0, 30, "أخرى"), bio: "", city: "", whatsapp: null,
      avatar_url: null, theme: "ink", cover: "grad", works_layout: "large", button_text: "احجز موعداً",
      sections: { works: true, services: true, reviews: true, contact: true },
      status: "trial", trial_ends_at: addMin(nowLocal(), TRIAL_DAYS * 1440),
    };
    const doc = { profile, seq: 0, services: [], availability: [], works: [], pay: [], bookings: [], reviews: [] };
    if (!(await db.setJSON("p/" + slug, doc, { onlyIfNew: true })).modified) fail(409, "الرابط مستخدم");
    const user = { phone: ph, slug, pin: hashPin(body.pin), fails: [] };
    if (!(await db.setJSON("phone/" + ph, user, { onlyIfNew: true })).modified) {
      await db.delete("p/" + slug);
      fail(409, "رقم الهاتف مسجّل مسبقاً");
    }
    return { status: 201, data: { token: await makeToken(user), provider: full(profile) } };
  });

  on("POST", "/api/auth/login", async ({ body }) => {
    const ph = phone(body.phone);
    const user = await db.get("phone/" + ph, { type: "json" });
    const wrong = "الهاتف أو الرقم السري غير صحيح";
    if (!user) fail(401, wrong);
    user.fails = (user.fails || []).filter((t) => Date.now() - t < LOCK_MS);
    if (user.fails.length >= MAX_FAILS) fail(429, "محاولات كثيرة، حاول بعد قليل");
    if (!verifyPin(String(body.pin || ""), user.pin)) {
      user.fails.push(Date.now());
      await db.setJSON("phone/" + ph, user);
      fail(401, wrong);
    }
    if (user.fails.length) await db.setJSON("phone/" + ph, { ...user, fails: [] });
    const doc = await readDoc(user.slug);
    if (doc?.profile.status === "suspended") fail(403, "الحساب موقوف");
    return { token: await makeToken(user), is_admin: false, provider: doc ? full(doc.profile) : null };
  });

  on("GET", "/api/me", async ({ req }) => {
    const user = await currentUser(req);
    return { phone: user.phone, is_admin: false, provider: await readDoc(user.slug).then((d) => (d ? full(d.profile) : null)) };
  });

  // --- المزوّد (الهوية من التوكن فقط) ---
  const P = "/api/provider";
  const change = async (req, fn) => mutate((await provider(req)).slug, fn);

  on("GET", P + "/profile", async ({ req }) => full((await provider(req)).doc.profile));
  on("PATCH", P + "/profile", ({ req, body }) =>
    change(req, (doc) => (doc.profile = { ...full(doc.profile), ...profilePatch(body, full(doc.profile)) })));

  on("GET", P + "/services", async ({ req }) => {
    const { doc } = await provider(req);
    return doc.services.map((s) => serviceOut(doc, s));
  });
  on("POST", P + "/services", async ({ req, body }) => {
    const data = await change(req, (doc) => {
      const s = serviceIn(body);
      if (s.kind === "event" && s.starts_at <= nowLocal()) bad("موعد الفعالية يجب أن يكون في المستقبل");
      const row = { id: nextId(doc), ...s };
      doc.services.push(row);
      return serviceOut(doc, row);
    });
    return { status: 201, data };
  });
  on("PUT", P + "/services/:id", ({ req, body, params }) => change(req, (doc) => {
    const row = find(doc.services, params.id), s = serviceIn(body);
    if (row.kind !== s.kind) bad("لا يمكن تغيير نوع الخدمة");
    if (s.kind === "event" && s.capacity < seatsTaken(doc, row.id)) fail(409, "المقاعد أقل من المحجوز فعلاً");
    Object.assign(row, s);
    return serviceOut(doc, row);
  }));
  on("DELETE", P + "/services/:id", ({ req, params }) => change(req, (doc) => {
    const row = find(doc.services, params.id);
    if (doc.bookings.some((b) => b.service_id === row.id)) {
      row.active = false; // لها حجوزات: تُخفى ولا تُحذف
      return { deleted: false, deactivated: true };
    }
    doc.services = doc.services.filter((x) => x !== row);
    return { deleted: true, deactivated: false };
  }));

  const sortedAvail = (doc) => [...doc.availability]
    .sort((a, b) => a.weekday - b.weekday || a.start_time.localeCompare(b.start_time));
  on("GET", P + "/availability", async ({ req }) => sortedAvail((await provider(req)).doc));
  on("PUT", P + "/availability", ({ req, body }) => change(req, (doc) => {
    if (!Array.isArray(body) || body.length > 50) bad("قائمة غير صالحة");
    const T = /^([01]\d|2[0-3]):[0-5]\d$/;
    doc.availability = body.map((r) => {
      if (!T.test(r?.start_time) || !T.test(r?.end_time)) bad("صيغة الوقت HH:MM");
      if (r.start_time >= r.end_time) bad("وقت النهاية يجب أن يكون بعد البداية");
      return { weekday: int(r.weekday, "اليوم", 0, 6), start_time: r.start_time, end_time: r.end_time };
    });
    return sortedAvail(doc);
  }));

  on("GET", P + "/works", async ({ req }) =>
    [...(await provider(req)).doc.works].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id));
  on("POST", P + "/works", async ({ req, body }) => ({ status: 201, data: await change(req, (doc) => {
    if (doc.works.length >= 100) fail(409, "وصلت لحد الأعمال");
    const row = { id: nextId(doc), ...workIn(body) };
    doc.works.push(row);
    return row;
  }) }));
  on("PUT", P + "/works/:id", ({ req, body, params }) =>
    change(req, (doc) => Object.assign(find(doc.works, params.id), workIn(body))));
  on("DELETE", P + "/works/:id", ({ req, params }) => change(req, (doc) => {
    const row = find(doc.works, params.id);
    doc.works = doc.works.filter((x) => x !== row);
    return { deleted: true };
  }));

  on("POST", P + "/uploads", async ({ req }) => {
    const { slug } = await provider(req);
    const file = (await req.formData().catch(() => null))?.get("file");
    if (!file || typeof file === "string") bad("اختر صورة");
    if (file.size > MAX_UPLOAD) fail(413, "الصورة أكبر من 4MB");
    const bytes = Buffer.from(await file.arrayBuffer());
    const hex = bytes.subarray(0, 12).toString("hex");
    const kind = hex.startsWith("ffd8ff") ? "jpg" : hex.startsWith("89504e470d0a1a0a") ? "png"
      : hex.startsWith("52494646") && hex.slice(16) === "57454250" ? "webp" : fail(415, "الملف ليس صورة صالحة");
    const name = `${randomUUID().replaceAll("-", "")}.${kind}`;
    await media.set(`${slug}/${name}`, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
    return { status: 201, data: { url: `/media/${slug}/${name}` } };
  });
  on("GET", "/media/:slug/:name", async ({ params }) => {
    const m = /^[a-f0-9]{32}\.(jpg|png|webp)$/.exec(params.name);
    const data = m && slugState(params.slug) === "ok" && (await media.get(`${params.slug}/${params.name}`, { type: "arrayBuffer" }));
    if (!data) fail(404, "غير موجود");
    return new Response(data, { headers: {
      "content-type": m[1] === "jpg" ? "image/jpeg" : "image/" + m[1],
      "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" } });
  });

  on("GET", P + "/payment-accounts", async ({ req }) => (await provider(req)).doc.pay);
  on("POST", P + "/payment-accounts", async ({ req, body }) => ({ status: 201, data: await change(req, (doc) => {
    if (doc.pay.length >= 10) fail(409, "وصلت لحد الحسابات");
    const row = { id: nextId(doc), kind: oneOf(body.kind ?? "bank", ["bank", "wallet", "cash"], "النوع"),
      holder_name: str(body.holder_name, "اسم صاحب الحساب", 2, 80), bank: str(body.bank, "المصرف", 0, 60, ""),
      iban: str(body.iban, "IBAN", 0, 40, ""), note: str(body.note, "ملاحظة", 0, 160, ""),
      active: body.active === undefined ? true : !!body.active };
    doc.pay.push(row);
    return row;
  }) }));
  on("DELETE", P + "/payment-accounts/:id", ({ req, params }) => change(req, (doc) => {
    const row = find(doc.pay, params.id);
    doc.pay = doc.pay.filter((x) => x !== row);
    return { deleted: true };
  }));

  on("GET", P + "/bookings", async ({ req, query }) => {
    const { doc } = await provider(req);
    const status = query.get("status"), day = query.get("day");
    if (day && !isDay(day)) bad("صيغة اليوم YYYY-MM-DD");
    return doc.bookings
      .filter((b) => (!status || b.status === status) && (!day || b.starts_at.startsWith(day)))
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at)).map((b) => bookingOut(doc, b));
  });
  on("PATCH", P + "/bookings/:id", ({ req, body, params }) => change(req, (doc) => {
    const b = find(doc.bookings, params.id);
    if (body.status != null) {
      oneOf(body.status, ["confirmed", "rejected", "cancelled", "completed"], "الحالة");
      if (!(TRANSITIONS[b.status] || []).includes(body.status)) fail(409, `لا يمكن الانتقال من ${b.status} إلى ${body.status}`);
      b.status = body.status;
    }
    if (body.paid_amount != null) {
      const max = doc.services.find((s) => s.id === b.service_id).price * b.seats;
      const paid = int(body.paid_amount, "المدفوع", 0, 1e9);
      if (paid > max) bad("المدفوع أكبر من المطلوب");
      b.paid_amount = paid;
    }
    return bookingOut(doc, b);
  }));

  on("GET", P + "/reviews", async ({ req }) =>
    (await provider(req)).doc.reviews.map(({ booking_id, ...r }) => r).reverse());
  on("PATCH", P + "/reviews/:id", ({ req, body, params }) => change(req, (doc) => {
    const r = find(doc.reviews, params.id);
    r.status = oneOf(body.status, ["approved", "hidden"], "الحالة");
    return { id: r.id, status: r.status };
  }));

  on("GET", P + "/stats", async ({ req }) => {
    const { doc } = await provider(req);
    const now = nowLocal(), today = now.slice(0, 10), month = now.slice(0, 7);
    const ev = doc.services.filter((s) => s.kind === "event" && s.active && s.starts_at >= now)
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];
    return {
      today: doc.bookings.filter((b) => ACTIVE.includes(b.status) && b.starts_at.startsWith(today)).length,
      pending: doc.bookings.filter((b) => b.status === "pending").length,
      month_revenue: doc.bookings.filter((b) => ["confirmed", "completed"].includes(b.status) && b.starts_at.startsWith(month))
        .reduce((n, b) => n + b.paid_amount, 0),
      next_event: ev ? serviceOut(doc, ev) : null,
    };
  });

  // --- العامة (من الـslug فقط) ---
  on("GET", "/api/p/:slug", async ({ params }) => {
    const doc = await publicDoc(params.slug), p = full(doc.profile), sec = p.sections, now = nowLocal();
    const { slug, name, bio, city, field, avatar_url, theme, cover, button_text } = p;
    return {
      provider: { slug, name, bio, city, field, avatar_url, theme, cover, button_text, sections: sec,
        whatsapp: sec.contact || p.booking_method !== "online" ? p.whatsapp : null,
        accepting_bookings: ["trial", "active"].includes(p.status),
        ...Object.fromEntries(["logo_url", "cover_url", "works_layout", "booking_method", "min_notice_hours",
          "max_days_ahead", "allow_cancel", "cancel_hours", "terms", "thanks_message"].map((k) => [k, p[k]])),
        ...Object.fromEntries(["instagram", "facebook", "tiktok", "address", "map_url", "hours_text"]
          .map((k) => [k, sec.contact ? p[k] : ""])) },
      works: sec.works ? doc.works.filter((w) => w.visible).sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
        .map(({ id, title, category, media_url }) => ({ id, title, category, media_url })) : [],
      services: sec.services ? doc.services.filter((s) => s.active && !(s.kind === "event" && s.starts_at < now)).map((s) => {
        const { active, capacity, starts_at, ...d } = s;
        return s.kind === "event"
          ? { ...d, starts_at, capacity, seats_left: Math.max(0, capacity - seatsTaken(doc, s.id)) } : d;
      }) : [],
      reviews: sec.reviews ? doc.reviews.filter((r) => r.status === "approved").reverse().slice(0, 20)
        .map(({ first_name, rating, text }) => ({ first_name, rating, text })) : [],
      payment_accounts: doc.pay.filter((a) => a.active).map(({ id, active, ...a }) => a),
    };
  });

  on("GET", "/api/p/:slug/services/:id/slots", async ({ params, query }) => {
    const doc = await publicDoc(params.slug);
    const s = doc.services.find((x) => x.id === Number(params.id) && x.active && x.kind === "session");
    if (!s) fail(404, "الخدمة غير متاحة");
    const day = query.get("day");
    if (!isDay(day)) bad("صيغة اليوم YYYY-MM-DD");
    return { day, slots: freeSlots(doc, s, day, nowLocal()) };
  });

  on("POST", "/api/p/:slug/bookings", async ({ params, body }) => {
    const slug = (await publicDoc(params.slug)).profile.slug;
    const name = str(body.name, "الاسم", 2, 80), ph = phone(body.phone);
    const notes = str(body.notes, "ملاحظات", 0, 240, "");
    const data = await mutate(slug, (doc) => {
      const p = full(doc.profile);
      if (!["trial", "active"].includes(p.status)) fail(403, "هذه الصفحة لا تستقبل حجوزات حالياً");
      if (p.booking_method === "whatsapp") fail(403, "الحجز في هذه الصفحة عبر واتساب");
      if (p.terms.length && body.accept_terms !== true) bad("يجب الموافقة على الشروط");
      const s = doc.services.find((x) => x.id === body.service_id && x.active);
      if (!s) fail(404, "الخدمة غير متاحة");
      if (doc.bookings.filter((b) => b.customer_phone === ph && b.status === "pending").length >= 3)
        fail(429, "لديك حجوزات معلّقة كثيرة، انتظر ردّ المزوّد");
      const now = nowLocal();
      let start, seats = 1;
      if (s.kind === "session") {
        if (!body.starts_at) bad("اختر موعداً");
        start = localTime(body.starts_at);
        if (!freeSlots(doc, s, start.slice(0, 10), now).includes(start.slice(11, 16))) fail(409, "هذا الموعد غير متاح");
      } else {
        if (s.starts_at <= now) fail(409, "انتهى موعد الفعالية");
        seats = int(body.seats, "المقاعد", 1, 10, 1);
        if (seats > s.capacity - seatsTaken(doc, s.id)) fail(409, "لا توجد مقاعد كافية");
        start = s.starts_at;
      }
      const b = { id: nextId(doc), service_id: s.id, customer_name: name, customer_phone: ph, starts_at: start,
        ends_at: addMin(start, s.duration_min), seats, status: p.auto_confirm ? "confirmed" : "pending", paid_amount: 0, notes,
        tracking_token: `${slug}.${randomBytes(18).toString("base64url")}`, created_at: now };
      doc.bookings.push(b);
      return { tracking_token: b.tracking_token, status: b.status, starts_at: start,
        price: s.price * seats, deposit: s.deposit * seats };
    });
    return { status: 201, data };
  });

  async function byToken(token) {
    const slug = token.split(".")[0];
    const doc = slugState(slug) === "ok" ? await readDoc(slug) : null;
    const b = doc?.bookings.find((x) => x.tracking_token === token);
    if (!b) fail(404, "الحجز غير موجود");
    return { doc, b, slug };
  }
  /** هل يقدر العميل يلغي بنفسه الآن؟ حسب سياسة المزوّد. */
  function canCancel(p, b) {
    return p.allow_cancel && ACTIVE.includes(b.status) && addMin(nowLocal(), p.cancel_hours * 60) < b.starts_at;
  }
  on("POST", "/api/bookings/track/:token/cancel", async ({ params }) => {
    const { slug } = await byToken(params.token);
    await mutate(slug, (doc) => {
      const b = doc.bookings.find((x) => x.tracking_token === params.token);
      if (!canCancel(full(doc.profile), b)) fail(409, "لا يمكن إلغاء هذا الحجز الآن، تواصل مع المزوّد");
      b.status = "cancelled";
    });
    return { status: "cancelled" };
  });
  on("GET", "/api/bookings/track/:token", async ({ params }) => {
    const { doc, b } = await byToken(params.token);
    const s = doc.services.find((x) => x.id === b.service_id), p = full(doc.profile);
    return { can_cancel: canCancel(p, b), allow_cancel: p.allow_cancel, cancel_hours: p.cancel_hours,
      status: b.status, service_title: s.title, starts_at: b.starts_at, seats: b.seats, price: s.price * b.seats,
      paid_amount: b.paid_amount, customer_first_name: b.customer_name.split(/\s+/)[0],
      provider: { slug: doc.profile.slug, name: doc.profile.name, whatsapp: doc.profile.whatsapp } };
  });
  on("POST", "/api/bookings/track/:token/review", async ({ params, body }) => {
    const { slug } = await byToken(params.token);
    const rating = int(body.rating, "التقييم", 1, 5), text = str(body.text, "التعليق", 0, 400, "");
    await mutate(slug, (doc) => {
      const b = doc.bookings.find((x) => x.tracking_token === params.token);
      if (b.status !== "completed") fail(409, "التقييم بعد إتمام الخدمة");
      if (doc.reviews.some((r) => r.booking_id === b.id)) fail(409, "تم التقييم مسبقاً");
      doc.reviews.push({ id: nextId(doc), booking_id: b.id, first_name: b.customer_name.split(/\s+/)[0].slice(0, 40),
        rating, text, status: "pending" });
    });
    return { status: 201, data: { status: "pending" } };
  });

  return async function handle(req) {
    const url = new URL(req.url);
    try {
      let body = {};
      if (["POST", "PUT", "PATCH"].includes(req.method) && req.headers.get("content-type")?.includes("application/json")) {
        body = await req.json().catch(() => bad("JSON غير صالح"));
        if (!body || typeof body !== "object") bad("JSON غير صالح");
      }
      for (const r of routes) {
        const m = r.method === req.method && r.re.exec(url.pathname);
        if (!m) continue;
        const out = await r.handler({ req, body, query: url.searchParams, params: m.groups || {} });
        if (out instanceof Response) return out;
        const wrapped = out && typeof out.status === "number" && "data" in out;
        return Response.json(wrapped ? out.data : out, { status: wrapped ? out.status : 200, headers: { "cache-control": "no-store" } });
      }
      return Response.json({ detail: "غير موجود" }, { status: 404 });
    } catch (e) {
      if (e instanceof HttpError) return Response.json({ detail: e.message }, { status: e.status });
      console.error(e);
      return Response.json({ detail: "خطأ في الخادم" }, { status: 500 });
    }
  };
}
