// تطبيق البنات
const DESIGNER = "اسم المصممة"; // عدّلي اسمك من هنا

(() => {
  const $ = s => document.querySelector(s);
  const {esc, icon, EX, src, hydrate, cover, toast} = U;
  const {fmtDate, dateParts} = S;
  const CITIES = ["الكل", "طرابلس", "بنغازي", "مصراتة"];
  const MINE = "enaam.mine2";
  const METHODS = {bank:["تحويل مصرفي","bank"], phone:["برقم الهاتف","phone"], cash:["كاش","cash"]};
  // [العنوان، اللون، الأيقونة، مرحلة التتبع]
  const STATUS = {
    review:["نراجعوا في التحويل","wait","clock",2],
    new:["وصل حجزك","wait","clock",2],
    cashDue:["تأكد، والدفع يوم الورشة","info","check",3],
    cashPaid:["تأكد حجزك","ok","check",3],
    full:["تأكد حجزك","ok","check",3],
    deposit:["تأكد بالعربون","ok","check",3],
    missing:["التحويل ما وصلش","bad","x",2]
  };
  let city = "الكل", showAll = false, showComments = false, onHome = true, memoryIds = [];
  let draft = null; // حجز قيد التعبئة
  const liked = new Set();

  const myIds = () => { try{ return JSON.parse(localStorage.getItem(MINE)) || []; }catch(e){ return memoryIds; } };
  const addMine = id => { memoryIds = [...myIds(), id]; try{ localStorage.setItem(MINE, JSON.stringify(memoryIds)); }catch(e){} };
  const money = n => `${Number(n).toLocaleString("en-US")} د.ل`;
  const byDate = (a, b) => String(a.date).localeCompare(String(b.date));
  const link = hash => new URL("#" + hash, location.href).href;
  const backbar = (title, to, extra = "") => `<div class="backbar"><a class="ibtn" href="#${to}" aria-label="رجوع">${icon("back")}</a><h1>${title}</h1>${extra}</div>`;
  const empty = (ic, text, action = "") => `<div class="card empty">${icon(ic)}<span>${text}</span>${action}</div>`;

  // ===== الترويسة والتذييل =====
  function chrome(){
    const p = S.load().settings.profile;
    const mine = S.load().bookings.filter(b => myIds().includes(b.id)).length;
    $("#top").innerHTML = `<a class="who" href="#home"><img class="avatar" ${src(p.photo)} alt=""><span class="clip1">ورش ${esc(p.name)}</span></a>
      <div style="display:flex;gap:8px;align-items:center">
        <button type="button" class="btn pill" data-a="toNext">الورشات القادمة</button>
        <a class="ibtn" href="#mine" aria-label="حجوزاتي">${icon("ticket")}${mine ? `<i class="badge">${mine}</i>` : ""}</a>
      </div>`;
    $("#foot").innerHTML = `<div class="social">
        ${p.instagram ? `<a class="ibtn" href="https://www.instagram.com/${encodeURIComponent(p.instagram)}/" target="_blank" rel="noopener" aria-label="إنستغرام">${icon("insta")}</a>` : ""}
        ${p.whatsapp ? `<a class="ibtn" href="${esc(U.wa(p.whatsapp, "السلام عليكم"))}" target="_blank" rel="noopener" aria-label="واتساب">${icon("wa")}</a>` : ""}
      </div>تصميم وتطوير الموقع: ${esc(DESIGNER)}<br>نسخة عرض مقترحة، مش الموقع الرسمي`;
    const soon = S.load().workshops.filter(w => w.type === "next" && w.open).sort(byDate)[0];
    const ann = $("#ann");
    ann.hidden = !onHome || !soon;
    if(soon){
      const day = dateParts(soon.date);
      ann.href = "#w-" + soon.id;
      ann.innerHTML = `${esc(soon.title)} · ${day.d} ${day.m} · ${esc(soon.city)} ${soon.sample ? EX : ""}`;
    }
    $("#wafab").hidden = !onHome;
    $("#wafab").innerHTML = icon("wa");
    hydrate($("#top"));
    headerState();
  }
  // شفافة فوق الفيديو، ودافية مع السكرول
  const headerState = () => $("#top").classList.toggle("over", onHome && scrollY < $("#ann").offsetHeight + 40);

  // ===== الفيديو الغامر =====
  const v = $("#v"), stage = $("#stage"), lift = $("#lift");
  let custom, wantSound = true;
  // ظاهر = في الرئيسية، والمحتوى ما غطاهش، وما فيش شي فوقه
  const covered = () => !onHome || lift.getBoundingClientRect().top <= 72;
  const onScreen = () => !covered() && !document.querySelector(".viewer,.scrim");
  function syncVideo(){
    headerState();
    stage.style.visibility = covered() ? "hidden" : "";
    if(onScreen() && !document.hidden){ if(v.paused) play(); }
    else if(!v.paused) v.pause();
  }
  function play(){
    v.muted = !wantSound;
    v.play().catch(err => {
      if(err.name !== "NotAllowedError" || v.muted) return;
      wantSound = false; v.muted = true; v.play().catch(() => {});
    });
  }
  // لو المتصفح منع الصوت، أول لمسة أو ضغطة تفعّله
  const gestures = ["pointerup", "touchend", "click", "keydown"];
  function unlock(){
    if(!v.muted && wantSound) return gestures.forEach(g => removeEventListener(g, unlock, true));
    wantSound = true; v.muted = false;
    v.play().then(() => {
      if(!onScreen()) v.pause();
      gestures.forEach(g => removeEventListener(g, unlock, true));
    }).catch(() => { wantSound = false; v.muted = true; syncVideo(); });
  }
  gestures.forEach(g => addEventListener(g, unlock, true));

  async function loadHero(){
    const want = S.load().settings.heroVideo;
    if(want === custom) return;
    custom = want;
    v.poster = want ? "" : "media/poster.jpg";
    v.src = (want && await S.url(want)) || "media/hero.mp4";
    syncVideo();
  }
  addEventListener("scroll", syncVideo, {passive:true});
  addEventListener("resize", syncVideo);
  addEventListener("viewerclose", syncVideo);
  document.addEventListener("visibilitychange", syncVideo);

  // ===== التعليقات =====
  const commentCard = (d, withLink) => c => {
    const w = d.workshops.find(x => x.id === c.workshopId);
    return `<article class="card rv">
      <header><span class="tile">${esc(c.who.trim().charAt(0))}</span><div class="grow"><h3 class="clip1">${esc(c.who)}</h3><p class="mute">${c.source === "instagram" ? "من إنستغرام" : ""}${c.sample ? EX : ""}</p></div></header>
      <p>${esc(c.text)}</p>
      ${c.photos.length ? `<div class="pics">${c.photos.map(p => `<button type="button" class="thumb" data-a="zoom" aria-label="تكبير الصورة"><img ${src(p)} alt="صورة مع التعليق"></button>`).join("")}</div>` : ""}
      <div class="acts"><button type="button" class="like" data-a="like" data-id="${esc(c.id)}" aria-pressed="${liked.has(c.id)}">${icon("heart")}عجبني</button>${withLink && w ? `<a class="link" href="#w-${esc(w.id)}">${esc(w.title)}</a>` : ""}</div>
    </article>`;
  };

  // ===== الرئيسية =====
  function seatsLine(d, w){
    const left = S.left(d, w);
    const taken = w.seats ? Math.round((w.seats - left) / w.seats * 100) : 0;
    return `<div class="progress"><i style="width:${taken}%"></i></div><p class="mute">${!w.open ? "التسجيل مقفل" : left ? `باقي ${left} من ${w.seats} مقعد` : "اكتملت المقاعد"}</p>`;
  }
  function drawHome(){
    const d = S.load();
    const past = d.workshops.filter(w => w.type === "past").sort(byDate).reverse();
    $("#npast").textContent = `(${past.length})`;
    $("#grid").innerHTML = past.slice(0, showAll ? undefined : 4).map(w => `
      <a class="card prod past" href="#w-${esc(w.id)}">
        <div class="thumb">${cover(w)}${w.sample ? EX : ""}</div>
        <div class="pbody"><h3>${esc(w.title)}</h3><p class="mute clip1">${fmtDate(w)} · ${esc(w.city)}</p></div>
      </a>`).join("");
    const all = $("#all");
    all.hidden = past.length <= 4;
    all.innerHTML = (showAll ? "عرض أقل" : "عرض الكل") + icon("arrow");

    const comments = d.comments.filter(c => c.status === "approved");
    $("#voices").hidden = !comments.length;
    $("#comments").innerHTML = comments.slice(0, showComments ? undefined : 3).map(commentCard(d, true)).join("");
    $("#allc").hidden = comments.length <= 3;
    $("#allc").innerHTML = (showComments ? "عرض أقل" : "عرض الكل") + icon("arrow");
    $("#ncom").textContent = `(${comments.length})`;

    $("#filters").innerHTML = CITIES.map(c => `<button type="button" data-a="city" data-v="${c}" aria-pressed="${c === city}">${c}</button>`).join("");
    const next = d.workshops.filter(w => w.type === "next" && (city === "الكل" || w.city === city)).sort(byDate);
    $("#nnext").textContent = `(${next.length})`;
    $("#events").innerHTML = next.map(w => {
      const p = dateParts(w.date), left = S.left(d, w), can = w.open && left;
      return `<article class="card prod next">
        <a href="#w-${esc(w.id)}" class="thumb">${cover(w)}<span class="date"><b>${p.d}</b><span>${p.m}</span></span>${w.sample ? EX : ""}</a>
        <div class="pbody">
          <h3>${esc(w.title)}</h3><p class="mute clip1">${esc(w.city)}${w.time ? " · " + esc(w.time) : ""}</p>
          <div class="pfoot"><span class="price">${money(w.price)}</span><span class="mute">${!w.open ? "مقفل" : left ? "باقي " + left : "اكتملت"}</span></div>
          ${can ? `<a class="btn sm" href="#book-${esc(w.id)}">احجزي</a>` : `<button type="button" class="btn sm" disabled>${w.open ? "اكتملت" : "مقفل"}</button>`}
        </div>
      </article>`;
    }).join("") || `<div style="grid-column:1/-1">${empty("cal", `ما فيش ورشة معلنة ${city === "الكل" ? "" : "في " + city} توا`)}</div>`;

    // دعوة التثبيت
    let hide = false;
    try{ hide = localStorage.getItem("enaam.noinvite") === "1"; }catch(e){}
    $("#invite").hidden = hide || U.installed();
    $("#invite").innerHTML = `<div class="card invite"><span class="tile">${icon("download")}</span><span class="grow"><h3>ثبّتي التطبيق</h3></span><button type="button" class="btn sm" data-a="install">تثبيت</button><button type="button" class="ibtn" data-a="noInvite" aria-label="إخفاء">${icon("x")}</button></div>`;
    hydrate($("#home"));
  }

  // ===== صفحة ورشة سابقة =====
  function drawPast(page, d, w){
    const videos = w.media.filter(m => m.kind === "video"), photos = w.media.filter(m => m.kind === "img");
    const comments = d.comments.filter(c => c.workshopId === w.id && c.status === "approved");
    page.innerHTML = `${backbar(esc(w.title), "home", `<button type="button" class="ibtn" data-a="share" data-id="${esc(w.id)}" aria-label="مشاركة">${icon("share")}</button>`)}
      ${videos.length ? videos.map(m => `<video class="clip" ${src(m.src)} controls playsinline preload="metadata" poster="${esc(w.cover)}"></video>`).join("") : `<div class="thumb hero">${cover(w)}</div>`}
      <p class="mute" style="margin:10px 6px">${fmtDate(w)} · ${esc(w.city)}${w.place ? " · " + esc(w.place) : ""} ${w.sample ? EX : ""}</p>
      ${w.desc ? `<p class="card pad" style="font-size:.82rem">${esc(w.desc)}</p>` : ""}
      ${photos.length ? `<section class="sec"><div class="head"><h2>الصور</h2></div><div class="gallery">${photos.map(m => `<button type="button" data-a="zoom" aria-label="تكبير الصورة"><img ${src(m.src)} alt="من أجواء الورشة"></button>`).join("")}</div></section>` : ""}
      <section class="sec"><div class="head"><h2>التعليقات</h2></div><div class="stack">${comments.map(commentCard(d, false)).join("") || empty("chat", "ما فيش تعليقات توا")}</div></section>
      <a class="btn soft block" style="margin-top:16px" href="#memory-${esc(w.id)}">${icon("image")}شاركينا ذكرى</a>`;
  }

  // ===== صفحة ورشة قادمة =====
  function drawUpcoming(page, d, w){
    const can = w.open && S.left(d, w);
    page.classList.add("docked");
    page.innerHTML = `${backbar(esc(w.title), "home")}
      <div class="thumb hero">${cover(w)}</div>
      <div class="stack" style="margin-top:12px">
        <div class="info">
          <div><span>الموعد</span><b>${fmtDate(w)}</b></div><div><span>الوقت</span><b>${esc(w.time) || "يتحدد"}</b></div>
          <div><span>المكان</span><b>${esc(w.place) || "يتحدد"}</b><span>${esc(w.city)}</span></div><div><span>العربون للمقعد</span><b>${w.deposit ? money(w.deposit) : "بلا عربون"}</b></div>
        </div>
        <div class="card pad stack" style="gap:8px">${seatsLine(d, w)}${w.desc ? `<div><h3>السعر يشمل ${w.sample ? EX : ""}</h3><p style="font-size:.8rem">${esc(w.desc)}</p></div>` : ""}</div>
        <div class="cols three">
          <a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent((w.place ? w.place + " " : "") + w.city)}" target="_blank" rel="noopener">${icon("pin")}<span>الخريطة</span></a>
          <button type="button" data-a="ics" data-id="${esc(w.id)}">${icon("cal")}<span>للتقويم</span></button>
          <button type="button" data-a="share" data-id="${esc(w.id)}">${icon("share")}<span>مشاركة</span></button>
        </div>
      </div>
      <div class="dock"><div><div class="sum"><span>المقعد</span><b>${money(w.price)}</b></div>
        ${can ? `<a class="btn" href="#book-${esc(w.id)}">احجزي مكانك</a>` : `<button type="button" class="btn" disabled>${w.open ? "اكتملت المقاعد" : "التسجيل مقفل"}</button>`}</div></div>`;
  }

  // ===== الحجز على خطوات =====
  const steps = () => draft.method === "cash" ? 2 : 3;
  const total = w => w.price * draft.seats;
  const amount = w => (draft.method !== "cash" && draft.pay === "deposit" ? w.deposit : w.price) * draft.seats;
  function drawBooking(page, d, w){
    if(!w.open || !S.left(d, w)) return drawUpcoming(page, d, w);
    if(!draft || draft.id !== w.id) draft = {id:w.id, step:1, name:"", phone:"", seats:1, method:"bank", pay: w.deposit ? "deposit" : "full", file:null, preview:""};
    const max = Math.min(5, S.left(d, w));
    draft.seats = Math.min(draft.seats, max);
    const st = d.settings, k = draft.step, last = k === steps();
    const copyline = (label, value) => `<div class="copyline"><div class="grow"><span>${label}</span><b dir="auto">${esc(value)}</b></div><button type="button" class="ibtn" data-a="copy" data-v="${esc(value)}" aria-label="نسخ ${label}">${icon("copy")}</button></div>`;
    const radio = (name, value, label, extra = "", ic = "") => `<label class="pick"><input type="radio" name="${name}" value="${value}"${draft[name] === value ? " checked" : ""}><span>${ic ? icon(ic) : ""}${label}${extra ? `<b>${extra}</b>` : ""}</span></label>`;
    let body = "";
    if(k === 1) body = `
      <label class="field"><span>الاسم</span><input name="name" autocomplete="name" maxlength="40" value="${esc(draft.name)}"></label>
      <label class="field"><span>رقم الواتساب</span><input name="phone" type="tel" inputmode="tel" dir="ltr" placeholder="09X XXXXXXX" value="${esc(draft.phone)}"></label>
      <fieldset><legend>المقاعد</legend><div class="step"><button type="button" data-a="seats" data-v="1" aria-label="زيدي">+</button><output>${draft.seats}</output><button type="button" data-a="seats" data-v="-1" aria-label="نقصي">−</button></div></fieldset>`;
    if(k === 2) body = `
      <fieldset><legend>طريقة الدفع</legend><div class="cols">${Object.entries(METHODS).map(([m, [n, ic]]) => radio("method", m, n, "", ic)).join("")}</div></fieldset>
      ${draft.method !== "cash" && w.deposit ? `<fieldset><legend>المبلغ</legend><div class="cols">${radio("pay", "deposit", "العربون", money(w.deposit * draft.seats))}${radio("pay", "full", "كامل", money(total(w)))}</div></fieldset>` : ""}
      ${draft.method === "cash" ? `<div class="card empty">${icon("cash")}<span>تدفعي ${money(total(w))} يوم الورشة</span></div>` : ""}`;
    if(k === 3) body = `
      <div class="note">لا تحوّلي، هذه نسخة عرض</div>
      <div class="card pad">${draft.method === "bank"
        ? copyline("صاحبة الحساب", st.bank.name) + copyline("رقم الحساب", st.bank.account) + (st.bank.iban ? copyline("IBAN", st.bank.iban) : "")
        : copyline("الاسم", st.phonepay.name) + copyline("رقم الهاتف", st.phonepay.phone)}</div>
      <label class="upload" style="min-height:150px">${draft.preview ? `<img src="${esc(draft.preview)}" alt="إثبات التحويل">` : `${icon("upload")}<span>ارفعي صورة إثبات التحويل</span>`}<input type="file" name="proof" accept="image/*"></label>`;
    page.classList.add("docked");
    page.innerHTML = `<div class="backbar"><button type="button" class="ibtn" data-a="stepBack" aria-label="رجوع">${icon("back")}</button><h1>${["بياناتك", "الدفع", "التحويل"][k - 1]}</h1><span class="mute">${k} من ${steps()}</span></div>
      <div class="dots">${Array.from({length:steps()}, (_, i) => `<i class="${i < k ? "on" : ""}"></i>`).join("")}</div>
      <div class="card invite" style="margin-bottom:14px"><div class="thumb" style="width:52px;height:52px">${cover(w)}</div><div class="grow"><h3 class="clip1">${esc(w.title)}</h3><p class="mute">${fmtDate(w)} · ${esc(w.city)}</p></div></div>
      <form id="bf" novalidate>${body}<p class="err" id="err" role="alert"></p></form>
      <p class="mute" style="text-align:center;margin-top:10px">نسخة عرض: بياناتك تبقى على هذا الجهاز</p>
      <div class="dock"><div><div class="sum"><span>${draft.method !== "cash" && draft.pay === "deposit" && k > 1 ? "العربون" : "المجموع"}</span><b>${money(k > 1 ? amount(w) : total(w))}</b></div>
        <button class="btn" form="bf">${last ? "أكدي الحجز" : "التالي"}</button></div></div>`;
    hydrate(page);
  }

  async function submitStep(){
    const d = S.load(), w = d.workshops.find(x => x.id === draft.id), err = $("#err");
    if(draft.step === 1){
      draft.name = draft.name.trim();
      if(!draft.name) return err.textContent = "اكتبي اسمك";
      if(!/^[0-9+ ]{9,15}$/.test(draft.phone.trim())) return err.textContent = "اكتبي رقم واتساب صحيح";
    }
    if(draft.step < steps()){ draft.step++; drawBooking($("#page"), d, w); return scrollTo(0, 0); }
    if(draft.method !== "cash" && !draft.file) return err.textContent = "ارفعي صورة الإثبات";
    const btn = $(".dock .btn");
    btn.disabled = true;
    let proof = null;
    try{ if(draft.method !== "cash") proof = await S.put(draft.file); }
    catch(e){ btn.disabled = false; return err.textContent = "ما قدرناش نقرا الصورة، جربي غيرها"; }
    const b = {id:S.uid(), workshopId:w.id, title:w.title, name:draft.name, phone:draft.phone.trim(), seats:draft.seats, method:draft.method,
      status: draft.method === "cash" ? "new" : "review", total:total(w), dep:(w.deposit || 0) * draft.seats, amount:amount(w), proof, attended:false, sample:false};
    let full = false;
    const saved = S.update(x => {
      const cur = x.workshops.find(k => k.id === w.id);
      if(!cur || !cur.open || S.left(x, cur) < b.seats){ full = true; return; }
      x.bookings.push(b);
    });
    if(full){ btn.disabled = false; return err.textContent = "المقاعد تغيّرت، ارجعي وجربي من جديد"; }
    if(!saved) toast("المتصفح ما سمحش بالحفظ");
    draft = null;
    addMine(b.id);
    location.hash = "status-" + b.id;
  }

  // ===== حالة الحجز وحجوزاتي =====
  function drawStatus(page, d, b){
    const [title, tone, ic, step] = STATUS[b.status];
    const w = d.workshops.find(x => x.id === b.workshopId);
    const wa = d.settings.profile.whatsapp;
    page.innerHTML = `${backbar("حجزك", "mine")}
      <div class="card pad" style="text-align:center">
        <div class="done-icon ${tone}">${icon(ic)}</div>
        <h2>${title}</h2>
        ${step === 2 ? '<p class="mute">يوصلك التأكيد على الواتساب</p>' : ""}
        <div class="track">${["وصل الحجز", "المراجعة", "مؤكد"].map((n, i) => `<div class="${i < step ? "on" : ""}"><i></i>${n}</div>`).join("")}</div>
      </div>
      <div class="card pad" style="margin-top:12px">
        <div class="kv"><span>الورشة</span><b>${esc(b.title)}</b></div>
        ${w ? `<div class="kv"><span>الموعد</span><b>${fmtDate(w)}${w.time ? " · " + esc(w.time) : ""}</b></div>` : ""}
        <div class="kv"><span>الاسم</span><b>${esc(b.name)}</b></div>
        <div class="kv"><span>المقاعد</span><b>${b.seats}</b></div>
        <div class="kv"><span>الدفع</span><b>${METHODS[b.method][0]}</b></div>
        <div class="kv"><span>${b.status === "deposit" ? "الباقي" : "المبلغ"}</span><b>${money(b.status === "deposit" ? b.total - b.dep : b.amount)}</b></div>
      </div>
      ${b.status === "missing" ? `<label class="upload" style="margin-top:12px">${icon("upload")}<span>ارفعي إثبات جديد</span><input type="file" id="again" data-id="${esc(b.id)}" accept="image/*"></label>` : ""}
      ${w ? `<div class="cols three" style="margin-top:12px">
        <a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent((w.place ? w.place + " " : "") + w.city)}" target="_blank" rel="noopener">${icon("pin")}<span>الخريطة</span></a>
        <button type="button" data-a="ics" data-id="${esc(w.id)}">${icon("cal")}<span>للتقويم</span></button>
        <button type="button" data-a="share" data-id="${esc(w.id)}">${icon("share")}<span>مشاركة</span></button></div>` : ""}
      ${wa ? `<a class="btn soft block" style="margin-top:12px" target="_blank" rel="noopener" href="${esc(U.wa(wa, `السلام عليكم، بخصوص حجزي في ${b.title} باسم ${b.name}`))}">${icon("wa")}كلمي ${esc(d.settings.profile.name)}</a>` : ""}`;
  }
  function drawMine(page, d){
    const list = d.bookings.filter(b => myIds().includes(b.id)).reverse();
    page.innerHTML = `${backbar("حجوزاتي", "home")}
      ${list.length ? `<div class="card list">${list.map(b => {
        const [title, tone] = STATUS[b.status];
        return `<a class="li" href="#status-${esc(b.id)}"><span class="tile">${icon("ticket")}</span><span class="grow"><b class="clip1">${esc(b.title)}</b><span class="status ${tone}">${title}</span></span>${icon("next")}</a>`;
      }).join("")}</div>` : empty("ticket", "ما عندكش حجوزات بعد", '<button type="button" class="btn sm" data-a="toNext">شوفي الورشات</button>')}`;
  }

  // ===== ذكرى من QR =====
  let picks = [];
  function drawMemory(page, d, w){
    picks = [];
    page.innerHTML = `${backbar("شاركينا ذكرى", "w-" + esc(w.id))}
      <p class="mute" style="margin:0 6px 12px">${esc(w.title)}</p>
      <form id="mf" data-id="${esc(w.id)}" novalidate>
        <div class="gallery" id="picks"></div>
        <label class="field"><span>تعليقك</span><textarea name="text" rows="4" maxlength="400"></textarea></label>
        <label class="field"><span>اسمك (اختياري)</span><input name="who" maxlength="30"></label>
        <p class="err" id="err" role="alert"></p>
        <button class="btn block">ابعتي</button>
        <p class="mute" style="text-align:center">تظهر بعد المراجعة. ما ترفعيش صورة بنت ثانية بلا إذنها.</p>
      </form>`;
    drawPicks();
  }
  function drawPicks(){
    $("#picks").innerHTML = picks.map((p, i) => `<div><img src="${esc(p.url)}" alt=""><button type="button" class="ibtn" data-a="unpick" data-v="${i}" aria-label="شيلي" style="position:absolute;top:4px;left:4px;width:30px;height:30px;border-radius:50%">${icon("x")}</button></div>`).join("")
      + (picks.length < 3 ? `<label class="upload" style="min-height:0">${icon("image")}<span>صورة</span><input type="file" id="pics" accept="image/*" multiple></label>` : "");
  }
  async function submitMemory(form){
    const text = form.elements.text.value.trim(), err = $("#err"), btn = form.querySelector(".btn");
    if(!text) return err.textContent = "اكتبي تعليقك";
    btn.disabled = true;
    let photos;
    try{ photos = await Promise.all(picks.map(p => S.put(p.file))); }
    catch(e){ btn.disabled = false; return err.textContent = "ما قدرناش نقرا صورة من الصور"; }
    const saved = S.update(x => x.comments.unshift({id:S.uid(), workshopId:form.dataset.id, text, who:form.elements.who.value.trim() || "وحدة من البنات", photos, status:"pending", source:"qr", sample:false}));
    $("#page").innerHTML = `<div class="card empty" style="margin-top:40px"><div class="done-icon ok">${icon("check")}</div><h2>${saved ? "وصلت" : "ما قدرناش نحفظها"}</h2><span>${saved ? "تظهر بعد المراجعة" : "المتصفح مانع الحفظ"}</span><a class="btn sm" href="#home">الرئيسية</a></div>`;
  }

  // ===== ملف التقويم =====
  function ics(w){
    const day = w.date.replace(/-/g, "");
    const t = String(w.time || "").match(/(\d{1,2})(?::(\d{2}))?\s*(م|ص)?/);
    let when = `DTSTART;VALUE=DATE:${day}`;
    if(t){
      let h = +t[1] % 12; if(t[3] === "م") h += 12;
      when = `DTSTART:${day}T${String(h).padStart(2, "0")}${t[2] || "00"}00\r\nDURATION:PT2H`;
    }
    const clean = s => String(s).replace(/([,;\\])/g, "\\$1").replace(/\n/g, " ");
    const body = ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//enaam-demo//AR","BEGIN:VEVENT",`UID:${w.id}@enaam-demo`,
      `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, "")}`, when, `SUMMARY:${clean(w.title)}`, `LOCATION:${clean([w.place, w.city].filter(Boolean).join("، "))}`,"END:VEVENT","END:VCALENDAR"].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([body], {type:"text/calendar"}));
    a.download = "workshop.ics";
    document.body.append(a); a.click(); a.remove();
    toast("نزل ملف التقويم");
  }

  // ===== التنقل =====
  function parse(){
    const hash = location.hash.slice(1), i = hash.indexOf("-");
    return i < 0 ? [hash, ""] : [hash.slice(0, i), hash.slice(i + 1)];
  }
  function route(){
    const [kind, id] = parse(), d = S.load(), page = $("#page");
    const w = d.workshops.find(x => x.id === id), b = d.bookings.find(x => x.id === id);
    let draw = null;
    if(kind === "w" && w) draw = () => w.type === "next" ? drawUpcoming(page, d, w) : drawPast(page, d, w);
    else if(kind === "book" && w && w.type === "next") draw = () => drawBooking(page, d, w);
    else if(kind === "status" && b) draw = () => drawStatus(page, d, b);
    else if(kind === "mine") draw = () => drawMine(page, d);
    else if(kind === "memory" && w) draw = () => drawMemory(page, d, w);
    if(kind !== "book") draft = null;

    U.close(); document.querySelector(".viewer [data-x]")?.click();
    document.querySelectorAll("video").forEach(x => x.pause());
    onHome = !draw;
    $("#home").hidden = !onHome; page.hidden = onHome;
    page.className = "page"; page.innerHTML = "";
    $("#foot").hidden = kind === "book" || kind === "memory";
    chrome();
    if(draw){ draw(); hydrate(page); } else drawHome();
    scrollTo(0, 0);
    syncVideo();
  }

  // ===== الأحداث =====
  const actions = {
    wa(){
      const n = S.load().settings.profile.whatsapp;
      if(!n) return toast("رقم واتساب مثال: 0000000000");
      window.open(U.wa(n, "السلام عليكم، حابة نسأل على الورش"), "_blank", "noopener");
    },
    allPast(){ showAll = !showAll; drawHome(); if(!showAll) $("#grid").scrollIntoView({block:"center"}); },
    allComments(){ showComments = !showComments; drawHome(); if(!showComments) $("#voices").scrollIntoView(); },
    city(el){ city = el.dataset.v; drawHome(); },
    toNext(){
      const to = () => $("#upcoming").scrollIntoView({behavior:"smooth"});
      if(onHome) return to();
      location.hash = "home"; setTimeout(to, 80);
    },
    zoom(el){ U.zoom(el.querySelector("img").src); syncVideo(); },
    like(el){ const id = el.dataset.id; liked.has(id) ? liked.delete(id) : liked.add(id); el.setAttribute("aria-pressed", liked.has(id)); },
    share(el){ const w = S.load().workshops.find(x => x.id === el.dataset.id); U.share(w.title, link("w-" + w.id)); },
    ics(el){ ics(S.load().workshops.find(x => x.id === el.dataset.id)); },
    copy(el){ U.copy(el.dataset.v); },
    install(){ U.install(); },
    noInvite(){ try{ localStorage.setItem("enaam.noinvite", "1"); }catch(e){} $("#invite").hidden = true; },
    seats(el){
      const d = S.load(), w = d.workshops.find(x => x.id === draft.id);
      draft.seats = Math.min(5, S.left(d, w), Math.max(1, draft.seats + +el.dataset.v));
      drawBooking($("#page"), d, w);
    },
    stepBack(){
      if(draft.step === 1) return location.hash = "w-" + draft.id;
      draft.step--;
      const d = S.load();
      drawBooking($("#page"), d, d.workshops.find(x => x.id === draft.id));
    },
    unpick(el){ picks.splice(+el.dataset.v, 1); drawPicks(); }
  };
  document.addEventListener("click", e => {
    const el = e.target.closest("[data-a]");
    if(el && actions[el.dataset.a]) actions[el.dataset.a](el);
  });
  document.addEventListener("input", e => {
    if(draft && e.target.form?.id === "bf" && (e.target.name === "name" || e.target.name === "phone")) draft[e.target.name] = e.target.value;
  });
  document.addEventListener("change", async e => {
    const el = e.target;
    if(el.id === "pics"){
      for(const file of [...el.files].slice(0, 3 - picks.length)) picks.push({file, url:URL.createObjectURL(file)});
      return drawPicks();
    }
    if(el.id === "again" && el.files[0]){
      try{
        const proof = await S.put(el.files[0]);
        S.update(x => Object.assign(x.bookings.find(k => k.id === el.dataset.id), {proof, status:"review"}));
        route(); toast("وصل الإثبات");
      }catch(x){ toast("ما قدرناش نقرا الصورة"); }
      return;
    }
    if(!draft || el.form?.id !== "bf") return;
    if(el.name === "proof"){
      draft.file = el.files[0] || null;
      draft.preview = draft.file ? URL.createObjectURL(draft.file) : "";
    } else if(el.name === "method" || el.name === "pay") draft[el.name] = el.value;
    else return;
    const d = S.load();
    drawBooking($("#page"), d, d.workshops.find(x => x.id === draft.id));
  });
  document.addEventListener("submit", e => {
    e.preventDefault();
    if(e.target.id === "bf" && draft) submitStep();
    if(e.target.id === "mf") submitMemory(e.target);
  });
  addEventListener("hashchange", route);

  // تغييرات من لوحة إنعام (تبويب ثاني على نفس الجهاز). ما نلمسوش نموذج مفتوح.
  addEventListener("storage", e => {
    if(e.key !== S.KEY) return;
    const kind = parse()[0];
    if(onHome){ chrome(); drawHome(); loadHero(); }
    else if(!["book", "memory"].includes(kind)) route();
  });
  addEventListener("caninstall", () => { if(onHome) drawHome(); });

  history.scrollRestoration = "manual";
  route();
  loadHero();
  U.sw();
})();
