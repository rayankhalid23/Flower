// البيانات المشتركة بين تطبيق البنات ولوحة إنعام (على نفس الجهاز فقط).
window.S = (() => {
  const KEY = "enaam.v2";
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const imgs = (p, list) => list.split(",").map(n => ({kind:"img", src:`media/${p}-${n}.jpg`}));

  // ===== البيانات الأولية =====
  // صور بطاقات الأسماء الواضحة (mays-01/04/05 و gazelle-03/05) ما تدخلش العرض.
  const past = (id, title, date, city, place, cover, extra) =>
    Object.assign({id, type:"past", title, date, city, place, cover:`media/${cover}.jpg`, media:[], desc:"", attendees:12, attendeesSample:true, sample:false, monthOnly:true}, extra);
  const next = (id, title, date, time, city, place, cover, desc) =>
    ({id, type:"next", title, date, time, city, place, price:250, deposit:100, seats:12, open:true, cover:`media/${cover}.jpg`, media:[], desc, sample:true});
  const cm = (id, workshopId, text, source, photos) =>
    ({id, workshopId, text, source, who: source === "instagram" ? "متابعة" : "وحدة من البنات", photos:(photos || []).map(p => `media/${p}.jpg`), status:"approved", sample: source !== "instagram"});
  const bk = (id, name, seats, method, status, sample = true) =>
    ({id, workshopId:"winter", title:"ورشة ورد الشتاء", name, phone:"0000000000", seats, method, status, total:250 * seats, dep:100 * seats,
      amount: (method === "cash" ? 250 : 100) * seats, proof:null, attended:false, sample});

  function seed(){
    return {
      v:2,
      settings:{
        profile:{name:"إنعام", photo:"media/me.jpg", instagram:"enaam.jom", whatsapp:""},
        heroVideo:null,
        bank:{name:"اسم صاحبة الحساب", account:"0000000000", iban:"LY00000000000000000000000"},
        phonepay:{name:"اسم المستلمة", phone:"0000000000"}
      },
      workshops:[
        past("mays", "ورشة May's Café", "2026-12-01", "مصراتة", "May's Café", "mays-12", {
          media:[{kind:"video", src:"media/mays-clean.mp4"}, ...imgs("mays", "12,08,11,03,07,10")],
          desc:"الفكرة الي ليها هلبا نحاول نديرها واخيراً شدت 🥹 ورشة فنية ف مكان ملئ بالفن 😍🌷"}),
        past("gazelle", "ورشة الغزالة الخريفية", "2026-11-01", "طرابلس", "Espresso Lab", "gazelle-01", {
          media:[{kind:"video", src:"media/gazelle-clean.mp4"}, ...imgs("gazelle", "01,06,12,10,11,04,07,09")],
          desc:"ورشة اليوم بترند الغزالة واجواء خريفية 🍂🦌🥹"}),
        past("p3", "ورشة تلوين المزهريات", "2026-10-01", "مصراتة", "", "mays-07", {sample:true}),
        past("p4", "ورشة باقات الخريف", "2026-09-01", "مصراتة", "", "gazelle-04", {sample:true}),
        past("p5", "ورشة ورد وقهوة", "2026-08-01", "مصراتة", "", "mays-03", {sample:true}),
        past("p6", "ورشة الطاولة الطويلة", "2026-07-01", "مصراتة", "", "gazelle-06", {sample:true}),
        next("winter", "ورشة ورد الشتاء", "2027-01-09", "4:00 م", "مصراتة", "كافيه في وسط مصراتة", "mays-08", "الورد والأدوات، المزهرية واللوحة، الضيافة، وصور من الورشة."),
        next("tripoli", "ورشة رسم وورد", "2027-01-23", "4:00 م", "طرابلس", "", "gazelle-12", "الورد والأدوات والضيافة."),
        next("benghazi", "ورشة ألوان الربيع", "2027-02-13", "4:00 م", "بنغازي", "", "gazelle-10", "الورد والأدوات والضيافة.")
      ],
      bookings:[
        bk("s1", "حجز تجريبي أ", 1, "bank", "review"),
        bk("s2", "حجز تجريبي ب", 2, "cash", "cashDue"),
        bk("s3", "حجز تجريبي ج", 3, "phone", "full")
      ],
      comments:[
        cm("c1", "mays", "أول مرة ننسق ورد وطلعت أحلى مما توقعت، اللوحة توا معلقة في داري 🥹", "demo", ["mays-11", "mays-10"]),
        cm("c2", "gazelle", "تنسيق تصوير فعاليات وتفاصيل الورشة كلها 10000/10 🤎", "instagram"),
        cm("c3", "gazelle", "ميدالية الغزالة ما فارقتش شنطتي من يومها 🦌", "demo", ["gazelle-10", "gazelle-11"]),
        cm("c4", "mays", "كل مرة فكرة احلا 💕💕💕", "instagram"),
        cm("c5", "mays", "التلوين لحاله فصلني عن الدنيا، والمكان يجنن.", "demo", ["mays-07"]),
        cm("c6", "gazelle", "الله ع تفاصيل التفاصيل واااو كالعادة", "instagram"),
        cm("c7", "mays", "مبدعه ومميزه🥹💖💖", "instagram"),
        cm("c8", "gazelle", "كالعادة مفيش غير الابداع 🙌🤎", "instagram"),
        cm("c9", "mays", "الكريتف كذا كذا يا صاحبتي 👏🏻🪄", "instagram")
      ]
    };
  }

  // ===== التخزين (مع بديل في الذاكرة لو المتصفح منعه) =====
  let memory = null;
  function load(){
    try{
      const d = JSON.parse(localStorage.getItem(KEY));
      if(d && d.v === 2) return d;
    }catch(e){}
    return memory || (memory = seed());
  }
  // ترجع false لو ما قدرناش نحفظ على الجهاز
  function update(fn){
    const d = load();
    fn(d);
    memory = d;
    try{ localStorage.setItem(KEY, JSON.stringify(d)); return true; }catch(e){ return false; }
  }

  // ===== الصور والفيديو المرفوعة (IndexedDB) =====
  let dbp;
  const db = () => dbp || (dbp = new Promise((ok, no) => {
    const r = indexedDB.open("enaam-media", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("m");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  }));
  const tx = async (mode, fn) => {
    const d = await db();
    return new Promise((ok, no) => {
      const t = d.transaction("m", mode), r = fn(t.objectStore("m"));
      t.oncomplete = () => ok(r.result);
      t.onerror = t.onabort = () => no(t.error);
    });
  };
  // إعادة رسم الصورة تصغّرها وتمسح بيانات الموقع منها
  async function shrink(file){
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error("image")), "image/jpeg", .82));
  }
  const dataURL = blob => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); });
  async function put(file){
    const isImg = file.type.startsWith("image/");
    const blob = isImg ? await shrink(file) : file;
    const id = uid();
    try{ await tx("readwrite", s => s.put(blob, id)); return "idb:" + id; }
    catch(e){ if(isImg) return dataURL(blob); throw e; }
  }
  const urls = new Map();
  async function url(src){
    if(!src || !src.startsWith("idb:")) return src || "";
    if(!urls.has(src)){
      try{ const b = await tx("readonly", s => s.get(src.slice(4))); urls.set(src, b ? URL.createObjectURL(b) : ""); }
      catch(e){ return ""; }
    }
    return urls.get(src);
  }
  async function del(src){
    if(src && src.startsWith("idb:")) try{ await tx("readwrite", s => s.delete(src.slice(4))); }catch(e){}
  }

  // ===== حسابات =====
  const months = ["يناير","فبراير","مارس","أبريل","مايو","يونيو","يوليو","أغسطس","سبتمبر","أكتوبر","نوفمبر","ديسمبر"];
  const dateParts = iso => { const [y, m, d] = String(iso || "").split("-").map(Number); return {y, mn:m, m: months[m - 1] || "", d: d || ""}; };
  const fmtDate = w => { const p = dateParts(w.date); return p.m ? `${w.monthOnly ? "" : p.d + " "}${p.m} ${p.y}` : "التاريخ يتحدد"; };
  const booked = (d, id) => d.bookings.filter(b => b.workshopId === id && b.status !== "missing").reduce((n, b) => n + b.seats, 0);
  const left = (d, w) => Math.max(0, (w.seats || 0) - booked(d, w.id));
  // المبلغ المؤكد وصوله، والمبلغ اللي مازال
  const paid = b => ({full:b.total, cashPaid:b.total, deposit:b.dep}[b.status] || 0);
  const due = b => ({review:b.amount, new:b.total, cashDue:b.total, deposit:b.total - b.dep}[b.status] || 0);
  const waiting = b => b.status === "review" || b.status === "new";

  return {KEY, uid, load, update, put, url, del, dateParts, fmtDate, booked, left, paid, due, waiting};
})();
