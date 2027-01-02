// Tra từ điển đóng gói: mỗi lần tra chỉ tải một mảnh khoảng 900 KB (nén còn khoảng một phần ba).
const memo = new Map();
const load = (n) => {
  if (!memo.has(n)) memo.set(n, fetch('dict/' + n).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).catch((e) => { memo.delete(n); throw e; }));
  return memo.get(n);
};
// Thứ tự theo mã ký tự, khớp với cách Python sắp xếp khi dựng mảnh
const shard = (b, w) => { let lo = 0, hi = b.length; while (lo < hi) { const m = (lo + hi) >> 1; if (b[m] <= w) lo = m + 1; else hi = m; } return lo - 1; };
const file = (i) => `d${String(i).padStart(3, '0')}.json`;

export const clean = (q) => q.normalize('NFC').toLowerCase().replace(/[’‘`]/g, "'").replace(/\s+/g, ' ').trim();
async function raw(w) {
  const i = shard(await load('index.json'), w);
  return i < 0 ? null : (await load(file(i))).find((r) => r.w.toLowerCase() === w) ?? null;
}
export async function lookup(q) {
  let w = clean(q), r = await raw(w);
  if (!r && w.startsWith('to ')) r = await raw(w = w.slice(3));
  if (r?.of) { const b = await raw(r.of.toLowerCase()); return b && { rec: b, from: w }; }
  return r && { rec: r };
}
// Cụm động từ, thành ngữ, kết hợp từ của một từ; null nếu không có
export async function phrases(q) {
  const w = clean(q), i = shard(await load('phrases/index.json'), w);
  return i < 0 ? null : (await load(`phrases/p${String(i).padStart(2, '0')}.json`)).find((r) => r[0] === w)?.[1] ?? null;
}
export const levels = () => load('levels.json');
export const words = () => load('words.json');
export async function prefix(q, n = 7) { const w = clean(q); return w.length < 2 ? [] : (await words()).filter((x) => x.toLowerCase().startsWith(w)).slice(0, n); }
export async function downloadAll(step) {
  const n = (await load('index.json')).length; let done = 0, next = 0;
  await Promise.all([words(), levels(), load('phrases/index.json').then((b) => Promise.all(b.map((_, i) => load(`phrases/p${String(i).padStart(2, '0')}.json`))))]);
  await Promise.all(Array.from({ length: 6 }, async () => { while (next < n) { const r = await fetch('dict/' + file(next++)); if (!r.ok) throw new Error('HTTP ' + r.status); await r.arrayBuffer(); step(++done, n); } }));
}
