// أيقونات وعناصر واجهة مشتركة
window.U = (() => {
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const P = {
    arrow:'<path d="M19 12H5M11 6l-6 6 6 6"/>',
    home:'<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
    flower:'<circle cx="12" cy="12" r="2.6"/><path d="M12 9.4a3.1 3.1 0 1 1 0-6 3.1 3.1 0 0 1 0 6zM14.6 12a3.1 3.1 0 1 1 6 0 3.1 3.1 0 0 1-6 0zM12 14.6a3.1 3.1 0 1 1 0 6 3.1 3.1 0 0 1 0-6zM9.4 12a3.1 3.1 0 1 1-6 0 3.1 3.1 0 0 1 6 0z"/>',
    plus:'<path d="M12 5v14M5 12h14"/>',
    ticket:'<path d="M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4zM14 7v10"/>',
    chat:'<path d="M4 5h16v11H10l-5 4v-4H4z"/>',
    user:'<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20.5c1.2-4 4-5.5 7.5-5.5s6.3 1.5 7.5 5.5"/>',
    users:'<circle cx="9" cy="9" r="3.2"/><path d="M3 19c.9-3.2 3-4.6 6-4.6s5.1 1.4 6 4.6M16 6.2a3 3 0 0 1 0 5.6M17.5 14.8c2 .5 3.1 1.9 3.5 4.2"/>',
    video:'<rect x="3" y="6" width="13" height="12" rx="3"/><path d="M16 10.5l5-3v9l-5-3"/>',
    bank:'<path d="M3 9l9-5 9 5M5 10v7M10 10v7M14 10v7M19 10v7M3 20h18"/>',
    bell:'<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2.2 2.2 0 0 0 4 0"/>',
    download:'<path d="M12 4v11M7.500 11l4.500 4.500 4.500-4.500M5 20h14"/>',
    upload:'<path d="M12 16V5M7.500 9.500L12 5l4.500 4.500M5 20h14"/>',
    eye:'<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="2.8"/>',
    logout:'<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/>',
    next:'<path d="M14 6l-6 6 6 6"/>',
    back:'<path d="M10 6l6 6-6 6"/>',
    pin:'<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.500" r="2.500"/>',
    cal:'<rect x="3.500" y="5" width="17" height="16" rx="3"/><path d="M8 3v4M16 3v4M3.500 10h17"/>',
    share:'<circle cx="6" cy="12" r="2.500"/><circle cx="17" cy="6" r="2.500"/><circle cx="17" cy="18" r="2.500"/><path d="M8.200 10.800l6.600-3.600M8.200 13.200l6.600 3.600"/>',
    heart:'<path d="M12 20s-8-4.900-8-11a4.400 4.400 0 0 1 8-2.500A4.400 4.400 0 0 1 20 9c0 6.100-8 11-8 11z"/>',
    wa:'<path d="M4 20l1.400-4.200A8 8 0 1 1 8.400 18.700zM9 9.500c.3 2.700 2.800 5.200 5.500 5.500l1-1.500-2-1-1 .9c-1-.4-1.900-1.300-2.300-2.300l.9-1-1-2z"/>',
    search:'<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500"/>',
    dots:'<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
    trash:'<path d="M5 7h14M10 7V4.500h4V7M7 7l1 13h8l1-13"/>',
    edit:'<path d="M5 19l1-4L16.500 4.500a2.100 2.100 0 0 1 3 3L9 18zM14 7l3 3"/>',
    qr:'<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2M14 20h2M18 18h2v2h-2z"/>',
    check:'<path d="M5 12.500l4.500 4.500L19 7.500"/>',
    copy:'<rect x="9" y="9" width="11" height="11" rx="2.500"/><path d="M15 9V5.500A1.500 1.500 0 0 0 13.500 4h-8A1.500 1.500 0 0 0 4 5.500v8A1.500 1.500 0 0 0 5.500 15H9"/>',
    image:'<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9.500" r="1.600"/><path d="M5 18l5-5 4 4 2-2 3 3"/>',
    insta:'<rect x="4" y="4" width="16" height="16" rx="5"/><circle cx="12" cy="12" r="3.600"/><circle cx="16.700" cy="7.300" r=".6"/>',
    x:'<path d="M6 6l12 12M18 6L6 18"/>',
    print:'<path d="M7 9V4h10v5M7 17H4v-7h16v7h-3M7 14h10v6H7z"/>',
    cash:'<rect x="3" y="7" width="18" height="10" rx="2"/><circle cx="12" cy="12" r="2.500"/>',
    phone:'<rect x="7" y="3" width="10" height="18" rx="2.500"/><path d="M11 18h2"/>',
    clock:'<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>'
  };
  const icon = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;
  const EX = '<span class="ex">مثال</span>';

  // ===== صور من الملفات أو من IndexedDB =====
  const src = s => s && s.startsWith("idb:") ? `data-idb="${esc(s)}"` : `src="${esc(s)}"`;
  const hydrate = root => root.querySelectorAll("[data-idb]").forEach(async el => { el.src = await S.url(el.dataset.idb); });
  function cover(w){
    const img = w.cover || (w.media.find(m => m.kind === "img") || {}).src;
    if(img) return `<img ${src(img)} alt="${esc(w.title)}">`;
    const vid = w.media.find(m => m.kind === "video");
    return vid ? `<video ${src(vid.src)} muted playsinline preload="metadata"></video>` : `<span class="noimg">${icon("flower")}</span>`;
  }

  // ===== شيت وتوست وعارض صور =====
  let current = null;
  const lock = () => document.documentElement.classList.toggle("locked", !!current || !!document.querySelector(".viewer"));
  function close(){
    if(!current) return;
    const done = current.onClose;
    current.el.remove(); current = null; lock();
    if(done) done();
  }
  // html فيه المحتوى، wire(el) يربط الأزرار
  function sheet(title, html, wire, onClose){
    close();
    const el = document.createElement("div");
    el.className = "scrim";
    el.innerHTML = `<div class="sheet-box" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="sheet-head"><h2>${esc(title)}</h2><button type="button" class="ibtn" data-close aria-label="إغلاق">${icon("x")}</button></div>
      <div class="sheet-body">${html}</div></div>`;
    el.addEventListener("click", e => { if(e.target === el || e.target.closest("[data-close]")) close(); });
    document.body.append(el);
    current = {el, onClose};
    lock(); hydrate(el);
    if(wire) wire(el);
    return el;
  }
  function viewer(inner, bar){
    const el = document.createElement("div");
    el.className = "viewer";
    el.innerHTML = `<div class="viewer-bar">${bar || ""}<button type="button" class="ibtn" data-x aria-label="رجوع">${icon("x")}</button></div>${inner}`;
    el.querySelector("[data-x]").onclick = () => { el.remove(); lock(); dispatchEvent(new Event("viewerclose")); };
    document.body.append(el); lock(); hydrate(el);
    return el;
  }
  const zoom = url => viewer(`<img src="${esc(url)}" alt="">`);
  addEventListener("keydown", e => {
    if(e.key !== "Escape") return;
    const v = document.querySelector(".viewer [data-x]");
    v ? v.click() : close();
  });

  let timer;
  function toast(text, undo){
    let t = document.getElementById("toast");
    if(!t){ t = document.createElement("div"); t.id = "toast"; t.setAttribute("role", "status"); document.body.append(t); }
    t.innerHTML = `<span>${esc(text)}</span>${undo ? '<button type="button">تراجع</button>' : ""}`;
    t.className = "show";
    if(undo) t.querySelector("button").onclick = () => { t.className = ""; undo(); };
    clearTimeout(timer);
    timer = setTimeout(() => t.className = "", undo ? 6000 : 2600);
  }

  async function copy(text, done = "تم النسخ"){
    try{ await navigator.clipboard.writeText(text); toast(done); }
    catch(e){
      const t = document.createElement("textarea");
      t.value = text; document.body.append(t); t.select();
      let ok = false;
      try{ ok = document.execCommand("copy"); }catch(x){}
      t.remove(); toast(ok ? done : "ما قدرناش ننسخ");
    }
  }
  async function share(title, url){
    if(navigator.share){ try{ await navigator.share({title, url}); }catch(e){} return; }
    copy(url, "انتسخ الرابط");
  }
  // 09x تتحول لرقم دولي ليبي
  function wa(phone, text){
    let n = String(phone).replace(/\D/g, "").replace(/^00/, "");
    if(n.startsWith("0")) n = "218" + n.slice(1);
    return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
  }

  // ===== التثبيت =====
  let prompt_ = null;
  addEventListener("beforeinstallprompt", e => { e.preventDefault(); prompt_ = e; dispatchEvent(new Event("caninstall")); });
  const installed = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  async function install(){
    if(prompt_){
      const p = prompt_; prompt_ = null;
      try{ await p.prompt(); await p.userChoice; return; }catch(e){}
    }
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    sheet("تثبيت التطبيق", `<ol class="steps-list"><li>${ios ? "افتحي الموقع في Safari" : "افتحي قائمة المتصفح"}</li><li>${ios ? "اضغطي زر المشاركة" : "اختاري «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية»"}</li><li>${ios ? "اختاري «إضافة إلى الشاشة الرئيسية»" : "أكدي التثبيت"}</li></ol>`);
  }
  function sw(){
    try{ if("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js", {scope: location.pathname.split("/").pop() || "./"}).catch(() => {}); }catch(e){}
  }

  return {esc, icon, EX, src, hydrate, cover, sheet, close, viewer, zoom, toast, copy, share, wa, install, installed, sw};
})();
