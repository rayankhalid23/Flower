/* عميل الـAPI المشترك — نفس الأصل (same-origin): الخادم يخدم الواجهة و/api */
const API = {
  get token() { return localStorage.getItem('fp_token'); },
  set token(v) { v ? localStorage.setItem('fp_token', v) : localStorage.removeItem('fp_token'); },

  async call(method, path, body, { auth = true } = {}) {
    const headers = {};
    if (body !== undefined && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
    if (auth && this.token) headers.Authorization = 'Bearer ' + this.token;
    const res = await fetch(path, {
      method, headers,
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
    });
    let data = null;
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) {
      const d = data && data.detail;
      const msg = Array.isArray(d) ? (d[0].msg || '').replace(/^Value error, /, '') : d || 'حدث خطأ';
      const err = new Error(msg); err.status = res.status; throw err;
    }
    return data;
  },
  get: (p, o) => API.call('GET', p, undefined, o),
  post: (p, b, o) => API.call('POST', p, b, o),
  put: (p, b, o) => API.call('PUT', p, b, o),
  patch: (p, b, o) => API.call('PATCH', p, b, o),
  del: (p, o) => API.call('DELETE', p, undefined, o),

  /** صفحات المزوّد: لا توكن أو توكن منتهٍ → للدخول. */
  async requireLogin() {
    if (!this.token) { location.href = 'login.html'; throw new Error('no token'); }
    try { return await this.get('/api/me'); }
    catch (e) { if (e.status === 401) { this.token = null; location.href = 'login.html'; } throw e; }
  },
  /** تصغير الصورة في المتصفح ثم رفعها (يقلل الحجم ويحذف بيانات EXIF). */
  async upload(file) {
    const img = await createImageBitmap(file).catch(() => { throw new Error('الملف ليس صورة صالحة'); });
    const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    const fd = new FormData(); fd.append('file', await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85)), 'image.jpg');
    return (await this.post('/api/provider/uploads', fd)).url;
  },
  logout() { this.token = null; location.href = 'login.html'; },
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const THEMES = {
  green: ['#14574F', '#0B3D38', '#E8F3F0', '#3E8F82'], sand: ['#9A6A22', '#6B4A1E', '#FBF1E0', '#D99A3D'],
  blue: ['#2F5D8A', '#1E3F60', '#E6EEF6', '#5C8BB8'], rose: ['#A44A5B', '#7A2F3E', '#F8E8EB', '#CC7A8A'],
  ink: ['#1F2A37', '#0E141B', '#ECEFF2', '#4B5A6B'],
};
function applyTheme(el, key) {
  const t = THEMES[key] || THEMES.green;
  ['--a', '--deep', '--soft', '--mid'].forEach((k, i) => el.style.setProperty(k, t[i]));
}
const fmtTime = (iso) => { const d = new Date(iso); let h = d.getHours(); const m = String(d.getMinutes()).padStart(2, '0'); const ap = h >= 12 ? 'م' : 'ص'; h = h % 12 || 12; return `${h}:${m} ${ap}`; };
const fmtDay = (iso) => new Date(iso).toLocaleDateString('ar-LY-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' });
const isoDay = (d) => { const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return z.toISOString().slice(0, 10); };
const STATUS_AR = { pending: 'ينتظر', confirmed: 'مؤكد', rejected: 'مرفوض', cancelled: 'ملغي', completed: 'مكتمل' };
