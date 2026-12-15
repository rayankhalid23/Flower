// لوحة إنعام (معاينة: كل شي محلي على هذا الجهاز)
(() => {
  const $ = s => document.querySelector(s);
  const {esc, icon, EX, src, hydrate, cover, sheet, close, toast} = U;
  const {fmtDate, waiting, paid, due} = S;
  const METHODS = {bank:"تحويل مصرفي", phone:"دفع برقم الهاتف", cash:"كاش"};
  const STATUS = {review:["تنتظر المراجعة","wait"], new:["كاش جديد","wait"], cashDue:["يدفع يوم الورشة","info"], cashPaid:["استلمتي المبلغ","ok"], full:["مدفوع كامل","ok"], deposit:["عربون","info"], missing:["ما وصلش","bad"]};
  const CITIES = ["مصراتة", "طرابلس", "بنغازي"];

  let logged = false;
  try{ logged = sessionStorage.getItem("enaam.admin") === "1"; }catch(e){}
  const view = {shops:"next", shop:"girls", books:"wait", talk:"pending", q:""};

  const save = fn => { const ok = S.update(fn); if(!ok) toast("المتصفح ما سمحش بالحفظ"); return ok; };
  const num = n => Number(n || 0).toLocaleString("en-US");
  const go = hash => { location.hash = hash; };
  const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);
  const status = b => `<span class="status ${STATUS[b.status][1]}">${STATUS[b.status][0]}</span>`;
  const empty = (ic, text, action = "") => `<div class="card empty">${icon(ic)}<span>${text}</span>${action}</div>`;
  const backbar = (title, to, extra = "") => `<div class="backbar"><a class="ibtn" href="#${to}" aria-label="رجوع">${icon("back")}</a><h1>${title}</h1>${extra}</div>`;
  const seg = (name, value, options) => `<div class="seg" role="group">${options.map(([k, n]) => `<button type="button" data-a="seg" data-k="${name}" data-v="${k}" aria-pressed="${k === value}">${n}</button>`).join("")}</div>`;
  const chips = (name, value, options) => `<div class="chips" role="group">${options.map(([k, n]) => `<button type="button" data-a="seg" data-k="${name}" data-v="${k}" aria-pressed="${k === value}">${n}</button>`).join("")}</div>`;
  const meter = (n, of) => `<div class="progress"><i style="width:${of ? Math.min(100, Math.round(n / of * 100)) : 0}%"></i></div>`;
  const workshopBookings = (d, id) => d.bookings.filter(b => b.workshopId === id);

  // ===== الرئيسية =====
  function homeView(d){
    const past = d.workshops.filter(w => w.type === "past"), next = d.workshops.filter(w => w.type === "next").sort((a, b) => a.date.localeCompare(b.date));
    const sampleMoney = d.bookings.some(b => b.sample);
    const wait = d.bookings.filter(waiting).reverse(), talk = d.comments.filter(c => c.status === "pending").length;
    const near = next[0];
    const stat = (v, label, sample) => `<div class="card stat"><b>${v}</b><span>${label}</span>${sample ? EX : ""}</div>`;
    return `
      <div class="money">
        <div><span>الإيراد المؤكد ${sampleMoney ? EX : ""}</span><b>${num(sum(d.bookings, paid))}</b> <span style="display:inline">د.ل</span></div>
        <div class="pend"><span>معلّق</span><b>${num(sum(d.bookings, due))}</b> <span style="display:inline">د.ل</span></div>
      </div>
      <div class="trio" style="margin-top:8px">
        ${stat(d.workshops.length, "ورشة", d.workshops.some(w => w.sample))}
        ${stat(sum(past, w => w.attendees || 0), "بنت دربتيها", past.some(w => w.attendees && (w.sample || w.attendeesSample)))}
        ${stat(sum(next, w => S.booked(d, w.id)), "مقعد محجوز", sampleMoney)}
      </div>
      <section class="sec">
        <div class="head"><h2>تحتاج منك الآن</h2></div>
        ${wait.length || talk ? `<div class="card list">
          ${wait.slice(0, 3).map(b => `<button type="button" class="li" data-a="booking" data-id="${esc(b.id)}"><span class="tile amber">${icon("ticket")}</span><span class="grow"><b class="clip1">${esc(b.name)}</b><span class="mute clip1" style="display:block">${esc(b.title)} · ${num(b.amount)} د.ل</span></span>${status(b)}</button>`).join("")}
          ${wait.length > 3 ? `<a class="li" href="#books"><span class="tile slate">${icon("ticket")}</span><span class="grow"><b>كل الحجوزات (${wait.length})</b></span>${icon("next")}</a>` : ""}
          ${talk ? `<a class="li" href="#talk"><span class="tile violet">${icon("chat")}</span><span class="grow"><b>تعليقات تنتظر: ${talk}</b></span>${icon("next")}</a>` : ""}
        </div>` : empty("check", "كل شي تمام")}
      </section>
      <section class="sec">
        <div class="head"><h2>أقرب ورشة</h2></div>
        ${near ? `<a class="card near" href="#shop-${esc(near.id)}">
          <div class="line"><div class="thumb">${cover(near)}</div><div class="grow"><h3 class="clip1">${esc(near.title)}</h3><p class="mute">${fmtDate(near)} · ${esc(near.city)}</p>${near.sample ? EX : ""}</div></div>
          ${meter(S.booked(d, near.id), near.seats)}
          <p class="mute" style="margin-top:6px">${S.booked(d, near.id)} من ${near.seats} مقعد</p>
        </a>` : empty("flower", "ما فيش ورشة قادمة", '<a class="btn sm" href="#new-next">أضيفي ورشة</a>')}
      </section>`;
  }

  // ===== ورشاتي =====
  function shopsView(d){
    const list = d.workshops.filter(w => w.type === view.shops).sort((a, b) => view.shops === "next" ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date));
    return `${seg("shops", view.shops, [["next","القادمة"], ["past","السابقة"]])}
      <div class="stack" style="margin-top:12px">
        ${list.map(w => {
          const n = S.booked(d, w.id);
          return `<a class="card shop" href="#shop-${esc(w.id)}">
            <div class="thumb">${cover(w)}</div>
            <div class="grow"><h3 class="clip1">${esc(w.title)}</h3><p class="mute clip1">${fmtDate(w)} · ${esc(w.city)}</p>
              ${w.type === "next" ? `${meter(n, w.seats)}<p class="mute">${n}/${w.seats}${w.open ? "" : " · التسجيل مقفل"} ${w.sample ? EX : ""}</p>`
              : `<p class="mute">${w.attendees || 0} حاضرة ${w.sample || (w.attendeesSample && w.attendees) ? EX : ""}</p>`}
            </div>${icon("next")}
          </a>`;
        }).join("") || empty("flower", "ما فيش ورش هنا", `<a class="btn sm" href="#new-${view.shops}">أضيفي ورشة</a>`)}
      </div>`;
  }

  function shopView(d, w){
    const next = w.type === "next", books = workshopBookings(d, w.id), n = S.booked(d, w.id);
    const tabs = next ? [["girls", `المسجلات ${books.length}`], ["media", `الوسائط ${w.media.length}`]] : [["media", `الوسائط ${w.media.length}`], ["talk", "التعليقات"]];
    const tab = tabs.some(t => t[0] === view.shop) ? view.shop : tabs[0][0];
    let body = "";
    if(tab === "girls") body = books.length ? `<div class="card list">${books.map(b => `<div class="li">
        <button type="button" class="attend" data-a="attend" data-id="${esc(b.id)}" aria-pressed="${!!b.attended}" aria-label="حضرت">${icon("check")}</button>
        <button type="button" class="grow" style="text-align:start" data-a="booking" data-id="${esc(b.id)}"><b class="clip1">${esc(b.name)}</b><span class="mute">${b.seats} مقعد</span></button>
        ${status(b)}</div>`).join("")}</div>
        <p class="mute" style="text-align:center;margin-top:8px">حضرن: ${sum(books.filter(b => b.attended), b => b.seats)} من ${n}</p>`
      : empty("users", "ما فيش حجوزات بعد");
    if(tab === "media") body = `<div class="gallery">
        <label class="upload">${icon("plus")}<span>أضيفي</span><input type="file" data-f="media" accept="image/*,video/*" multiple></label>
        ${w.media.map((m, i) => `<div>${m.kind === "img" ? `<button type="button" data-a="zoom" style="width:100%;height:100%;padding:0"><img ${src(m.src)} alt=""></button>` : `<video ${src(m.src)} muted playsinline preload="metadata"></video>`}<button type="button" class="rm" data-a="rm" data-i="${i}" aria-label="شيلي">${icon("x")}</button></div>`).join("")}
      </div>`;
    if(tab === "talk"){
      const list = d.comments.filter(c => c.workshopId === w.id);
      body = list.length ? `<div class="stack">${list.map(commentCard(d)).join("")}</div>` : empty("chat", "ما فيش تعليقات");
    }
    return `${backbar(esc(w.title), "shops", `<button type="button" class="ibtn" data-a="more" aria-label="خيارات">${icon("dots")}</button>`)}
      ${w.cover || w.media.length ? `<div class="thumb hero">${cover(w)}${w.sample ? EX : ""}</div>`
        : `<label class="upload hero">${icon("image")}<span>أضيفي صورة الورشة</span><input type="file" data-f="media" accept="image/*,video/*" multiple></label>`}
      <p class="mute" style="margin:8px 6px">${fmtDate(w)}${w.time ? " · " + esc(w.time) : ""} · ${esc(w.city)}${w.place ? " · " + esc(w.place) : ""}</p>
      <div class="stack">
        ${next ? `<div class="card">
          <div class="facts"><div><b>${n}/${w.seats}</b><span>محجوز</span></div><div><b>${num(sum(books, paid))}</b><span>مؤكد د.ل</span></div><div><b>${num(sum(books, due))}</b><span>معلّق د.ل</span></div></div>
          <button type="button" class="switch-row" role="switch" aria-checked="${w.open}" data-a="open" style="border-top:1px solid var(--line)">التسجيل مفتوح<span class="sw"></span></button>
        </div>` : ""}
        <div class="actions">
          <a href="#edit-${esc(w.id)}">${icon("edit")}<span>تعديل</span></a>
          ${next ? `<button type="button" data-a="manual">${icon("plus")}<span>حجز يدوي</span></button>` : ""}
          <button type="button" data-a="qr">${icon("qr")}<span>رمز QR</span></button>
          <button type="button" data-a="share">${icon("share")}<span>مشاركة</span></button>
        </div>
        ${seg("shop", tab, tabs)}
        <div>${body}</div>
      </div>`;
  }

  const dayText = iso => iso ? fmtDate({date:iso}) : "اختاري اليوم";
  function formView(w){
    const next = w.type === "next";
    const f = (name, label, value, type = "text", extra = "") => `<label class="field"><span>${label}</span><input name="${name}" type="${type}" value="${esc(value ?? "")}" ${extra}></label>`;
    return `${backbar(w.id ? "تعديل الورشة" : next ? "ورشة قادمة" : "ورشة سابقة", w.id ? "shop-" + esc(w.id) : "shops")}
      <form id="wf" data-form="workshop" data-id="${esc(w.id || "")}" data-type="${w.type}" novalidate>
        ${f("title", "اسم الورشة", w.title, "text", "maxlength=60")}
        <fieldset><legend>المدينة</legend><div class="cols">${CITIES.map(c => `<label class="pick"><input type="radio" name="city" value="${c}"${c === w.city ? " checked" : ""}><span>${c}</span></label>`).join("")}</div></fieldset>
        <div class="cols"><label class="field"><span>التاريخ</span><span class="datebox"><b id="dtext" style="font-weight:400">${dayText(w.date)}</b>${icon("cal")}<input name="date" type="date" value="${esc(w.date || "")}" aria-label="التاريخ"></span></label>${next ? f("time", "الوقت", w.time, "text", 'placeholder="4:00 م"') : f("attendees", "الحاضرات", w.attendees, "number", "min=0 inputmode=numeric")}</div>
        ${f("place", "المكان", w.place)}
        ${next ? `<div class="cols">${f("price", "السعر د.ل", w.price, "number", "min=0 inputmode=numeric")}${f("deposit", "العربون د.ل", w.deposit, "number", "min=0 inputmode=numeric")}${f("seats", "المقاعد", w.seats, "number", "min=1 inputmode=numeric")}</div>` : ""}
        <label class="field"><span>${next ? "السعر يشمل" : "وصف قصير"}</span><textarea name="desc" rows="3">${esc(w.desc)}</textarea></label>
        ${w.sample ? '<div class="card"><button type="button" class="switch-row" role="switch" aria-checked="true" data-a="flip">بيانات مثال<span class="sw"></span></button></div>' : ""}
        <p class="err" id="ferr" role="alert"></p>
      </form>
      <div class="savebar"><button class="btn" form="wf">احفظي</button></div>`;
  }

  // ===== الحجوزات =====
  function bookList(d){
    const q = view.q.trim();
    const list = d.bookings.filter(b => {
      if(q && !(b.name + " " + b.phone + " " + b.title).includes(q)) return false;
      return view.books === "all" || (view.books === "wait" ? waiting(b) : ["full","deposit","cashDue","cashPaid"].includes(b.status));
    }).reverse();
    return list.length ? `<div class="card list">${list.map(b => `<button type="button" class="li" data-a="booking" data-id="${esc(b.id)}">
        <span class="tile">${esc(b.name.trim().charAt(0))}</span>
        <span class="grow"><b class="clip1">${esc(b.name)} ${b.sample ? EX : ""}</b><span class="mute clip1" style="display:block">${esc(b.title)} · ${b.seats} مقعد</span></span>
        <span style="text-align:end"><b>${num(b.amount)} د.ل</b>${status(b)}</span></button>`).join("")}</div>`
      : empty("ticket", q ? "ما لقيناش نتيجة" : "ما فيش حجوزات هنا");
  }
  const booksView = d => `<label class="search">${icon("search")}<input id="q" type="search" placeholder="ابحثي بالاسم أو الرقم" value="${esc(view.q)}"></label>
    <div style="margin:10px 0 12px">${chips("books", view.books, [["wait",`تنتظر ${d.bookings.filter(waiting).length}`], ["ok","مؤكدة"], ["all","الكل"]])}</div>
    <div id="blist">${bookList(d)}</div>`;

  function message(b, w){
    const when = w ? ` يوم ${fmtDate(w)}` : "";
    const head = `أهلاً ${b.name}، `;
    const body = {
      review:`وصلنا حجزك في ${b.title} وقاعدين نراجعوا التحويل.`,
      new:`وصلنا حجزك في ${b.title} (${b.seats} مقعد)، والدفع ${b.total} د.ل كاش يوم الورشة. نأكدوه؟`,
      cashDue:`حجزك في ${b.title} مثبت، والدفع ${b.total} د.ل كاش يوم الورشة.`,
      cashPaid:`تأكد حجزك في ${b.title}، نستنوك${when}.`,
      full:`تأكد حجزك في ${b.title} ووصلنا المبلغ كامل. نستنوك${when}.`,
      deposit:`وصل العربون وتأكد حجزك في ${b.title}. الباقي ${b.total - b.dep} د.ل يوم الورشة.`,
      missing:`التحويل متاع ${b.title} ما وصلش، ممكن تراجعيه وتبعتي الإثبات؟`
    };
    return head + body[b.status];
  }
  function bookingSheet(id){
    const d = S.load(), b = d.bookings.find(x => x.id === id);
    if(!b) return;
    const w = d.workshops.find(x => x.id === b.workshopId);
    const options = b.method === "cash" ? [["cashDue","يوم الورشة"], ["cashPaid","استلمت"]] : [["full","مدفوع كامل"], ["deposit","عربون"], ["missing","ما وصلش"]];
    sheet(b.name, `
      <div class="card pad">
        <div class="kv"><span>الحالة</span><b>${status(b)}</b></div>
        <div class="kv"><span>الورشة</span><b>${esc(b.title)}</b></div>
        <div class="kv"><span>الواتساب</span><b dir="ltr">${esc(b.phone || "-")}</b></div>
        <div class="kv"><span>المقاعد</span><b>${b.seats}</b></div>
        <div class="kv"><span>الدفع</span><b>${METHODS[b.method]}</b></div>
        <div class="kv"><span>المبلغ</span><b>${num(b.amount)} من ${num(b.total)} د.ل</b></div>
      </div>
      ${b.method === "cash" ? "" : b.proof ? `<button type="button" class="thumb" style="height:180px;width:100%;padding:0" data-proof aria-label="تكبير الإثبات"><img ${src(b.proof)} alt="إثبات التحويل"></button>`
        : `<div class="card empty" style="padding:18px">${icon("image")}<span>${b.sample ? "إثبات تجريبي بلا صورة" : "ما فيش إثبات"}</span></div>`}
      <div class="cols">${options.map(([k, n]) => `<button type="button" class="btn ${b.status === k ? "" : "line"}" data-set="${k}" aria-pressed="${b.status === k}">${n}</button>`).join("")}</div>
      ${b.phone ? `<a class="btn soft block" target="_blank" rel="noopener" href="${esc(U.wa(b.phone, message(b, w)))}">${icon("wa")}راسليها على الواتساب</a>` : ""}
      ${b.method === "cash" ? "" : '<p class="mute" style="text-align:center">تأكدي من وصول المبلغ في حسابك</p>'}`,
      el => {
        el.querySelectorAll("[data-set]").forEach(btn => btn.onclick = () => {
          const before = b.status, after = btn.dataset.set;
          if(before === after) return;
          const set = s => { save(x => { const k = x.bookings.find(y => y.id === id); if(k) k.status = s; }); draw(); };
          set(after); bookingSheet(id);
          toast(STATUS[after][0], () => { set(before); bookingSheet(id); });
        });
        const proof = el.querySelector("[data-proof]");
        if(proof) proof.onclick = () => U.zoom(proof.querySelector("img").src);
      });
  }

  function manualSheet(w){
    let seats = 1;
    const max = S.left(S.load(), w);
    if(!max) return toast("المقاعد اكتملت");
    sheet("حجز يدوي", `<form id="mf" novalidate>
        <label class="field"><span>الاسم</span><input name="nm"></label>
        <label class="field"><span>الواتساب</span><input name="ph" type="tel" dir="ltr" inputmode="tel"></label>
        <div class="step"><button type="button" data-d="1" aria-label="زيدي">+</button><output>1</output><button type="button" data-d="-1" aria-label="نقصي">−</button></div>
        <fieldset><legend>الدفع</legend><div class="cols">${[["cashPaid","كاش واستلمت"], ["cashDue","يوم الورشة"], ["full","تحويل وصل"]].map(([k, n], i) => `<label class="pick"><input type="radio" name="st" value="${k}"${i ? "" : " checked"}><span>${n}</span></label>`).join("")}</div></fieldset>
        <p class="err" role="alert"></p>
        <button class="btn block">سجّلي</button>
      </form>`, el => {
      el.querySelectorAll("[data-d]").forEach(b => b.onclick = () => { seats = Math.min(max, Math.max(1, seats + +b.dataset.d)); el.querySelector("output").textContent = seats; });
      el.querySelector("form").onsubmit = e => {
        e.preventDefault();
        const f = e.target.elements, name = f.nm.value.trim();
        if(!name){ el.querySelector(".err").textContent = "اكتبي الاسم"; return; }
        const st = f.st.value;
        save(x => x.bookings.push({id:S.uid(), workshopId:w.id, title:w.title, name, phone:f.ph.value.trim(), seats, method: st === "full" ? "bank" : "cash", status:st,
          total:w.price * seats, dep:(w.deposit || 0) * seats, amount:w.price * seats, proof:null, attended:false, sample:false}));
        close(); draw(); toast("انضاف الحجز");
      };
    });
  }

  const linkFor = (w, kind) => new URL(`app.html#${kind}-${w.id}`, location.href).href;
  function qrSheet(w){
    const url = linkFor(w, "memory");
    const local = /^(localhost|127\.|192\.168\.|$)/.test(location.hostname);
    sheet("رمز الذكريات", `<div class="print-card"><h2>شاركينا ذكرى</h2><p class="mute" style="margin-bottom:10px">${esc(w.title)}</p>${QR.svg(url)}<p class="mute" style="margin-top:8px">امسحي الرمز بكاميرا جوالك</p></div>
      <div class="cols no-print"><button type="button" class="btn" data-print>${icon("print")}اطبعي</button><button type="button" class="btn line" data-copy>${icon("copy")}انسخي الرابط</button></div>
      ${local ? '<p class="mute no-print" style="text-align:center">الرمز يشتغل من جوال ثاني بعد نشر الموقع</p>' : ""}`, el => {
      el.querySelector("[data-print]").onclick = () => print();
      el.querySelector("[data-copy]").onclick = () => U.copy(url, "انتسخ الرابط");
    });
  }

  function moreSheet(w){
    sheet("خيارات الورشة", `<div class="card list">
      ${w.type === "next" ? `<button type="button" class="li" data-m="topast"><span class="tile green">${icon("check")}</span><span class="grow"><b>انتهت، انقليها للسابقة</b></span></button>` : ""}
      <a class="li" href="#edit-${esc(w.id)}" data-close><span class="tile blue">${icon("edit")}</span><span class="grow"><b>تعديل</b></span></a>
      <button type="button" class="li" data-m="del"><span class="tile red">${icon("trash")}</span><span class="grow"><b>حذف الورشة</b></span></button></div>`, el => {
      el.querySelectorAll("[data-m]").forEach(b => b.onclick = () => {
        if(b.dataset.m === "topast"){
          const before = {...w};
          const came = sum(workshopBookings(S.load(), w.id).filter(x => x.attended), x => x.seats);
          save(d => Object.assign(d.workshops.find(k => k.id === w.id), {type:"past", attendees: came || S.booked(d, w.id), attendeesSample:w.sample}));
          close(); view.shop = "media"; draw();
          return toast("انتقلت للسابقة", () => { save(d => { const i = d.workshops.findIndex(k => k.id === w.id); d.workshops[i] = before; }); draw(); });
        }
        sheet("تحذفي الورشة؟", `<p class="mute">تنحذف معاها صورها وتعليقاتها. الحجوزات تبقى.</p><div class="cols"><button type="button" class="btn danger" data-yes>احذفي</button><button type="button" class="btn line" data-close>لا</button></div>`, c => {
          c.querySelector("[data-yes]").onclick = () => {
            const d0 = S.load();
            const gone = d0.workshops.find(k => k.id === w.id), comments = d0.comments.filter(x => x.workshopId === w.id);
            save(d => { d.workshops = d.workshops.filter(k => k.id !== w.id); d.comments = d.comments.filter(x => x.workshopId !== w.id); });
            close(); view.shops = gone.type; go("shops");
            // الملفات المرفوعة تنمسح بعد ما تفوت فرصة التراجع
            const timer = setTimeout(() => { gone.media.forEach(m => S.del(m.src)); comments.forEach(x => x.photos.forEach(S.del)); }, 6500);
            toast("انحذفت الورشة", () => { clearTimeout(timer); save(d => { d.workshops.push(gone); d.comments.push(...comments); }); draw(); });
          };
        });
      });
    });
  }

  // ===== التعليقات =====
  const commentCard = d => c => {
    const w = d.workshops.find(x => x.id === c.workshopId);
    return `<article class="card pad">
      <div style="display:flex;align-items:center;gap:10px"><span class="tile">${esc(c.who.trim().charAt(0))}</span><div class="grow"><h3 class="clip1">${esc(c.who)} ${c.sample ? EX : ""}</h3><p class="mute clip1">${esc(w ? w.title : "ورشة محذوفة")}${c.source === "instagram" ? " · إنستغرام" : ""}</p></div></div>
      <p class="quote">${esc(c.text)}</p>
      ${c.photos.length ? `<div class="pics">${c.photos.map(p => `<button type="button" class="thumb" data-a="zoom" aria-label="تكبير"><img ${src(p)} alt=""></button>`).join("")}</div>` : ""}
      <div class="cols" style="margin-top:12px">
        ${c.status !== "approved" ? `<button type="button" class="btn sm" data-a="comment" data-id="${esc(c.id)}" data-v="approved">${icon("check")}انشري</button>` : ""}
        ${c.status !== "rejected" ? `<button type="button" class="btn sm line" data-a="comment" data-id="${esc(c.id)}" data-v="rejected">${c.status === "approved" ? "أخفي" : "ارفضي"}</button>` : ""}
      </div></article>`;
  };
  function talkView(d){
    const count = s => d.comments.filter(c => c.status === s).length;
    const list = d.comments.filter(c => c.status === view.talk);
    return `${seg("talk", view.talk, [["pending",`تنتظر ${count("pending")}`], ["approved","منشورة"], ["rejected","مخفية"]])}
      <div class="stack" style="margin-top:12px">${list.map(commentCard(d)).join("") || empty("chat", view.talk === "pending" ? "ما فيش تعليقات تنتظر" : "ما فيش تعليقات هنا")}</div>`;
  }

  // ===== الإعدادات =====
  const row = (href, tone, ic, name) => `<a class="li" href="#${href}"><span class="tile ${tone}">${icon(ic)}</span><span class="grow"><b>${name}</b></span>${icon("next")}</a>`;
  const rowBtn = (action, tone, ic, name) => `<button type="button" class="li" data-a="${action}"><span class="tile ${tone}">${icon(ic)}</span><span class="grow"><b>${name}</b></span>${icon("next")}</button>`;
  const group = (title, rows) => `<section class="sec"><p class="label">${title}</p><div class="card list">${rows}</div></section>`;
  function settingsView(d){
    const p = d.settings.profile;
    return `${backbar("الإعدادات", "home")}
      <a class="card pad who" href="#set-profile"><img class="avatar" style="width:52px;height:52px" ${src(p.photo)} alt=""><span class="grow">${esc(p.name)}<small dir="ltr" style="text-align:end">@${esc(p.instagram)}</small></span>${icon("next")}</a>
      ${group("الحساب", row("set-profile", "blue", "user", "الملف الشخصي"))}
      ${group("التطبيق", row("set-video", "violet", "video", "فيديو الواجهة") + rowBtn("preview", "slate", "eye", "معاينة تطبيق البنات") + rowBtn("install", "green", "download", "تثبيت التطبيق"))}
      ${group("الدفع", row("set-bank", "amber", "bank", "بيانات التحويل"))}
      ${group("التنبيهات", row("set-notify", "", "bell", "الإشعارات"))}
      <section class="sec"><div class="card list"><button type="button" class="li" data-a="logout"><span class="tile red">${icon("logout")}</span><span class="grow"><b style="color:#b91c1c">تسجيل الخروج</b></span></button></div></section>`;
  }
  const field = (name, label, value, extra = "") => `<label class="field"><span>${label}</span><input name="${name}" value="${esc(value)}" ${extra}></label>`;
  const setView = {
    profile(d){
      const p = d.settings.profile;
      return `${backbar("الملف الشخصي", "settings")}
        <div class="photo-edit"><img class="avatar" ${src(p.photo)} alt=""><label class="btn sm soft">${icon("image")}غيّري الصورة<input type="file" data-f="photo" accept="image/*"></label></div>
        <form data-form="profile" style="margin-top:16px">
          ${field("name", "الاسم", p.name, "required maxlength=30")}
          ${field("instagram", "إنستغرام", p.instagram, 'dir="ltr"')}
          ${field("whatsapp", "واتساب", p.whatsapp, 'dir="ltr" type="tel" inputmode="tel" placeholder="09X XXXXXXX"')}
          <button class="btn block">احفظي</button>
        </form>`;
    },
    video(d){
      const v = d.settings.heroVideo;
      return `${backbar("فيديو الواجهة", "settings")}
        <video ${src(v || "media/hero.mp4")} controls muted playsinline preload="metadata" poster="${v ? "" : "media/poster.jpg"}" style="width:100%;height:380px;object-fit:cover;border-radius:var(--r);background:#000"></video>
        <div class="stack" style="margin-top:12px">
          <label class="upload">${icon("upload")}<span>ارفعي فيديو جديد</span><input type="file" data-f="hero" accept="video/*"></label>
          ${v ? '<button type="button" class="btn line block" data-a="heroReset">رجّعي الفيديو الأصلي</button>' : ""}
        </div>`;
    },
    bank(d){
      const st = d.settings;
      return `${backbar("بيانات التحويل", "settings")}
        <form data-form="bank">
          <p class="label" style="padding-bottom:0">تحويل مصرفي</p>
          ${field("bname", "اسم صاحبة الحساب", st.bank.name, "required")}
          ${field("account", "رقم الحساب", st.bank.account, 'dir="ltr" inputmode="numeric" required')}
          ${field("iban", "IBAN", st.bank.iban, 'dir="ltr"')}
          <p class="label" style="padding:8px 6px 0">الدفع برقم الهاتف</p>
          ${field("pname", "الاسم", st.phonepay.name, "required")}
          ${field("phone", "الرقم", st.phonepay.phone, 'dir="ltr" inputmode="tel" required')}
          <button class="btn block">احفظي</button>
          <p class="mute" style="text-align:center">نسخة عرض: لا تكتبي أرقاماً حقيقية</p>
        </form>`;
    },
    notify(){
      const perm = window.Notification ? Notification.permission : "unsupported";
      return `${backbar("الإشعارات", "settings")}
        <div class="card"><button type="button" class="switch-row" role="switch" aria-checked="${perm === "granted"}" data-a="notify"${perm === "unsupported" ? " disabled" : ""}>إشعار عند حجز جديد<span class="sw"></span></button></div>
        <p class="mute" style="padding:10px 6px">${perm === "denied" ? "المتصفح مانع الإشعارات، فعّليها من إعداداته. " : ""}في هذه النسخة يوصلك الإشعار واللوحة مفتوحة وعلى نفس الجهاز فقط. الإشعارات على جوالك تحتاج خادم.</p>`;
    }
  };

  // ===== الهيكل =====
  function parse(){
    const hash = location.hash.slice(1) || "home", i = hash.indexOf("-");
    return i < 0 ? [hash, ""] : [hash.slice(0, i), hash.slice(i + 1)];
  }
  function draw(){
    if(!logged){
      $("#root").innerHTML = `<div class="login"><img class="avatar" ${src(S.load().settings.profile.photo)} alt=""><h1>لوحة إنعام</h1>
        <button type="button" class="btn" data-a="login">دخول تجريبي</button><p class="mute">نسخة عرض، بلا كلمة سر</p></div>`;
      return hydrate($("#root"));
    }
    const d = S.load(), p = d.settings.profile;
    let [page, id] = parse();
    const w = d.workshops.find(x => x.id === id);
    let html, tab = page;
    if(page === "shops") html = shopsView(d);
    else if(page === "shop" && w){ html = shopView(d, w); tab = "shops"; }
    else if(page === "new") { html = formView({type:id === "past" ? "past" : "next", city:"مصراتة", seats:12}); tab = ""; }
    else if(page === "edit" && w){ html = formView(w); tab = ""; }
    else if(page === "books") html = booksView(d);
    else if(page === "talk") html = talkView(d);
    else if(page === "settings") html = settingsView(d);
    else if(page === "set" && setView[id]){ html = setView[id](d); tab = "settings"; }
    else { html = homeView(d); tab = "home"; }
    const form = page === "new" || page === "edit";
    const badges = {books:d.bookings.filter(waiting).length, talk:d.comments.filter(c => c.status === "pending").length};
    const total = badges.books + badges.talk;
    const link = (k, ic, n) => `<a href="#${k}"${tab === k ? ' aria-current="page"' : ""}><span class="i">${icon(ic)}${badges[k] ? `<i class="badge">${badges[k]}</i>` : ""}</span><span>${n}</span></a>`;
    $("#root").innerHTML = `
      <header class="top">
        <a class="who" href="#settings" aria-label="الإعدادات"><img class="avatar" ${src(p.photo)} alt=""><span>${esc(p.name)}<small>الإعدادات</small></span></a>
        <a class="ibtn" href="#${badges.books || !badges.talk ? "books" : "talk"}" aria-label="تنبيهات">${icon("bell")}${total ? `<i class="badge">${total}</i>` : ""}</a>
      </header>
      <main class="${form ? "nonav" : ""}">${html}</main>
      ${form ? "" : `<nav class="nav">${link("home", "home", "الرئيسية")}${link("shops", "flower", "ورشاتي")}<button type="button" class="fab" data-a="add" aria-label="إضافة ورشة">${icon("plus")}</button>${link("books", "ticket", "الحجوزات")}${link("talk", "chat", "التعليقات")}</nav>`}`;
    hydrate($("#root"));
  }

  // ===== الأحداث =====
  const current = () => S.load().workshops.find(x => x.id === parse()[1]);
  const actions = {
    login(){ logged = true; try{ sessionStorage.setItem("enaam.admin", "1"); }catch(e){} draw(); },
    logout(){ logged = false; try{ sessionStorage.removeItem("enaam.admin"); }catch(e){} location.hash = ""; draw(); },
    seg(el){ view[el.dataset.k] = el.dataset.v; draw(); },
    add(){
      sheet("إضافة", `<div class="card list"><a class="li" href="#new-next" data-close><span class="tile">${icon("cal")}</span><span class="grow"><b>ورشة قادمة</b></span>${icon("next")}</a><a class="li" href="#new-past" data-close><span class="tile violet">${icon("image")}</span><span class="grow"><b>ورشة سابقة</b></span>${icon("next")}</a></div>`);
    },
    booking(el){ bookingSheet(el.dataset.id); },
    attend(el){ save(d => { const b = d.bookings.find(x => x.id === el.dataset.id); b.attended = !b.attended; }); draw(); },
    open(){
      const id = parse()[1];
      save(d => { const w = d.workshops.find(k => k.id === id); w.open = !w.open; });
      draw(); toast(current().open ? "انفتح التسجيل" : "انقفل التسجيل");
    },
    flip(el){ el.setAttribute("aria-checked", el.getAttribute("aria-checked") !== "true"); },
    manual(){ manualSheet(current()); },
    qr(){ qrSheet(current()); },
    share(){ const w = current(); U.share(w.title, linkFor(w, "w")); },
    more(){ moreSheet(current()); },
    zoom(el){ U.zoom(el.querySelector("img").src); },
    rm(el){
      const id = parse()[1], i = +el.dataset.i, w = current();
      const gone = w.media[i], oldCover = w.cover;
      save(d => { const k = d.workshops.find(x => x.id === id); k.media.splice(i, 1); if(k.cover === gone.src) k.cover = ""; });
      draw();
      const timer = setTimeout(() => S.del(gone.src), 6500);
      toast("انشالت", () => { clearTimeout(timer); save(d => { const k = d.workshops.find(x => x.id === id); k.media.splice(i, 0, gone); k.cover = oldCover; }); draw(); });
    },
    comment(el){
      const id = el.dataset.id, to = el.dataset.v, before = S.load().comments.find(c => c.id === id).status;
      const set = s => { save(d => { d.comments.find(c => c.id === id).status = s; }); draw(); };
      set(to); toast(to === "approved" ? "انتشر التعليق" : "انخفى التعليق", () => set(before));
    },
    preview(){ U.viewer('<iframe src="app.html" title="تطبيق البنات"></iframe>'); },
    install(){ U.install(); },
    heroReset(){ const old = S.load().settings.heroVideo; save(d => { d.settings.heroVideo = null; }); S.del(old); draw(); toast("رجع الفيديو الأصلي"); },
    async notify(){
      if(!window.Notification) return;
      if(Notification.permission === "granted") return toast("توقفيها من إعدادات المتصفح");
      try{ await Notification.requestPermission(); }catch(e){}
      draw();
    }
  };
  document.addEventListener("click", e => {
    const el = e.target.closest("[data-a]");
    if(el && actions[el.dataset.a]) actions[el.dataset.a](el);
  });
  // التاريخ: نعرضه بالعربي وتفتح روزنامة الجهاز عند الضغط
  document.addEventListener("click", e => {
    if(e.target.type === "date") try{ e.target.showPicker(); }catch(x){}
  });
  document.addEventListener("input", e => {
    if(e.target.type === "date") $("#dtext").textContent = dayText(e.target.value);
    if(e.target.id !== "q") return;
    view.q = e.target.value;
    $("#blist").innerHTML = bookList(S.load());
  });
  document.addEventListener("change", async e => {
    const input = e.target, kind = input.dataset.f;
    if(!kind || !input.files.length) return;
    const files = [...input.files];
    toast("جاري الحفظ...");
    const stored = [];
    for(const file of files){
      try{ stored.push({kind: file.type.startsWith("video/") ? "video" : "img", src: await S.put(file)}); }catch(x){}
    }
    if(!stored.length) return toast("ما قدرناش نحفظ الملف");
    if(kind === "media"){
      const id = parse()[1];
      save(d => d.workshops.find(k => k.id === id).media.push(...stored));
    } else if(kind === "photo"){
      const old = S.load().settings.profile.photo;
      save(d => { d.settings.profile.photo = stored[0].src; }); S.del(old);
    } else {
      if(stored[0].kind !== "video") return toast("اختاري ملف فيديو");
      const old = S.load().settings.heroVideo;
      save(d => { d.settings.heroVideo = stored[0].src; }); S.del(old);
    }
    draw();
    toast(stored.length < files.length ? `انحفظ ${stored.length} من ${files.length}` : "انحفظ");
  });
  document.addEventListener("submit", e => {
    const form = e.target, kind = form.dataset.form;
    if(!kind) return;
    e.preventDefault();
    const x = Object.fromEntries(new FormData(form));
    Object.keys(x).forEach(k => x[k] = x[k].trim());
    if(kind === "profile"){
      save(d => Object.assign(d.settings.profile, {name:x.name || "إنعام", instagram:x.instagram.replace(/^@/, ""), whatsapp:x.whatsapp}));
      draw(); return toast("انحفظ");
    }
    if(kind === "bank"){
      save(d => {
        d.settings.bank = {name:x.bname, account:x.account, iban:x.iban};
        d.settings.phonepay = {name:x.pname, phone:x.phone};
      });
      draw(); return toast("انحفظ");
    }
    // الورشة
    const id = form.dataset.id, type = form.dataset.type, next = type === "next";
    const fail = m => { $("#ferr").textContent = m; };
    if(!x.title) return fail("اكتبي اسم الورشة");
    if(!x.date) return fail("حددي التاريخ");
    if(next && !(+x.price > 0)) return fail("اكتبي السعر");
    if(next && !(+x.seats >= 1)) return fail("اكتبي عدد المقاعد");
    const data = {title:x.title, city:x.city, date:x.date, place:x.place, desc:x.desc};
    if(next) Object.assign(data, {time:x.time, price:+x.price, deposit:Math.min(+x.deposit || 0, +x.price), seats:Math.floor(+x.seats)});
    else data.attendees = Math.max(0, Math.floor(+x.attendees || 0));
    const sample = form.querySelector('[data-a="flip"]');
    const newId = id || S.uid();
    save(d => {
      const w = d.workshops.find(k => k.id === id);
      if(!w) return void d.workshops.push({id:newId, type, open:true, cover:"", media:[], sample:false, ...data});
      if(data.date !== w.date) w.monthOnly = false;
      if(!next && data.attendees !== w.attendees) w.attendeesSample = false;
      Object.assign(w, data, {sample: sample ? sample.getAttribute("aria-checked") === "true" : false});
    });
    view.shops = type; view.shop = next ? "girls" : "media";
    go("shop-" + newId); toast("انحفظت");
  });

  addEventListener("hashchange", () => { close(); document.querySelector(".viewer [data-x]")?.click(); draw(); scrollTo(0, 0); });

  // ===== إشعار بحجز جديد (من تبويب ثاني على نفس الجهاز) =====
  let known = new Set(S.load().bookings.map(b => b.id));
  async function notify(b){
    const title = "حجز جديد", opts = {body:`${b.name} · ${b.title}`, icon:"icon-192.png", tag:b.id, dir:"rtl"};
    toast(`${title}: ${opts.body}`);
    if(!window.Notification || Notification.permission !== "granted") return;
    try{
      const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
      if(reg && reg.active) await reg.showNotification(title, opts); else new Notification(title, opts);
    }catch(e){}
  }
  addEventListener("storage", e => {
    if(e.key !== S.KEY) return;
    const d = S.load(), fresh = d.bookings.filter(b => !known.has(b.id));
    known = new Set(d.bookings.map(b => b.id));
    if(!logged) return;
    // ما نعيدوش الرسم وهي تكتب
    const busy = document.querySelector(".scrim,.viewer") || document.activeElement?.closest("form");
    if(!busy) draw();
    fresh.forEach(notify);
  });

  draw();
  U.sw();
})();
