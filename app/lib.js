// Lõi thuần (không DOM): lịch ôn, hàng đợi, chấm đáp án, chọn từ cho game, sao lưu.
const F = globalThis.FSRS ?? globalThis.tsfsrs;
export const DAY = 864e5;
export const DIRS = ['ev', 've']; // ev: Anh → Việt, ve: Việt → Anh
export const DEFAULTS = { newPerDay: 10, reverse: true, accent: 'us', autoplay: true, retention: 0.9, best: {} };
const LOOKAHEAD = 20 * 6e4; // thẻ đang học được ôn sớm tối đa 20 phút khi đã hết thẻ khác

let engine, engineKey;
const fsrs = (retention) => {
  if (engineKey !== retention) { engine = F.fsrs({ request_retention: retention, enable_fuzz: true }); engineKey = retention; }
  return engine;
};
const pack = (c) => ({ ...c, due: +new Date(c.due), last_review: c.last_review ? +new Date(c.last_review) : null });
const unpack = (c, now) => c ? { ...c, due: new Date(c.due), last_review: c.last_review ? new Date(c.last_review) : undefined } : F.createEmptyCard(new Date(now));

export const startOfDay = (t) => new Date(t).setHours(0, 0, 0, 0);
export const endOfDay = (t) => { const d = new Date(t); d.setHours(24, 0, 0, 0); return +d; };

export const idOf = (word) => {
  const s = word.trim().toLowerCase().replace(/[^a-z0-9]+/g, (m) => /[^\x00-\x7f]/.test(m) ? '_' + [...m].map((c) => c.codePointAt(0).toString(36)).join('_') + '_' : '-').replace(/^-+|-+$/g, '');
  return s.slice(0, 120) || 'x';
};

export function rate(item, dir, rating, now, set = DEFAULTS) {
  const { card } = fsrs(set.retention).next(unpack(item.srs[dir], now), new Date(now), rating);
  return {
    ...item, up: now, flag: false,
    srs: { ...item.srs, [dir]: pack(card) },
    intro: item.srs[dir] ? item.intro : { ...item.intro, [dir]: now },
    log: [...(item.log || []), [now, dir, rating]].slice(-60),
  };
}

export function preview(item, dir, now, set = DEFAULTS) {
  const r = fsrs(set.retention).repeat(unpack(item.srs[dir], now), new Date(now));
  return [1, 2, 3, 4].map((g) => span(+new Date(r[g].card.due) - now));
}
export const span = (ms) => {
  const m = Math.max(1, Math.round(ms / 6e4));
  if (m < 60) return m + ' phút';
  if (m < 1440) return Math.round(m / 60) + ' giờ';
  const d = Math.round(m / 1440);
  return d < 30 ? d + ' ngày' : d < 365 ? Math.round(d / 30) + ' tháng' : (d / 365).toFixed(1).replace('.', ',').replace(',0', '') + ' năm';
};

const seenToday = (it, dir, now) => (it.srs[dir]?.last_review ?? 0) >= startOfDay(now);

export function queue(items, set, now) {
  const q = { learn: [], review: [], fresh: [], later: [] };
  const end = endOfDay(now), dayStart = startOfDay(now);
  const left = Object.fromEntries(DIRS.map((d) => [d, set.newPerDay - items.filter((i) => (i.intro?.[d] ?? 0) >= dayStart).length]));
  for (const it of [...items].sort((a, b) => a.at - b.at)) {
    for (const dir of DIRS) {
      if (dir === 've' && !set.reverse) continue;
      const c = it.srs[dir], e = { id: it.id, dir, due: c?.due ?? 0 };
      if (c && c.state !== 2 && c.state !== 0) {
        if (c.due <= now) q.learn.push(e); else if (c.due <= now + LOOKAHEAD) q.later.push(e);
        continue;
      }
      if (seenToday(it, dir === 'ev' ? 've' : 'ev', now)) continue; // không ôn hai chiều của một từ trong cùng ngày
      if (c) { if (c.due < end && !(seenToday(it, dir, now) && c.due > now)) q.review.push(e); continue; }
      if (dir === 've' && it.srs.ev?.state !== 2) continue; // thuộc chiều Anh → Việt trước
      if (q.review.some((x) => x.id === it.id)) continue;
      if (left[dir] > 0) { left[dir]--; q.fresh.push(e); }
    }
  }
  // Cùng một từ đến hạn cả hai chiều: giữ chiều đến hạn trước
  const first = new Map();
  for (const e of q.review.sort((a, b) => a.due - b.due)) if (!first.has(e.id)) first.set(e.id, e);
  q.review = [...first.values()];
  q.learn.sort((a, b) => a.due - b.due); q.later.sort((a, b) => a.due - b.due);
  q.next = q.learn[0] ?? q.review[0] ?? q.fresh[0] ?? q.later[0] ?? null;
  q.total = q.learn.length + q.review.length + q.fresh.length + q.later.length;
  return q;
}

