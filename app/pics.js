// Hình minh họa. Giá trị trên thẻ: mã hình trong kho ("m-apple", "o-1F34E") hoặc ảnh riêng dạng data URI đã thu nhỏ.
const memo = new Map();
const load = (n) => { if (!memo.has(n)) memo.set(n, fetch('pics/' + n).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).catch((e) => { memo.delete(n); throw e; })); return memo.get(n); };
const STOP = new Set('a an and are as at be been being by can could do does done for from get give go has have having how if in into is it its like made make many more most much not of off on one only or other out over part people person place put say set should show small so some someone somebody something than that the their them then there these they thing things this those time to too up use used using usually very want way well what when where which while who will with without would you your good great big kind type group particular especially often etc after before back long order hard during until while again always never early late new old same different another each every few little lot next last first second best better bad able try trying start stop keep let move help need become happen happens between through under above down here away together still just also because become allow cause certain state act action process quality result way ways without able likely usual common difficult easy high low right left more less than above below across along around against enough including near number red green blue yellow black white colour color side'.split(' '));
export const stem = (w) => { if (w.length < 4) return w; const s = w.replace(/(ies)$/, 'y').replace(/(ing|ed|es|s|er)$/, ''); return s.length < 3 ? w : s.replace(/([^aeiouls])\1$/, '$1').replace(/e$/, ''); };
const tok = (s) => s.toLowerCase().split(/[^a-z]+/).filter(Boolean);
let prepared;
export function prepare(index) { return index.map(([id, n, label, tags, verb], i) => { const l = label.toLowerCase(); return { id, n, label, i, l, verb, t: new Set(tok(l).map(stem)), tags: new Set(tags.split(',').filter(Boolean)), ts: new Set(tags.split(',').filter(Boolean).map(stem)) }; }); }

// Xếp hạng: trùng tên hình > có trong tên > thẻ mô tả > họ từ > đồng nghĩa > từ trong định nghĩa của nghĩa đã chọn
export function rank(pics, { word, senses = [], family = [], syn = [] }, n = 8) {
  const w = word.toLowerCase().trim(), ws = tok(w).map(stem), verb = senses[0]?.p === 'verb';
  const defs = new Set(senses.flatMap((s) => tok(s.d ?? '')).filter((t) => t.length > 2 && !STOP.has(t)).map(stem)); ws.forEach((x) => defs.delete(x));
  const fam = new Set(family.map((f) => stem(f.toLowerCase()))), one = ws.length === 1 ? ws[0] : null;
  const out = [];
  for (const p of pics) {
    let s = 0;
    if (p.l === w) s = 100;
    else if (ws.length && ws.every((x) => p.t.has(x))) s = p.t.size === ws.length ? 90 : 62 - 3 * p.t.size;
    else if (p.tags.has(w)) s = 50;
    else if (one && p.ts.has(one)) s = 42;
    else if ([...fam].some((f) => p.t.has(f) || p.ts.has(f))) s = 36;
    else { const k = syn.findIndex((y) => p.l === y); if (k >= 0) s = 34 - k; else { const j = syn.slice(0, 2).findIndex((y) => p.tags.has(y)); if (j >= 0) s = 24 - j; } }
    let hit = 0, exact = 0; for (const d of defs) { if (p.t.has(d)) { hit++; if (p.t.size === 1) exact = 1; } else if (p.ts.has(d)) hit += 0.4; }
    if (s) s += Math.min(hit, 3) * 7 + (verb === !!p.verb && p.id[0] === 'm' ? 6 : 0);
    else if (exact || hit >= 1.4) s = 8 + hit * 5 + exact * 3;
    if (s) out.push([s, p, exact && s < 34]);
  }
  const seen = new Set();
  return out.sort((a, b) => b[0] - a[0] || a[1].i - b[1].i).filter(([, p]) => { const k = p.id[0] + p.l; return !seen.has(k) && seen.add(k); })
    // tối đa 3 chỗ cho hình lấy từ định nghĩa của nghĩa đang chọn, ví dụ bank (bờ sông) → sông, hồ
    .reduce((a, x, _, l) => { const c = Math.min(3, l.filter((y) => y[2]).length); if (x[2] ? a.d < c : a.m < n - c) { a[x[2] ? 'd' : 'm']++; a.r.push(x[1]); } return a; }, { d: 0, m: 0, r: [] }).r;
}
// Từ khóa lấy từ định nghĩa của nghĩa đang chọn, để tìm đúng nghĩa: bank + river
export const hints = (word, senses, n = 4) => { const w = new Set(tok(word).map(stem)); return [...new Set(senses.flatMap((s) => tok(s.d ?? '')).filter((t) => t.length > 3 && !STOP.has(t) && !w.has(stem(t))))].slice(0, n); };
const all = async () => (prepared ??= prepare(await load('index.json')));
let syns;
export async function suggest(ctx, n) { const [p, s] = await Promise.all([all(), load('syn.json')]); syns ??= new Map(s.map(([w, ...r]) => [w, r])); return rank(p, { ...ctx, syn: syns.get(ctx.word.toLowerCase()) ?? [] }, n); }
export async function synonyms(w) { const s = await load('syn.json'); syns ??= new Map(s.map(([x, ...r]) => [x, r])); return syns.get(w.toLowerCase()) ?? []; }
export async function find(q, n) { return rank(await all(), { word: q }, n); }

