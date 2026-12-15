// مولّد QR محلي صغير: وضع البايت، تصحيح M، الإصدارات 1 إلى 10 (لين 213 بايت)
window.QR = (() => {
  const ECC = [10,16,26,18,24,16,18,22,22,26], BLOCKS = [1,1,1,2,2,4,4,4,5,5], RAW = [26,44,70,100,134,172,196,242,292,346];
  const ALIGN = [[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],[6,26,46],[6,28,50]];
  const mul = (x, y) => { let z = 0; for(let i = 7; i >= 0; i--){ z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z; };
  function divisor(deg){
    const r = new Array(deg).fill(0); r[deg - 1] = 1;
    let root = 1;
    for(let i = 0; i < deg; i++){
      for(let j = 0; j < deg; j++){ r[j] = mul(r[j], root); if(j + 1 < deg) r[j] ^= r[j + 1]; }
      root = mul(root, 2);
    }
    return r;
  }
  function remainder(data, div){
    const r = div.map(() => 0);
    for(const b of data){
      const f = b ^ r.shift(); r.push(0);
      div.forEach((c, i) => r[i] ^= mul(c, f));
    }
    return r;
  }
  function matrix(text){
    const bytes = [...new TextEncoder().encode(text)];
    let ver = 1;
    const cap = v => RAW[v - 1] - ECC[v - 1] * BLOCKS[v - 1];
    while(ver <= 10 && 4 + (ver < 10 ? 8 : 16) + bytes.length * 8 > cap(ver) * 8) ver++;
    if(ver > 10) throw new Error("الرابط طويل على QR");
    // البيانات
    const bits = [];
    const push = (v, n) => { for(let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
    push(4, 4); push(bytes.length, ver < 10 ? 8 : 16); bytes.forEach(b => push(b, 8));
    const max = cap(ver) * 8;
    push(0, Math.min(4, max - bits.length)); push(0, (8 - bits.length % 8) % 8);
    for(let pad = 0xEC; bits.length < max; pad ^= 0xEC ^ 0x11) push(pad, 8);
    const data = [];
    for(let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(""), 2));
    // تقسيم الكتل وتشبيكها
    const nb = BLOCKS[ver - 1], ecc = ECC[ver - 1], raw = RAW[ver - 1];
    const shortCount = nb - raw % nb, shortLen = Math.floor(raw / nb), div = divisor(ecc), blocks = [];
    for(let i = 0, k = 0; i < nb; i++){
      const d = data.slice(k, k += shortLen - ecc + (i < shortCount ? 0 : 1));
      const e = remainder(d, div);
      if(i < shortCount) d.push(0);
      blocks.push(d.concat(e));
    }
    const words = [];
    for(let i = 0; i < blocks[0].length; i++)
      blocks.forEach((b, j) => { if(i !== shortLen - ecc || j >= shortCount) words.push(b[i]); });
    // الشبكة
    const n = ver * 4 + 17;
    const m = [...Array(n)].map(() => Array(n).fill(false)), fn = [...Array(n)].map(() => Array(n).fill(false));
    const set = (x, y, v) => { m[y][x] = !!v; fn[y][x] = true; };
    for(let i = 0; i < n; i++){ set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    [[3, 3], [n - 4, 3], [3, n - 4]].forEach(([cx, cy]) => {
      for(let dy = -4; dy <= 4; dy++) for(let dx = -4; dx <= 4; dx++){
        const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy;
        if(x >= 0 && x < n && y >= 0 && y < n) set(x, y, d !== 2 && d !== 4);
      }
    });
    const al = ALIGN[ver - 1], last = al.length - 1;
    al.forEach((cy, i) => al.forEach((cx, j) => {
      if((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
      for(let dy = -2; dy <= 2; dy++) for(let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));
    // معلومات الصيغة (M، قناع 0)
    let rem = 0;
    for(let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const fmt = rem ^ 0x5412, bit = (v, i) => (v >>> i) & 1;
    for(let i = 0; i <= 5; i++) set(8, i, bit(fmt, i));
    set(8, 7, bit(fmt, 6)); set(8, 8, bit(fmt, 7)); set(7, 8, bit(fmt, 8));
    for(let i = 9; i < 15; i++) set(14 - i, 8, bit(fmt, i));
    for(let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(fmt, i));
    for(let i = 8; i < 15; i++) set(8, n - 15 + i, bit(fmt, i));
    set(8, n - 8, true);
    if(ver >= 7){
      let r = ver;
      for(let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1F25);
      const v = (ver << 12) | r;
      for(let i = 0; i < 18; i++){ const a = n - 11 + i % 3, b = Math.floor(i / 3); set(a, b, bit(v, i)); set(b, a, bit(v, i)); }
    }
    // وضع البيانات مع القناع
    let i = 0;
    for(let right = n - 1; right >= 1; right -= 2){
      if(right === 6) right = 5;
      for(let vert = 0; vert < n; vert++) for(let j = 0; j < 2; j++){
        const x = right - j, y = ((right + 1) & 2) === 0 ? n - 1 - vert : vert;
        if(fn[y][x]) continue;
        let v = false;
        if(i < words.length * 8){ v = !!bit(words[i >>> 3], 7 - (i & 7)); i++; }
        m[y][x] = v !== ((x + y) % 2 === 0);
      }
    }
    return m;
  }
  function svg(text){
    const m = matrix(text), n = m.length + 8;
    let d = "";
    m.forEach((row, y) => row.forEach((v, x) => { if(v) d += `M${x + 4} ${y + 4}h1v1h-1z`; }));
    return `<svg class="qr" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img" aria-label="رمز QR"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#111"/></svg>`;
  }
  return {svg};
})();