export const norm = (s) => s.normalize('NFC').toLowerCase().replace(/[’‘`]/g, "'").replace(/[-\s]+/g, ' ').replace(/[.!?,]+$/, '').trim();
export function distance(a, b, max = 3) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let pp = [], p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const c = [i]; let lo = i;
    for (let j = 1; j <= b.length; j++) {
      c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c[j] = Math.min(c[j], pp[j - 2] + 1);
      lo = Math.min(lo, c[j]);
    }
    if (lo > max) return max + 1;
    pp = p; p = c;
  }
  return p[b.length];
}
export function check(typed, word) {
  const a = norm(typed), b = norm(word);
  if (a === b || a === 'to ' + b) return 'right';
  return a && b.length > 3 && distance(a, b, 1) === 1 ? 'near' : 'wrong';
}
// words xếp theo độ phổ biến giảm dần
export function spelling(q, words, n = 5) {
  q = norm(q); const max = q.length < 5 ? 1 : 2, out = [];
  words.forEach((w, i) => { const d = distance(q, w.toLowerCase(), max); if (d <= max) out.push([d * 1e6 + (w[0].toLowerCase() === q[0] ? 0 : 5e5) + i, w]); });
  return out.sort((a, b) => a[0] - b[0]).slice(0, n).map((x) => x[1]);
}
export const mask = (text, word) => text.replace(new RegExp('\\b' + word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\w*', 'gi'), '…');

export const shuffle = (a, rnd = Math.random) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// Nghĩa ngắn của một từ trong họ từ: ưu tiên đúng từ loại, tối đa hai nghĩa
export function famMeaning(rec, p) {
  const all = (rec?.s ?? []).filter((s) => s.v), fit = all.filter((s) => s.p === p), s = fit.length ? fit : all;
  return { p: p || s[0]?.p || '', v: [...new Set(s.map((x) => x.v))].slice(0, 2).join('; ') };
}
export const meaning = (it, i = 0) => it.s[i]?.v || (it.s[0]?.v ?? '');
/* Từ nhiều nghĩa: mỗi nghĩa có mã k, hình riêng, và câu ví dụ ghi mã nghĩa ở phần tử thứ ba.
   Hình của nghĩa đầu nằm ở it.pic (như thẻ cũ), hình của các nghĩa sau nằm ở it.s[i].pic */
export const keyOf = (s) => { let h = 5381; for (const c of `${s.p ?? ''}|${s.v ?? ''}|${s.d ?? ''}`) h = (h * 33 ^ c.codePointAt(0)) >>> 0; return h.toString(36); };
export const senses = (it) => { const a = it.s.flatMap((s, i) => s.v ? [i] : []); return a.length ? a : [0]; };
export const picOf = (it, i = 0) => (i ? it.s[i]?.pic : it.pic) || '';
export const hasPic = (it) => it.s.some((_, i) => picOf(it, i)) || !!it.pic;
const some = (a, rnd) => a[Math.floor(rnd() * a.length)];
const senseOf = (it, k) => it.s.length < 2 ? 0 : k ? it.s.findIndex((s) => s.k === k) : -1; // -1: chưa rõ câu thuộc nghĩa nào
// Thẻ cũ chưa ghi câu nào thuộc nghĩa nào: dò lại theo từ điển
export function relink(it, rec) {
  const x = it.x.map((e) => { if (e[2]) return e; const y = rec.s.find((s) => (s.x ?? []).some((o) => o[0] === e[0])), s = y && it.s.find((o) => o.v === y.v && o.p === y.p); return s ? [e[0], e[1], s.k] : e; });
  return x.some((e, i) => e !== it.x[i]) ? { ...it, x } : it;
}
export const learned = (items) => items.filter((i) => DIRS.some((d) => i.srs[d]?.reps > 0) && meaning(i));
// Ưu tiên từ sai trong game, hay quên, sắp quên
export function weakest(items, n, now, rnd = Math.random) {
  const score = (i) => {
    const c = i.srs.ev ?? i.srs.ve, r = c.last_review ? fsrs(DEFAULTS.retention).get_retrievability(unpack(c, now), new Date(now), false) : 0;
    return (1 - r) * 2 + Math.min(c.lapses, 5) * 0.2 + (i.flag ? 1 : 0) + rnd() * 0.6;
  };
  const out = [], seen = new Set();
  for (const [, i] of learned(items).map((i) => [score(i), i]).sort((a, b) => b[0] - a[0])) {
    if (seen.has(norm(meaning(i)))) continue; // hai từ trùng nghĩa sẽ có hai đáp án đúng
    seen.add(norm(meaning(i))); out.push(i); if (out.length === n) break;
  }
  return out;
}
export function quiz(items, n, now, rnd = Math.random) {
  const pool = weakest(items, Infinity, now, rnd);
  if (pool.length < 4) return [];
  return shuffle(pool.slice(0, n), rnd).map((it, k) => {
    const i = some(senses(it), rnd); return { id: it.id, dir: k % 2 ? 've' : 'ev', ...(i ? { i } : {}), options: choices(it, pool, rnd, i) };
  }).filter((q) => q.options.length > 1);
}

/* ---------- Luyện tập ---------- */
// Câu ví dụ có đúng một chỗ chứa từ (kể cả dạng chia đều): trả về phần trước, dạng cần điền, phần sau
export function blank(text, w) {
  const end = /e$/i.test(w) ? '(?:s|d|r|st)?' : /(?:[sxzo]|ch|sh)$/i.test(w) ? '(?:es|ed|ing|er|est)?' : '(?:s|ed|ing|er|est)?';
  const m = [...text.matchAll(new RegExp(`(?<![\\w-])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${end}(?![\\w-])`, 'gi'))];
  return m.length === 1 ? [text.slice(0, m[0].index), m[0][0], text.slice(m[0].index + m[0][0].length)] : null;
}
export const clozes = (it) => it.x.flatMap(([en, vi, k]) => { const b = blank(en, it.w); return b && vi ? [k ? [...b, vi, k] : [...b, vi]] : []; });
export const spellable = (w) => /^[a-z]+(?:[ '-][a-z]+)*$/i.test(w) && (w.match(/[a-z]/gi).length >= 3) && w.length <= 14;
export function letters(w, rnd = Math.random) { const a = [...w.toLowerCase()].filter((c) => /[a-z]/.test(c)); if (new Set(a).size < 2) return a; for (;;) { const s = shuffle(a, rnd); if (s.join() !== a.join()) return s; } }
// i: nghĩa đang hỏi. Bỏ từ nào trùng với bất kỳ nghĩa nào của từ này, để không có hai đáp án đúng
export function choices(it, pool, rnd = Math.random, i = 0) {
  const ask = meaning(it, i), twin = (a, b) => norm(a) === norm(b) || overlap(a, b), seen = new Set([norm(ask)]), same = (o) => o.s[0].p === it.s[i]?.p;
  const clash = (o) => o.s.some((s) => s.v && twin(s.v, ask)) || it.s.some((s) => s.v && twin(s.v, meaning(o)));
  const other = shuffle(pool.filter((o) => o.id !== it.id && meaning(o) && !clash(o)), rnd).sort((a, b) => same(b) - same(a)).filter((o) => !seen.has(norm(meaning(o))) && seen.add(norm(meaning(o))));
  return shuffle([it, ...other.slice(0, 3)], rnd).map((o) => o.id);
}
const ask = (k, it, rnd, i = 0) => {
  if (k === 'cloze') { const all = clozes(it), mine = all.filter((c) => senseOf(it, c[4]) === i), c = some(mine.length ? mine : all, rnd), at = Math.max(0, senseOf(it, c[4])); return { k, id: it.id, c, ...(at ? { i: at } : {}) }; }
  return { k, id: it.id, ...(i ? { i } : {}), ...(k === 'spell' ? { t: letters(it.w, rnd) } : {}) };
};
const CAN = { cloze: (i) => clozes(i).length > 0, spell: (i) => spellable(i.w) };
// mode: quiz, listen, cloze, spell, hoặc test (trộn các dạng)
export function drill(mode, items, n, now, rnd = Math.random) {
  if (mode === 'quiz') return quiz(items, n, now, rnd).map((q) => ({ k: 'pick', ...q }));
  const pool = weakest(items, Infinity, now, rnd); if (pool.length < 4) return [];
  if (mode !== 'test') return shuffle(pool.filter(CAN[mode] ?? (() => true)).slice(0, n), rnd).map((w) => ask(mode, w, rnd, some(senses(w), rnd)));
  const mix = ['pick', 'listen', 'cloze', 'type'];
  return shuffle(pool.slice(0, n), rnd).map((it, n) => { const k = mix[n % 4], i = some(senses(it), rnd); return k === 'pick' ? { k, id: it.id, dir: n % 8 ? 've' : 'ev', ...(i ? { i } : {}), options: choices(it, pool, rnd, i) } : ask(k === 'cloze' && !CAN.cloze(it) ? 'type' : k, it, rnd, i); });
}
// Cách học từ mới: mở đầu theo cách đã chọn, phần luyện sau đó tùy độ khó
export const WAYS = {
  steps: { easy: ['back'], mid: ['spell', 'type'], hard: ['spell', 'listen', 'cloze', 'type'] },
  cards: { easy: [], mid: ['turn'], hard: ['turn', 'type'] },
  context: { easy: ['back'], mid: ['cloze'], hard: ['cloze', 'type'] },
  sound: { easy: ['hear'], mid: ['listen'], hard: ['listen', 'type'] },
  picture: { easy: ['picture'], mid: ['picture', 'spell'], hard: ['picture', 'type'] },
};
// Xáo trộn: chia ngẫu nhiên cách học cho từng từ, dùng hết các cách rồi mới lặp lại. Chỉ chọn "qua hình" khi từ đã có hình.
export function deal(fresh, rnd = Math.random) {
  const fits = { picture: hasPic, context: (w) => w.x.some((x) => blank(x[0], w.w)) }; let deck = [];
  return Object.fromEntries(shuffle(fresh, rnd).map((w) => {
    const ok = (k) => !fits[k] || fits[k](w); if (!deck.some(ok)) deck = [...deck, ...shuffle(Object.keys(WAYS), rnd)];
    return [w.id, deck.splice(deck.findIndex(ok), 1)[0]];
  }));
}
// Từ nhiều nghĩa: hỏi lần lượt từng nghĩa, tối đa PERLESSON nghĩa một bài; các nghĩa còn lại được hỏi khi ôn
export const PERLESSON = 4;
// ways: một cách cho cả bài, hoặc { id: cách } cho từng từ
export function lesson(fresh, items, rnd = Math.random, ways = 'steps', hard = 'mid') {
  const pool = [...fresh, ...items], out = [], wayOf = (w) => typeof ways === 'string' ? ways : ways[w.id];
  const make = (k, w, o = {}, i = 0) => { // trả về null khi từ không hợp dạng câu này
    if (k === 'flash' || k === 'turn') return { k: 'flash', id: w.id, dir: k === 'turn' ? 've' : 'ev', ...(i && k === 'turn' ? { i } : {}) };
    if (k === 'spell' || k === 'cloze') return CAN[k](w) ? ask(k, w, rnd, i) : null;
    if (k === 'type') return ask(k, w, rnd, i);
    if ( k === 'listen' || k === 'intro') return { k, id: w.id };
    if (k === 'guess') { // chỉ dùng câu đã biết rõ thuộc nghĩa nào
      const c = some(w.x.flatMap((x) => { const b = blank(x[0], w.w), at = senseOf(w, x[2]); return b && at >= 0 && w.s[at].v ? [[b, at]] : []; }), rnd); if (!c) return null;
      const options = choices(w, pool, rnd, c[1]); return options.length < 2 ? null : { k, id: w.id, c: c[0], options, ...(c[1] ? { i: c[1] } : {}), ...o };
    }
    const pic = k === 'picture' && (picOf(w, i) ? i : senses(w).find((n) => picOf(w, n)) ?? -1); if (pic > 0) i = pic;
    const options = choices(w, pool, rnd, i), at = i ? { i } : {}; if (options.length < 2) return null;
    if (k === 'picture' && pic >= 0 && picOf(w, pic) || k === 'hear') return { k, id: w.id, options, ...at, ...o };
    return { k: 'pick', id: w.id, dir: k === 'pick' ? 'ev' : 've', options, ...at };
  };
  const add = (k, w, o, i) => { const q = make(k, w, o, i); if (q) out.push(q); return !!q; };
  for (let i = 0; i < fresh.length; i += 2) {
    const two = fresh.slice(i, i + 2);
    for (const w of two) { const way = wayOf(w); if (way === 'cards') { add('flash', w); continue; } if (way === 'context') add('guess', w, { free: true }); if (way === 'sound') add('hear', w, { free: true }); add('intro', w); }
    for (let n = 0; n < PERLESSON; n++) for (const w of two) { const i = senses(w)[n]; if (i !== undefined && (wayOf(w) !== 'cards' || senses(w).length > 1)) add('pick', w, {}, i); }
  }
  for (let r = 0; r < 4; r++) for (const w of shuffle(fresh, rnd)) { const ks = WAYS[wayOf(w)][hard], k = ks[r], all = senses(w).slice(0, PERLESSON), i = all[r % all.length]; if (!k) continue;
    if (k === 'picture') { const has = all.filter((n) => picOf(w, n)); for (const n of has.length ? has : [i]) add(k, w, {}, n); continue; }
    if (!add(k, w, {}, i) && k === 'cloze' && !ks.includes('type')) add('type', w, {}, i); }
  return out;
}
/* Kiểm tra họ từ. Mỗi hàng: từ gốc trong sổ và các từ cùng họ đã tra từ điển */
export const MAINPOS = ['noun', 'verb', 'adjective', 'adverb'];
export function famRow(it, recs) {
  const fam = it.f.flatMap(([w, p], i) => {
    const r = recs[i], m = r && famMeaning(r, p); if (!m?.v || r.w.toLowerCase() === it.w.toLowerCase()) return [];
    return [{ w: r.w, p: m.p, v: m.v, x: [...r.s.filter((s) => s.p === m.p).flatMap((s) => s.x ?? []), ...(r.x ?? [])], ps: [...new Set(r.s.map((s) => s.p))].filter((q) => MAINPOS.includes(q)), us: r.us || r.uk || '', z: r.z ?? 0 }];
  });
  return { id: it.id, w: it.w, p: it.s[0]?.p ?? '', v: meaning(it), fam };
}
// Hai nghĩa có phần trùng nhau: không đặt cạnh nhau trong một câu hỏi vì sẽ có hai đáp án đúng
const parts = (v) => norm(v.replace(/\([^)]*\)/g, '')).split(/\s*[;,]\s*/).map((x) => x.trim()).filter(Boolean);
export const overlap = (a, b) => { const x = parts(a); return parts(b).some((y) => x.includes(y)); };
export function famDrill(rows, n, rnd = Math.random) {
  const kinds = ['ffill', 'fmean', 'ftype', 'fpos'], rs = shuffle(rows.filter((r) => r.fam.length), rnd).map((r) => ({ ...r, left: shuffle(r.fam, rnd) })), out = [];
  const others = (r) => shuffle(rs.filter((o) => o.id !== r.id).flatMap((o) => o.fam), rnd);
  const make = (k, r, m) => {
    const q = { k, id: r.id, ans: m.w, m: { w: m.w, p: m.p, v: m.v } }, seen = new Set([norm(m.w)]), fresh = (o) => !seen.has(norm(o.w)) && seen.add(norm(o.w)), own = shuffle([{ w: r.w, p: r.p, v: r.v }, ...r.fam], rnd);
    const clash = (o) => overlap(o.v, m.v) && norm(o.w) !== norm(m.w);
    if (k === 'ftype') return own.some((o) => o.p === m.p && clash(o)) ? null : q;
    if (k === 'fpos') return m.ps.length === 1 && m.ps[0] === m.p ? { ...q, ans: m.p, opts: MAINPOS } : null;
    if (k === 'ffill') { // câu thiếu một từ, các đáp án là những dạng khác nhau của cùng một từ
      const c = shuffle(m.x.flatMap(([en, vi]) => { const b = blank(en, m.w); return b && vi && norm(b[1]) === norm(m.w) ? [[...b, vi]] : []; }), rnd)[0], more = own.filter((o) => !(o.p === m.p && clash(o)) && fresh(o)).slice(0, 3);
      return c && more.length > 1 ? { ...q, c, opts: shuffle([m.w, ...more.map((o) => o.w)], rnd) } : null;
    }
    const more = [...own, ...others(r)].filter((o) => o.v && !clash(o) && fresh(o)).slice(0, 3); return more.length ? { ...q, opts: shuffle([m.w, ...more.map((o) => o.w)], rnd) } : null;
  };
  while (out.length < n && rs.some((r) => r.left.length)) for (const r of rs) {
    const m = out.length < n && r.left.pop(); if (!m) continue;
    let q = null; for (const k of [kinds[out.length % 4], ...shuffle(kinds, rnd)]) if ((q = make(k, r, m))) break; if (q) out.push(q);
  }
  return out;
}
/* ---------- Luyện cụm từ ---------- */
const PARTS = 'up down in on off out away back over through around along by about after at for to into with from of across against apart aside forward together without upon'.split(' ');
const ROLE = { v_: 'v', a_: 'a', _n: 'n', _r: 'r', r_: 'r', _v: 'vs', _p: 'p', _a: 'a', p: 'p' };
const SPARE = { p: ['on', 'in', 'at', 'for', 'with', 'to', 'of', 'from', 'about'], v: ['do', 'keep', 'build', 'pay', 'catch', 'break', 'raise', 'hold'], a: ['heavy', 'high', 'deep', 'wide', 'quick', 'sharp', 'close', 'thick'], n: ['way', 'time', 'place', 'idea', 'story', 'price'], r: ['closely', 'badly', 'quietly', 'easily', 'warmly', 'briefly'], vs: ['falls', 'grows', 'stops', 'opens', 'arrives', 'works'] };
// Các từ hay thay được cho nhau: không đặt cạnh nhau trong một câu hỏi vì dễ có hai đáp án đúng
const ALIKE = ['make take have give get', 'big great large huge major serious severe significant important key main vital crucial enormous', 'small little slight minor tiny', 'good excellent great fine perfect', 'greatly significantly dramatically sharply considerably strongly substantially rapidly steadily heavily quickly markedly', 'extremely particularly especially highly critically deeply truly really very exceptionally unusually', 'completely totally fully entirely absolutely perfectly wholly', 'carefully closely thoroughly', 'begin start launch open', 'end finish stop complete', 'solve address tackle resolve fix settle', 'raise increase boost improve', 'cause create bring produce generate', 'show present provide offer give', 'get receive gain obtain win earn', 'in on at', 'of for', 'to for with', 'about of on', 'into in', 'from of'].map((x) => x.split(' '));
const alike = (a, b) => ALIKE.some((g) => g.includes(a) && g.includes(b));
const toks = (c) => c.toLowerCase().split(' ');
/* Từ bị che trong cụm: giới từ hoặc tiểu từ của cụm động từ, còn lại là từ đi cùng từ đang học. Trả về [vị trí, vai trò] */
export function phraseGap(c, w, lab = '') {
  const t = toks(c), own = (x) => x === w.toLowerCase() || !!blank(x, w), role = ROLE[lab]; if (t.length < 2) return null;
  const free = t.map((x, i) => i).filter((i) => !own(t[i]) && /^[a-z]{2,}$/.test(t[i]) && !['the', 'your', 'an', 'and', 'or', 'it', 'is', 'my', 'me', 'one'].includes(t[i])); if (!free.length) return null;
  if (role === 'p') { const i = free.find((j) => PARTS.includes(t[j])); return i === undefined ? null : [i, 'p']; }
  const i = free.find((j) => !PARTS.includes(t[j])) ?? free[0]; return [i, role && role !== 'p' && !PARTS.includes(t[i]) ? role : PARTS.includes(t[i]) ? 'p' : ''];
}
/* rows: [{ id, w, ph: các cụm [cụm, nghĩa, câu Anh, câu Việt], groups: mọi nhóm của từ }]. Luôn kèm nghĩa hoặc bản dịch để chỉ có một đáp án hợp. */
export function phraseDrill(rows, n, rnd = Math.random) {
  const kinds = ['cfill', 'cmean', 'ctype', 'cwhat'], rs = rows.map((r) => {
    const lab = new Map(r.groups.flatMap((g) => g.rows.map((x) => [x[0], g.k]))), all = r.groups.flatMap((g) => g.rows);
    return { ...r, all, lab, taken: new Set(all.flatMap((x) => toks(x[0]))), left: shuffle(r.ph.filter((x) => x[1] || x[3]), rnd) };
  }), out = [], bank = {};
  for (const r of rs) for (const x of r.all) { const g = phraseGap(x[0], r.w, r.lab.get(x[0])); if (g?.[1]) (bank[g[1]] ??= new Set()).add(toks(x[0])[g[0]]); }
  const make = (k, r, x) => {
    const [c, v, e, t] = x, g = phraseGap(c, r.w, r.lab.get(c)), q = { k, id: r.id, ans: c, m: { w: c, p: '', v, e, t } };
    if (k === 'cmean' || k === 'cwhat') {
      if (!v) return null; const seen = new Set([norm(k === 'cmean' ? c : v)]), f = (o) => k === 'cmean' ? o[0] : o[1];
      const more = [...shuffle(r.all, rnd), ...shuffle(rs.filter((o) => o !== r).flatMap((o) => o.all), rnd)].filter((o) => o[1] && o[0] !== c && !overlap(o[1], v) && !seen.has(norm(f(o))) && seen.add(norm(f(o)))).slice(0, 3);
      return more.length > 1 ? { ...q, ans: f(x), opts: shuffle([f(x), ...more.map(f)], rnd) } : null;
    }
    if (!g) return null; const w = c.split(' ')[g[0]], low = w.toLowerCase(), b = e && t ? blank(e, w) : null, parts = c.split(' ');
    const gap = b && b[1].toLowerCase() === low && blank(e, r.w) ? [b[0], b[1], b[2], t] : [parts.slice(0, g[0]).join(' ') + (g[0] ? ' ' : ''), w, (g[0] < parts.length - 1 ? ' ' : '') + parts.slice(g[0] + 1).join(' '), ''];
    if (k === 'ctype') return low.length > 2 || !v ? { ...q, ans: gap[1], c: gap } : null;
    const seen = new Set([low]), more = g[1] ? [...shuffle([...(bank[g[1]] ?? [])], rnd), ...shuffle(SPARE[g[1]], rnd)].filter((o) => !alike(o, low) && (g[1] === 'p' && v || !r.taken.has(o)) && !r.all.some((y) => y[1] && v && y[0] !== c && toks(y[0]).includes(o) && overlap(y[1], v)) && !seen.has(o) && seen.add(o)).slice(0, 3) : [];
    return more.length > 1 ? { ...q, ans: gap[1], c: gap, opts: shuffle([gap[1], ...more.map((o) => /^[A-Z]/.test(gap[1]) ? o[0].toUpperCase() + o.slice(1) : o)], rnd) } : null;
  };
  while (out.length < n && rs.some((r) => r.left.length)) for (const r of rs) {
    const x = out.length < n && r.left.pop(); if (!x) continue;
    let q = null; for (const k of [kinds[out.length % 4], ...shuffle(kinds, rnd)]) if ((q = make(k, r, x))) break; if (q) out.push(q);
  }
  return out;
}
// Dấu hiệu nhận biết từ loại qua đuôi hoặc tiền tố; chỉ nêu khi khớp với từ loại thật của từ và từ gốc không có sẵn đuôi đó
const TAIL = [['noun', /(tion|sion)$/, 'thường tạo danh từ'], ['noun', /ment$/, 'thường tạo danh từ'], ['noun', /ness$/, 'tạo danh từ từ tính từ'], ['noun', /(ity|ety)$/, 'thường tạo danh từ từ tính từ'], ['noun', /(ance|ence|ancy|ency)$/, 'thường tạo danh từ'], ['noun', /ship$/, 'thường tạo danh từ'], ['noun', /ist$/, 'thường chỉ người'], ['noun', /(er|or)$/, 'thường chỉ người hoặc vật làm việc đó'],
  ['adverb', /ly$/, 'thường tạo trạng từ từ tính từ'], ['adjective', /less$/, 'tạo tính từ, nghĩa là “không có”'], ['adjective', /ful$/, 'thường tạo tính từ'], ['adjective', /(able|ible)$/, 'tạo tính từ, nghĩa là “có thể”'], ['adjective', /ive$/, 'thường tạo tính từ'], ['adjective', /ous$/, 'thường tạo tính từ'], ['adjective', /(ical|ic|al)$/, 'thường tạo tính từ'], ['verb', /(ize|ise|ify)$/, 'thường tạo động từ']];
const HEAD = [[/^(un|in|im|il|ir|dis|non)-?/, 'thường mang nghĩa phủ định hoặc trái ngược'], [/^re-?/, 'thường mang nghĩa “làm lại”'], [/^mis/, 'thường mang nghĩa “làm sai”']];
export function affix(root, w, p) {
  const a = root.toLowerCase(), b = w.toLowerCase(), out = []; if (/\s/.test(b)) return out;
  for (const [re, t] of HEAD) { const m = b.match(re)?.[0]; if (m && b.length - m.length > 2 && !a.startsWith(m) && b.slice(m.length, m.length + 3) === a.slice(0, 3)) { out.push([m.replace(/-$/, '') + '-', t]); break; } }
  const t = TAIL.find(([q, re]) => q === p && re.test(b)), m = t && b.match(t[1])[0]; if (m && !a.endsWith(m)) out.push(['-' + m, t[2]]);
  return out;
}
// Bài học họ từ: xem cả họ trước, rồi luyện từng dạng; họ ít từ thì luyện thêm một lượt kiểu câu khác
export const FAMMAX = 6;
export function famLesson(rows, rnd = Math.random) {
  return rows.flatMap((r) => {
    const row = { ...r, fam: [...r.fam].sort((a, b) => b.z - a.z).slice(0, FAMMAX) }, n = row.fam.length; if (!n) return [];
    const seen = new Set(), qs = [...famDrill([row], n, rnd), ...(n < 4 ? [...famDrill([row], n, rnd), ...famDrill([row], n, rnd)] : [])].filter((q) => !seen.has(q.k + q.m.w) && seen.add(q.k + q.m.w)).slice(0, Math.max(n, 2 * Math.min(n, 3)));
    return [{ k: 'fintro', id: r.id, row }, ...qs];
  });
}
// Dạng câu cho một thẻ đến hạn ở trang Ôn tập. null: dùng flashcard (từ chưa học lần nào luôn là flashcard).
const MIX = { easy: ['card', 'pick', 'hear'], mid: ['card', 'pick', 'spell', 'cloze'], hard: ['card', 'type', 'listen', 'cloze'] };
export const strength = (c) => c.state !== 2 || c.stability < 4 ? 'easy' : c.stability < 21 ? 'mid' : 'hard';
export function reviewAsk(way, level, it, dir, items, rnd = Math.random) {
  const c = it.srs[dir]; if (!c || way === 'card') return null;
  const can = (k) => (CAN[k] ?? (() => true))(it);
  let k = way === 'mix' ? shuffle(MIX[MIX[level] ? level : strength(c)].filter(can), rnd)[0] : way; if (k === 'card') return null; if (!can(k)) k = 'type';
  const all = senses(it), i = all[it.log.length % all.length]; // mỗi lần ôn hỏi một nghĩa, lần lượt hết các nghĩa
  if (k !== 'pick' && k !== 'hear') return ask(k, it, rnd, i);
  const options = choices(it, items, rnd, i); return options.length < 2 ? ask('type', it, rnd, i) : { k, id: it.id, dir, options, ...(i ? { i } : {}) };
}
export const fresh = (items) => items.filter((i) => !i.srs.ev && !i.srs.ve && meaning(i)).sort((a, b) => a.at - b.at);
export const lessonGrade = (misses) => misses ? misses > 1 ? 1 : 2 : 3;

const str = (x, n) => typeof x === 'string' ? x.slice(0, n) : '';
const num = (x) => Number.isFinite(x) ? x : 0;
const cleanPic = (p) => typeof p === 'string' && (/^[mo]-[\w-]{1,80}$/.test(p) || (p.length <= 2000 && /^https:\/\/[^\s"'<>]+$/.test(p)) || (p.length < 90000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p))) ? p : '';
const cleanBy = (pic, by) => pic && Array.isArray(by) && /^https:\/\/[^\s"'<>]+$/.test(by[2]) ? [str(by[0], 100), str(by[1], 40), str(by[2], 500)] : null;
export function cleanItem(r) {
  if (!r || typeof r !== 'object' || !str(r.w, 80).trim()) return null;
  const pairs = (a, x, y, n) => (Array.isArray(a) ? a : []).filter(Array.isArray).map((p) => [str(p[0], x), str(p[1], y)]).filter((p) => p[0]).slice(0, n);
  const card = (c) => c && Number.isFinite(c.due) && Number.isFinite(c.stability) && Number.isFinite(c.difficulty) && [0, 1, 2, 3].includes(c.state)
    ? { due: c.due, stability: c.stability, difficulty: c.difficulty, elapsed_days: num(c.elapsed_days), scheduled_days: num(c.scheduled_days), learning_steps: num(c.learning_steps), reps: num(c.reps), lapses: num(c.lapses), state: c.state, last_review: Number.isFinite(c.last_review) ? c.last_review : null } : undefined;
  const srs = {}, intro = {};
  for (const d of DIRS) { const c = card(r.srs?.[d]); if (c) srs[d] = c; if (Number.isFinite(r.intro?.[d])) intro[d] = r.intro[d]; }
  const s = (Array.isArray(r.s) ? r.s : []).map((s) => ({ p: str(s?.p, 30), v: str(s?.v, 400), d: str(s?.d, 800), g: str(s?.g, 80), i: str(s?.i, 120), k: str(s?.k, 16), pic: cleanPic(s?.pic), by: cleanBy(cleanPic(s?.pic), s?.by) })).filter((s) => s.v || s.d).slice(0, 12);
  const keys = new Set(); let pic = cleanPic(r.pic), by = cleanBy(pic, r.by);
  s.forEach((y, i) => {
    let k = /^[a-z0-9]+$/.test(y.k) ? y.k : keyOf(y); while (keys.has(k)) k = k.slice(0, 13) + i; keys.add(y.k = k);
    if (!i && !pic && y.pic) ({ pic, by } = y); if (!i || !y.pic) { delete y.pic; delete y.by; }
  });
  const link = new Map((Array.isArray(r.x) ? r.x : []).filter((e) => Array.isArray(e) && keys.has(e[2])).map((e) => [str(e[0], 400), e[2]]));
  // Cụm từ đi kèm: [cụm, nghĩa Việt, câu Anh, câu Việt]. Thẻ chưa từng chọn thì để trống hẳn, app tự lấy gợi ý
  const c = Array.isArray(r.c) ? r.c.filter((y) => Array.isArray(y) && str(y[0], 80).trim()).map((y) => [str(y[0], 80).trim(), str(y[1], 200), str(y[2], 400), str(y[3], 400)]).slice(0, 12) : null;
  return {
    ...(c ? { c } : {}), id: idOf(r.w), w: str(r.w, 80).trim(), us: str(r.us, 120), uk: str(r.uk, 120), au: str(r.au, 400), ak: str(r.ak, 400), l: str(r.l, 4),
    s,
    x: pairs(r.x, 400, 400, 12).map((e) => link.has(e[0]) ? [...e, link.get(e[0])] : e), f: pairs(r.f, 60, 30, 20), note: str(r.note, 1000), pic, by,
    at: num(r.at), up: num(r.up), ed: num(r.ed), flag: !!r.flag, srs, intro,
    log: (Array.isArray(r.log) ? r.log : []).filter((l) => Array.isArray(l) && Number.isFinite(l[0]) && DIRS.includes(l[1]) && [1, 2, 3, 4].includes(l[2])).map((l) => l.slice(0, 3)).slice(-60),
  };
}
const KIND = { v: 'động từ', a: 'tính từ', n: 'danh từ', r: 'trạng từ', p: 'giới từ' };
/* Nhóm cụm từ của một từ để hiển thị; dict: cụm có mục riêng trong từ điển */
export function phraseGroups(w, o) {
  if (!o) return []; const full = (x) => [x[0], x[1] ?? '', x[2] ?? '', x[3] ?? ''], up = (s) => s[0].toUpperCase() + s.slice(1);
  return [['p', 'Cụm động từ (phrasal verb)'], ['i', 'Thành ngữ, cụm hay gặp'], ['n', 'Từ ghép']].filter(([k]) => o[k]?.length).map(([k, t]) => ({ k, t, dict: true, rows: o[k].map(full) }))
    .concat((o.c ?? []).map(([l, a]) => ({ k: l, t: l[0] === '_' ? `${w} + ${KIND[l[1]]}` : `${up(KIND[l[0]])} + ${w}`, rows: a.map(full) })));
}
/* Chọn sẵn vài cụm, lần lượt mỗi nhóm một cụm để đủ kiểu */
export function phrasePicks(groups, n = 4) {
  const order = [...groups].sort((a, b) => (a.k === 'n') - (b.k === 'n')), out = [];
  for (let i = 0; out.length < n && order.some((g) => g.rows[i]); i++) for (const g of order) if (g.rows[i] && out.length < n && !out.some((x) => x[0] === g.rows[i][0])) out.push(g.rows[i]);
  return out;
}
/* Đồng bộ hai máy: so ba bên. base: mốc sửa (up) của từng thẻ ở lần đồng bộ trước trên máy này.
   Chỉ một bên đổi thì lấy bên đó. Cả hai cùng đổi thì ghép: nội dung theo lần sửa thẻ mới nhất, lịch ôn theo lần ôn mới nhất. */
export function mergeCard(a, b) {
  const [n, o] = a.up >= b.up ? [a, b] : [b, a], body = (a.ed ?? 0) === (b.ed ?? 0) ? n : (a.ed ?? 0) > (b.ed ?? 0) ? a : b, srs = {}, intro = {};
  for (const d of DIRS) {
    const x = n.srs?.[d], y = o.srs?.[d], c = !x ? y : !y ? x : (y.last_review ?? 0) > (x.last_review ?? 0) ? y : x; if (c) srs[d] = c;
    const t = [n.intro?.[d], o.intro?.[d]].filter(Number.isFinite); if (t.length) intro[d] = Math.min(...t);
  }
  const log = [...new Map([...(a.log ?? []), ...(b.log ?? [])].map((l) => [l.join(), l])).values()].sort((x, y) => x[0] - y[0]).slice(-60);
  return { ...body, srs, intro, log, flag: n.flag, at: Math.min(a.at, b.at), up: Math.max(a.up, b.up) + 1 };
}
const mergeSettings = (a, b) => {
  if (!b) return a; const n = (a.at ?? 0) >= (b.at ?? 0) ? a : b, all = (k) => [...new Set([...(b[k] ?? []), ...(a[k] ?? [])])].slice(-3000), best = a.best || b.best ? { ...b.best } : null;
  for (const [k, v] of Object.entries(a.best ?? {})) best[k] = Math.min(v, best[k] ?? Infinity);
  return { ...n, ...(best ? { best } : {}), ...(a.known || b.known ? { known: all('known') } : {}), ...(a.fams || b.fams ? { fams: all('fams') } : {}) };
};
const sorted = (x) => JSON.stringify(x, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([p], [q]) => p < q ? -1 : 1)) : v);
export function mergeBooks(local, remote, base, now) {
  const cards = {}, del = {}, pull = [], drop = []; let push = false;
  for (const [id, t] of Object.entries(remote.del ?? {})) if (now - t < 365 * DAY) del[id] = t;
  const lost = Object.keys(base).length > 5 && !Object.keys(local.cards).length; // máy này bị mất dữ liệu, không phải người dùng xóa hết
  for (const id of new Set([...Object.keys(local.cards), ...Object.keys(remote.cards)])) {
    const a = local.cards[id], b = remote.cards[id], was = base[id];
    if (a && b) {
      if (a.up === b.up && (was === a.up || sorted(a) === sorted(b))) cards[id] = b;
      else if (b.up === was) { cards[id] = a; push = true; }
      else if (a.up === was) { cards[id] = b; pull.push(id); }
      else if (sorted({ ...a, up: 0 }) === sorted({ ...b, up: 0 })) { cards[id] = b; pull.push(id); }
      else { cards[id] = mergeCard(a, b); pull.push(id); push = true; }
      if (del[id]) { delete del[id]; push = true; }
    } else if (a) { // máy kia không có: thẻ mới ở đây, hoặc máy kia đã xóa
      const gone = was !== undefined || del[id] >= a.up;
      if (gone && (a.up === was || (del[id] ?? now) >= a.up)) drop.push(id); else { cards[id] = a; delete del[id]; push = true; }
    } else if (was !== undefined && !lost) { del[id] = now; push = true; } // vừa xóa ở máy này
    else { cards[id] = b; pull.push(id); }
  }
  const settings = mergeSettings(local.settings, remote.settings); if (sorted(settings) !== sorted(remote.settings ?? null)) push = true;
  return { cards, del, settings, pull, drop, push };
}
export const backup = (items, set, now) => JSON.stringify({ app: 'o-ly', v: 1, at: now, settings: set, items }, null, 1);
// Trả về các mục cần ghi: từ chưa có, hoặc bản trong file mới hơn
export function restore(text, have) {
  let d; try { d = JSON.parse(text); } catch { throw new Error('File không đọc được. Hãy chọn file .json do app này xuất ra.'); }
  if (d?.app !== 'o-ly' || !Array.isArray(d.items)) throw new Error('Đây không phải file sao lưu của app này.');
  const all = d.items.map(cleanItem).filter(Boolean), add = [], update = [];
  for (const i of all) { const old = have.get(i.id); if (!old) add.push(i); else if (i.up > old.up) update.push(i); }
  return { add, update, same: all.length - add.length - update.length, broken: d.items.length - all.length };
}