const urls = new Map();
export async function url(ref) {
  if (/^(data|https):/.test(ref)) return ref;
  if (urls.has(ref)) return urls.get(ref);
  const p = (await all()).find((x) => x.id === ref); if (!p) return '';
  const svg = (await load(`p${String(p.n).padStart(3, '0')}.json`)).find((x) => x[0] === ref)[1];
  const u = 'data:image/svg+xml,' + encodeURIComponent(svg); urls.set(ref, u); return u;
}
// Điền ảnh cho mọi <img data-pic> trong một vùng
export function fill(root) { root.querySelectorAll('img[data-pic]').forEach((im) => { const r = im.dataset.pic; url(r).then((u) => { if (u) { im.referrerPolicy = 'no-referrer'; im.onerror = () => { im.replaceWith(Object.assign(document.createElement('span'), { className: 'soft small', textContent: 'Không tải được ảnh' })); }; im.src = u; } else im.remove(); }, () => im.remove()); im.removeAttribute('data-pic'); }); }
// Thu nhỏ ảnh để sổ từ nhẹ: cạnh dài 480px ở bản web, 320px trên claude.ai
const size = () => globalThis.claude ? [320, 40000] : [480, 80000];
export async function shrink(file) { const src = URL.createObjectURL(file); try { return await draw(src); } finally { URL.revokeObjectURL(src); } }
const open = (src, cors) => new Promise((ok, no) => { const im = new Image(), t = setTimeout(() => no(new Error('timeout')), 15000); im.referrerPolicy = 'no-referrer'; if (cors) im.crossOrigin = 'anonymous'; im.onload = () => { clearTimeout(t); ok(im); }; im.onerror = () => { clearTimeout(t); no(new Error('image')); }; im.src = src; });
// Link ảnh người dùng dán: trả về link thật của ảnh, hoặc '' nếu chữ đó không phải link
export function link(s) {
  s = s.trim(); if (/^data:image\/[\w.+-]+;base64,/i.test(s)) return s;
  try { let u = new URL(s); if (/(^|\.)google\.[a-z.]+$/.test(u.hostname) && u.searchParams.get('imgurl')) u = new URL(u.searchParams.get('imgurl')); if (u.protocol === 'http:') u.protocol = 'https:'; return u.protocol === 'https:' ? u.href : ''; } catch { return ''; }
}
// Trang chứa ảnh cho phép sao chép thì lưu bản thu nhỏ vào thẻ; không cho thì chỉ lưu link
export async function fromLink(u) {
  try { return await draw(u); } catch { if (u.startsWith('data:') || u.length > 2000) throw new Error('image'); await open(u); return u; }
}
async function draw(src) {
    const im = await open(src, src.startsWith('https:'));
    const k = Math.min(1, size()[0] / Math.max(im.naturalWidth, im.naturalHeight)) || 1, c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
    for (const q of [0.75, 0.55, 0.35]) { const d = c.toDataURL('image/jpeg', q); if (d.length < size()[1] || q === 0.35) return d; }
}
export async function downloadAll() { const n = Math.max(...(await all()).map((p) => p.n)); await load('syn.json'); for (let i = 0; i <= n; i += 6) await Promise.all(Array.from({ length: Math.min(6, n + 1 - i) }, (_, k) => fetch(`pics/p${String(i + k).padStart(3, '0')}.json`).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }))); }
