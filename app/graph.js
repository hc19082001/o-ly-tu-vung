// Mạng từ trong sổ: dựng liên kết và xếp chỗ. Không đụng tới trang, chạy thử được bằng Node.
import { idOf, norm } from './lib.js';
const parts = (v) => norm(v.replace(/\([^)]*\)/g, '')).split(/\s*[;,]\s*/).map((x) => x.trim()).filter((x) => x.length > 2);

/* Nút: { id, w, own }. own: đã có trong sổ. Cạnh: { a, b, t }, t = 'f' cùng họ từ, 's' gần nghĩa.
   Trả về các cụm đã tách rời nhau, cụm lớn đứng trước. */
export function network(items, { extra = true } = {}) {
  const nodes = new Map(items.map((i) => [i.id, { id: i.id, w: i.w, own: true }])), edges = new Map(), up = new Map(), key = (a, b) => a < b ? a + '|' + b : b + '|' + a;
  const root = (x) => { while (up.has(x)) x = up.get(x); return x; }, join = (a, b) => { a = root(a); b = root(b); if (a !== b) up.set(a, b); };
  const link = (a, b, t) => { const k = key(a, b); if (a === b || edges.has(k)) return false; edges.set(k, { a, b, t }); join(a, b); return true; }, deg = new Map();
  for (const i of items) for (const [w] of i.f) { const o = idOf(w); if (nodes.get(o)?.own && link(i.id, o, 'f')) for (const x of [i.id, o]) deg.set(x, (deg.get(x) ?? 0) + 1); }
  if (extra) { // từ cùng họ chưa có trong sổ: mỗi nhóm đã nối chỉ nối một lần, từ từ có nhiều liên kết nhất, để hình không rối
    const near = new Map(), home = new Map(items.map((i) => [i.id, root(i.id)])), many = new Map();
    for (const i of [...items].sort((a, b) => (deg.get(b.id) ?? 0) - (deg.get(a.id) ?? 0) || b.f.length - a.f.length)) for (const [w, p] of i.f) {
      const o = idOf(w), h = home.get(i.id); if (nodes.get(o)?.own) continue; const at = near.get(o) ?? new Set(); if (at.has(h) || (many.get(i.id) ?? 0) >= 8) continue;
      at.add(h); near.set(o, at); many.set(i.id, (many.get(i.id) ?? 0) + 1); if (!nodes.has(o)) nodes.set(o, { id: o, w, p, own: false }); link(i.id, o, 'f');
    }
  }
  const by = new Map(), cnt = new Map(); // gần nghĩa: cùng từ loại và có một nghĩa Việt trùng hẳn
  for (const i of items) for (const s of i.s) for (const v of new Set(parts(s.v ?? ''))) { const k = s.p + '|' + v; if (!by.has(k)) by.set(k, new Set()); by.get(k).add(i.id); }
  for (const g of by.values()) { const a = [...g]; if (a.length < 2 || a.length > 6) continue; for (let x = 0; x < a.length; x++) for (let y = x + 1; y < a.length; y++) if ((cnt.get(a[x]) ?? 0) < 3 && (cnt.get(a[y]) ?? 0) < 3 && link(a[x], a[y], 's')) for (const z of [a[x], a[y]]) cnt.set(z, (cnt.get(z) ?? 0) + 1); }
  const comps = new Map(); for (const n of nodes.values()) { const r = root(n.id); if (!comps.has(r)) comps.set(r, { nodes: [], edges: [] }); comps.get(r).nodes.push(n); }
  for (const e of edges.values()) comps.get(root(e.a)).edges.push(e);
  return [...comps.values()].sort((a, b) => b.nodes.length - a.nodes.length);
}
export const related = (items, id) => network(items, { extra: false }).flatMap((c) => c.edges).filter((e) => e.t === 's' && (e.a === id || e.b === id)).map((e) => e.a === id ? e.b : e.a);

/* Xếp một cụm trong bề rộng max. size: id → [rộng, cao]. Trả về tâm từng nút và khung bao, các nút không đè lên nhau. */
export function place(c, size, max) {
  const n = c.nodes.length, GX = 22, GY = 26, P = c.nodes.map((v, i) => { const [w, h] = size.get(v.id); return { w, h, x: 0, y: 0, i }; }), at = new Map(c.nodes.map((v, i) => [v.id, P[i]]));
  const E = c.edges.map((e) => [at.get(e.a), at.get(e.b), e.t === 's' ? 1.25 : 1]), deg = P.map(() => 0); E.forEach(([a, b]) => { deg[a.i]++; deg[b.i]++; });
  const area = P.reduce((s, p) => s + (p.w + GX * 2) * (p.h + GY * 2.2), 0), W = Math.min(max, Math.max(Math.sqrt(area * 1.7), ...P.map((p) => p.w))), len = Math.max(58, Math.min(96, W / 4));
  [...P].sort((a, b) => deg[b.i] - deg[a.i]).forEach((p, k) => { const r = 34 * Math.sqrt(k), t = k * 2.399963; p.x = r * Math.cos(t) * 1.3; p.y = r * Math.sin(t); });
  const keep = (p) => { const m = Math.max(0, (W - p.w) / 2); p.x = Math.max(-m, Math.min(m, p.x)); };
  const apart = (f) => { let hit = false; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const a = P[i], b = P[j], ox = (a.w + b.w) / 2 + GX - Math.abs(a.x - b.x), oy = (a.h + b.h) / 2 + GY - Math.abs(a.y - b.y); if (ox <= 0.5 || oy <= 0.5) continue; hit = true;
    if (ox < oy && W > a.w + b.w + GX * 2) { const d = (a.x <= b.x ? -1 : 1) * ox * f / 2; a.x += d; b.x -= d; } else { const d = (a.y < b.y || (a.y === b.y && i < j) ? -1 : 1) * oy * f / 2; a.y += d; b.y -= d; } keep(a); keep(b); } return hit; };
  const steps = n > 200 ? 60 : n > 60 ? 140 : 260;
  for (let s = 0; s < steps && n > 1; s++) { const cool = 1 - s / steps, fx = new Float64Array(n), fy = new Float64Array(n);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const dx = P[i].x - P[j].x || 0.1, dy = P[i].y - P[j].y || 0.1, d2 = Math.max(200, dx * dx + dy * dy), k = len * len / d2 * 0.5; fx[i] += dx * k; fy[i] += dy * k; fx[j] -= dx * k; fy[j] -= dy * k; }
    for (const [a, b, l] of E) { const dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy) || 1, k = (d - len * l) / d * 0.35; fx[a.i] -= dx * k; fy[a.i] -= dy * k; fx[b.i] += dx * k; fy[b.i] += dy * k; }
    for (const p of P) { const m = Math.hypot(fx[p.i], fy[p.i]) || 1, lim = Math.min(m, 30 * cool + 1); p.x += fx[p.i] / m * lim - p.x * 0.01; p.y += fy[p.i] / m * lim - p.y * 0.02; keep(p); } apart(0.5); }
  let guard = 0; while (apart(1) && guard++ < 400);
  if (guard >= 400) { let y = 0; for (const p of [...P].sort((a, b) => a.y - b.y)) { p.x = 0; p.y = y + p.h / 2; y += p.h + GY; } } // quá chật: xếp thành một cột
  const x0 = Math.min(...P.map((p) => p.x - p.w / 2)), y0 = Math.min(...P.map((p) => p.y - p.h / 2));
  return { pos: new Map(c.nodes.map((v, i) => [v.id, [P[i].x - x0, P[i].y - y0]])), w: Math.max(...P.map((p) => p.x + p.w / 2)) - x0, h: Math.max(...P.map((p) => p.y + p.h / 2)) - y0 };
}
/* Xếp các cụm cạnh nhau, tìm chỗ trống cao nhất (skyline) */
export function packAll(boxes, W, gap = 34) {
  let sky = [[0, 0]], H = 0; const out = []; // sky: [x bắt đầu, y]
  for (const b of boxes) {
    const w = Math.min(W, b.w); let best = null;
    for (let i = 0; i < sky.length; i++) { const x = sky[i][0]; if (x + w > W + 0.5) break; let y = 0; for (let j = i; j < sky.length && sky[j][0] < x + w; j++) y = Math.max(y, sky[j][1]); if (!best || y < best[1] - 0.5) best = [x, y]; }
    best ??= [0, Math.max(...sky.map((s) => s[1]))]; const [x, y] = best, r = Math.min(W, x + w + gap), ny = y + b.h + gap, tail = sky[sky.findLastIndex((s) => s[0] <= r)][1];
    sky = [...sky.filter((s) => s[0] < x), [x, ny], ...(r < W ? [[r, tail]] : []), ...sky.filter((s) => s[0] > r)]; out.push([x, y]); H = Math.max(H, y + b.h);
  }
  return { at: out, h: H };
}
