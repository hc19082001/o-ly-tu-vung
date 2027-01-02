import test from 'node:test'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
globalThis.FSRS = createRequire(import.meta.url)('../app/vendor/ts-fsrs-5.4.2.umd.js');
const L = await import('../app/lib.js');
const T = new Date(2027, 0, 5, 9).getTime(), set = { ...L.DEFAULTS, newPerDay: 3 };
const mk = (w, k = 0, v = 'nghĩa ' + w) => L.cleanItem({ w, s: [{ p: 'noun', v, d: '' }], at: T - 1000 + k, up: T });
const learn = (i, t = T) => L.rate(L.rate(i, 'ev', 3, t), 'ev', 3, t + 11 * 6e4);
test('giới hạn từ mới mỗi ngày', () => {
  let its = ['a', 'b', 'c', 'd', 'e'].map((w, k) => mk(w, k)); let q = L.queue(its, set, T);
  assert.deepEqual(q.fresh.map((e) => e.id), ['a', 'b', 'c']);
  its[0] = L.rate(its[0], 'ev', 4, T); q = L.queue(its, set, T + 1); assert.equal(q.fresh.length, 2);
  assert.equal(L.queue(its, set, T + L.DAY).fresh.filter((e) => e.dir === 'ev').length, 3);
});
test('quên thì gặp lại trong phiên, dễ thì giãn ngày', () => {
  const again = L.rate(mk('a'), 'ev', 1, T); let q = L.queue([again], set, T + 1000);
  assert.equal(q.learn.length, 0); assert.equal(q.next.id, 'a'); assert.ok(again.srs.ev.due - T <= 6e4);
  const easy = L.rate(mk('a'), 'ev', 4, T); assert.ok(easy.srs.ev.due - T > 2 * L.DAY); assert.equal(L.queue([easy], set, T + 1000).next, null);
});
test('chiều Việt → Anh mở sau khi thuộc chiều xuôi, không cùng ngày', () => {
  const i = learn(mk('a')); assert.equal(i.srs.ev.state, 2);
  assert.equal(L.queue([i], set, T + 36e5).next, null);
  assert.deepEqual(L.queue([i], set, T + L.DAY).fresh.map((e) => e.dir), ['ve']);
  assert.equal(L.queue([i], { ...set, reverse: false }, T + L.DAY).next, null);
});
test('thẻ đến hạn trong ngày hiện từ đầu ngày; khoảng cách tăng dần', () => {
  let i = learn(mk('a')), prev = 0;
  for (let n = 0; n < 5; n++) { const due = i.srs.ev.due, day = L.startOfDay(due) + 1000; assert.equal(L.queue([i], { ...set, reverse: false }, day).review.length, 1); i = L.rate(i, 'ev', 3, due); const gap = i.srs.ev.due - due; assert.ok(gap > prev, `${gap} > ${prev}`); prev = gap; }
  const lapse = L.rate(i, 'ev', 1, i.srs.ev.due); assert.equal(lapse.srs.ev.lapses, 1); assert.equal(lapse.srs.ev.state, 3);
});
test('chịu được JSON khứ hồi', () => { const i = JSON.parse(JSON.stringify(learn(mk('a')))); assert.deepEqual(L.cleanItem(i).srs, i.srs); assert.equal(L.preview(i, 'ev', T + L.DAY).length, 4); });
test('chấm gõ từ', () => {
  for (const [a, b, r] of [['Decide ', 'decide', 'right'], ['to decide', 'decide', 'right'], ['deside', 'decide', 'near'], ['', 'decide', 'wrong'], ['cat', 'car', 'wrong'], ['it’s', "it's", 'right'], ['well known', 'well-known', 'right']]) assert.equal(L.check(a, b), r, a);
  assert.equal(L.mask('(lead to) to cause', 'lead'), '(… to) to cause');
});
test('gợi ý chính tả', () => assert.equal(L.spelling('enviroment', ['the', 'environment', 'enrolment'])[0], 'environment'));
test('trắc nghiệm: 4 đáp án khác nghĩa, một đáp án đúng; chỉ từ đã học', () => {
  const its = [...'abcdef'].map((w, k) => learn(mk(w, k))); its.push(learn(mk('g', 9, 'nghĩa a')), mk('h'));
  for (let n = 0; n < 50; n++) for (const q of L.quiz(its, 10, T + L.DAY)) { assert.equal(new Set(q.options).size, 4); assert.ok(q.options.includes(q.id)); assert.ok(!q.options.includes('h')); assert.ok(!(q.options.includes('a') && q.options.includes('g'))); }
  assert.deepEqual(L.quiz(its.slice(0, 3), 10, T), []);
});
test('sao lưu và khôi phục', () => {
  const a = learn(mk('a')), b = mk('b'), txt = L.backup([a, b], set, T);
  let r = L.restore(txt, new Map()); assert.equal(r.add.length, 2); assert.deepEqual(r.add[0].srs, a.srs);
  r = L.restore(txt, new Map([['a', { ...a, up: a.up + 1 }], ['b', { ...b, up: 0 }]])); assert.deepEqual([r.add.length, r.update.length, r.same], [0, 1, 1]);
  assert.throws(() => L.restore('{', new Map())); assert.throws(() => L.restore('{"items":[]}', new Map()));
  assert.equal(L.restore(JSON.stringify({ app: 'o-ly', items: [null, { w: 'x', srs: { ev: { due: 'hack' } } }] }), new Map()).add[0].srs.ev, undefined);
});
const P = await import('../app/pics.js');
test('gợi ý hình theo từ và theo nghĩa đã chọn', () => {
  const p = P.prepare([['m-bank', 0, 'bank', '', 0], ['m-river', 0, 'river', '', 0], ['m-swim-to', 0, 'swim', '', 1], ['o-1', 0, 'goal', 'success,win', 0], ['m-after', 0, 'after', '', 0]]), ids = (c) => P.rank(p, c).map((x) => x.id);
  assert.deepEqual(ids({ word: 'bank', senses: [{ p: 'noun', d: 'the land along the side of a river or lake' }] }), ['m-bank', 'm-river']);
  assert.deepEqual(ids({ word: 'swimming' }), ['m-swim-to']); assert.deepEqual(ids({ word: 'achieve', syn: ['success'] }), ['o-1']);
  assert.deepEqual(ids({ word: 'resilient', senses: [{ p: 'adjective', d: 'able to recover quickly after something difficult' }] }), []);
});
test('ảnh trên thẻ chỉ nhận mã hình hoặc ảnh bitmap', () => { const f = (pic) => L.cleanItem({ w: 'a', pic }).pic; assert.equal(f('m-bank'), 'm-bank'); assert.ok(f('data:image/jpeg;base64,AAAA')); assert.ok(f('https://x.com/y.png?q=tbn:A')); for (const x of ['http://x/y.png', 'https://x/"onerror=1', 'data:image/svg+xml,<svg/>', 'javascript:1', 3]) assert.equal(f(x), ''); });
const W = await import('../app/photos.js');
test('đọc kết quả Wikimedia Commons', () => {
  const pg = (index, title, x = {}) => ({ index, title, imageinfo: [{ mime: 'image/jpeg', thumburl: 'https://upload.wikimedia.org/a.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:A.jpg', extmetadata: { Artist: { value: 'An' }, LicenseShortName: { value: 'CC BY 2.0' } }, ...x }] });
  const r = W.parse({ query: { pages: [pg(2, 'File:B_c.jpg'), pg(1, 'File:A.jpg'), pg(3, 'File:Nude woman.jpg'), pg(4, 'File:X.jpg', { thumburl: 'https://evil.test/a.jpg' }), { index: 5, title: 'File:N.jpg' }] } }, (s) => s);
  assert.deepEqual(r.map((x) => x.title), ['A', 'B c']); assert.deepEqual(r[0].by, ['An', 'CC BY 2.0', 'https://commons.wikimedia.org/wiki/File:A.jpg']);
  assert.throws(() => W.parse({ error: { code: 'cirrussearch-too-busy-error' } }), (e) => e.busy); assert.deepEqual(W.parse({ batchcomplete: true }), []);
  const f = (by) => L.cleanItem({ w: 'a', pic: 'm-bank', by }).by; assert.equal(f(['a', 'b', 'javascript:1']), null); assert.ok(f(r[0].by));
  assert.deepEqual(P.hints('bank', [{ d: 'the land along the side of a river or lake' }]), ['land', 'river', 'lake']);
});
test('nhận ra link ảnh', () => {
  const g = 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9&s'; assert.equal(P.link(' ' + g + ' '), g);
  assert.equal(P.link('https://www.google.com/imgres?imgurl=https%3A%2F%2Fa.com%2Fb.jpg&x=1'), 'https://a.com/b.jpg'); assert.equal(P.link('http://a.com/b.jpg'), 'https://a.com/b.jpg');
  for (const x of ['river bank', 'resilient', 'javascript:alert(1)', 'file:///a.png', '']) assert.equal(P.link(x), '');
});
test('nghĩa của họ từ theo đúng từ loại', () => {
  const r = { s: [{ p: 'noun', v: 'A' }, { p: 'verb', v: 'B' }, { p: 'verb', v: 'C' }, { p: 'verb', v: 'D' }] };
  assert.deepEqual(L.famMeaning(r, 'verb'), { p: 'verb', v: 'B; C' }); assert.deepEqual(L.famMeaning(r, ''), { p: 'noun', v: 'A; B' });
  assert.equal(L.famMeaning(r, 'adverb').v, 'A; B'); assert.equal(L.famMeaning(undefined, 'noun').v, '');
});

const word = (w, v, o = {}) => L.cleanItem({ w, s: [{ p: 'noun', v }], x: [[`I see the ${w} here.`, 'Tôi thấy nó.']], f: [], at: 1, up: 1, ...o });
test('chỗ trống trong câu ví dụ', () => {
  assert.deepEqual(L.blank('She decided to go.', 'decide'), ['She ', 'decided', ' to go.']);
  assert.deepEqual(L.blank('The boxes fell.', 'box'), ['The ', 'boxes', ' fell.']);
  assert.equal(L.blank('He cares about a card.', 'car'), null); assert.equal(L.blank('A dog and a dog.', 'dog'), null); assert.equal(L.blank('He gave it up.', 'give up'), null);
  assert.deepEqual(L.blank('Never give up!', 'give up'), ['Never ', 'give up', '!']);
});
test('bài luyện tập', () => {
  const now = Date.now(), its = ['apple', 'river', 'house', 'tree', 'bank', 'give up', 'ox', 'stone'].map((w, i) => L.rate(word(w, 'nghĩa ' + i), 'ev', 3, now));
  const t = L.drill('test', its, 8, now); assert.equal(t.length, 8); assert.equal(new Set(t.map((q) => q.id)).size, 8); assert.deepEqual([...new Set(t.map((q) => q.k))].sort(), ['cloze', 'listen', 'pick', 'type']);
  for (const q of t.filter((q) => q.k === 'pick')) { assert.equal(q.options.length, 4); assert.ok(q.options.includes(q.id)); }
  const sp = L.drill('spell', its, 10, now); assert.equal(sp.length, 7); assert.ok(sp.every((q) => q.t.join('') !== q.id.replace('-', '')));
  assert.deepEqual(L.drill('test', its.slice(0, 3), 10, now), []); assert.deepEqual(L.letters('zoo').sort(), ['o', 'o', 'z']);
});
test('bài học từ mới', () => {
  const f = ['apple', 'river', 'house', 'tree', 'ox'].map((w, i) => word(w, 'nghĩa ' + i)), q = L.lesson(f, []);
  for (const w of f) { const ks = q.filter((x) => x.id === w.id).map((x) => x.k); assert.deepEqual(ks, w.w === 'ox' ? ['intro', 'pick', 'type'] : ['intro', 'pick', 'spell', 'type']); }
  assert.deepEqual(L.lesson([f[0]], []).map((x) => x.k), ['intro', 'spell', 'type']);
  assert.deepEqual([0, 1, 2, 5].map(L.lessonGrade), [3, 2, 1, 1]); assert.equal(L.fresh([...f, L.rate(word('new', 'x'), 'ev', 3, 1)]).length, 5);
});
test('năm cách học, ba độ khó', () => {
  const f = ['apple', 'river', 'house', 'tree', 'stone'].map((w, i) => word(w, 'nghĩa ' + i, { pic: i ? 'm-' + w : '' }));
  for (const way of Object.keys(L.WAYS)) { const n = ['easy', 'mid', 'hard'].map((h) => { const q = L.lesson(f, [], Math.random, way, h); for (const w of f) { const mine = q.filter((x) => x.id === w.id); assert.ok(mine.some((x) => x.k === 'intro' || x.k === 'flash')); for (const x of mine) if (x.options) assert.ok(x.options.includes(w.id) && x.options.length === 4); } return q.length; }); assert.ok(n[0] <= n[1] && n[1] <= n[2], way + n); }
  const c = L.lesson(f, [], Math.random, 'context', 'mid'); assert.equal(c[0].k, 'guess'); assert.ok(c[0].free); assert.equal(c[1].k, 'intro');
  const p = L.lesson(f, [], Math.random, 'picture', 'easy'); assert.equal(p.filter((x) => x.k === 'picture').length, 4); assert.ok(p.some((x) => x.id === 'apple' && x.k === 'pick' && x.dir === 've'));
  const no = L.lesson([word('ox', 'bò', { x: [] })], [], Math.random, 'context', 'mid'); assert.deepEqual(no.map((x) => x.k), ['intro', 'type']);
});
test('dạng câu khi ôn thẻ đến hạn', () => {
  const now = Date.now(), its = ['apple', 'river', 'house', 'tree', 'ox'].map((w, i) => L.rate(word(w, 'nghĩa ' + i, w === 'ox' ? { x: [] } : {}), 'ev', 3, now)), [a] = its, ox = its[4];
  assert.equal(L.reviewAsk('card', 'auto', a, 'ev', its), null); assert.equal(L.reviewAsk('pick', 'auto', a, 've', its), null); // chưa học chiều này
  for (const k of ['pick', 'type', 'listen', 'cloze', 'spell']) assert.equal(L.reviewAsk(k, 'auto', a, 'ev', its).k, k);
  assert.equal(L.reviewAsk('cloze', 'auto', ox, 'ev', its).k, 'type'); assert.equal(L.reviewAsk('spell', 'auto', ox, 'ev', its).k, 'type'); assert.equal(L.reviewAsk('pick', 'auto', a, 'ev', [a]).k, 'type');
  const kinds = (lv, c) => { const it = c ? { ...a, srs: { ev: { ...a.srs.ev, ...c } } } : a; return [...new Set(Array.from({ length: 80 }, () => L.reviewAsk('mix', lv, it, 'ev', its)?.k ?? 'card'))].sort().join(); };
  assert.equal(kinds('auto'), 'card,hear,pick'); assert.equal(kinds('auto', { state: 2, stability: 10 }), 'card,cloze,pick,spell'); assert.equal(kinds('auto', { state: 2, stability: 40 }), 'card,cloze,listen,type'); assert.equal(kinds('hard'), 'card,cloze,listen,type');
});
test('xáo trộn cách học', () => {
  const mk = (pic) => ['apple', 'river', 'house', 'tree', 'stone'].map((w, i) => word(w, 'nghĩa ' + i, { pic: pic ? 'm-' + w : '' })), seen = new Set();
  for (let n = 0; n < 40; n++) {
    assert.equal(new Set(Object.values(L.deal(mk(true)))).size, 5); // 5 từ, 5 cách khác nhau
    const f = mk(false), d = L.deal(f); assert.ok(!Object.values(d).includes('picture')); assert.equal(new Set(Object.values(d)).size, 4); seen.add(JSON.stringify(d));
    const q = L.lesson(f, [], Math.random, d, 'hard'); for (const w of f) assert.equal(q.some((x) => x.id === w.id && x.k === 'flash'), d[w.id] === 'cards');
  }
  assert.ok(seen.size > 20); assert.notEqual(L.deal([word('ox', 'bò', { x: [] })]).ox, 'context');
});
test('kiểm tra họ từ', () => {
  const rec = (w, p, v, x = []) => ({ w, s: [{ p, v, x }] }), it = word('decide', 'quyết định', { s: [{ p: 'verb', v: 'quyết định' }], f: [['decision', 'noun'], ['decisive', 'adjective'], ['decisively', 'adverb'], ['zzz', 'noun']] });
  const row = L.famRow(it, [rec('decision', 'noun', 'sự quyết định', [['It was a hard decision.', 'Đó là quyết định khó.']]), rec('decisive', 'adjective', 'dứt khoát'), rec('decisively', 'adverb', 'một cách dứt khoát'), null]);
  assert.deepEqual(row.fam.map((m) => m.w), ['decision', 'decisive', 'decisively']); const kinds = new Set();
  for (let i = 0; i < 60; i++) { const q = L.famDrill([row], 10); assert.equal(q.length, 3); assert.equal(new Set(q.map((x) => x.m.w)).size, 3); for (const x of q) { kinds.add(x.k); if (x.opts) { assert.ok(x.opts.includes(x.ans)); assert.equal(new Set(x.opts).size, x.opts.length); } if (x.k === 'ffill') assert.deepEqual(x.c, ['It was a hard ', 'decision', '.', 'Đó là quyết định khó.']); } }
  assert.ok(L.overlap('sự tiếp tục; kéo dài', 'sự tiếp tục')); assert.ok(!L.overlap('dứt khoát', 'một cách dứt khoát'));
  assert.deepEqual([...kinds].sort(), ['ffill', 'fmean', 'fpos', 'ftype']); assert.equal(L.famDrill([row], 2).length, 2); assert.deepEqual(L.famDrill([], 5), []);
});
test('cụm từ tìm ảnh', async () => {
  const { phrases } = await import('../app/photos.js'), all = phrases('bank', ['river'], true);
  assert.deepEqual(all.slice(0, 2), ['bank', 'bank river']); assert.ok(all.length >= 28 && new Set(all).size === all.length);
  const drawn = phrases('bank', ['river'], true, 'drawn'), real = phrases('bank', [], true, 'real'); assert.ok(!drawn.includes('bank')); assert.ok(!real.some((x) => drawn.includes(x)));
});
test('bài học họ từ', () => {
  const m = (w, p, v, z) => ({ w, p, v, z, x: [], ps: [p] }), row = { id: 'decide', w: 'decide', p: 'verb', v: 'quyết định', fam: [m('decisively', 'adverb', 'một cách dứt khoát', 2), m('decision', 'noun', 'sự quyết định', 5), m('decisive', 'adjective', 'dứt khoát', 3)] };
  for (let i = 0; i < 40; i++) { const q = L.famLesson([row, { ...row, id: 'x', fam: [] }]); assert.equal(q[0].k, 'fintro'); assert.deepEqual(q[0].row.fam.map((x) => x.w), ['decision', 'decisive', 'decisively']); assert.equal(new Set(q.slice(1).map((x) => x.m.w)).size, 3); assert.ok(q.length >= 4 && q.length <= 7); assert.equal(new Set(q.slice(1).map((x) => x.k + x.m.w)).size, q.length - 1); }
  assert.equal(L.famLesson([{ ...row, fam: Array.from({ length: 10 }, (_, i) => m('w' + i, 'noun', 'nghĩa ' + i, i)) }]).length, 1 + L.FAMMAX);
  const a = (...x) => L.affix(...x).map((y) => y[0]); assert.deepEqual(a('decide', 'decision', 'noun'), ['-sion']); assert.deepEqual(a('happy', 'unhappiness', 'noun'), ['un-', '-ness']); assert.deepEqual(a('read', 'ready', 'adjective'), []); assert.deepEqual(a('friend', 'friendly', 'adjective'), []); assert.deepEqual(a('use', 'reuse', 'verb'), ['re-']); assert.deepEqual(a('act', 'react', 'verb'), ['re-']); assert.deepEqual(a('nation', 'national', 'adjective'), ['-al']);
});
test('từ nhiều nghĩa', () => {
  const bank = L.cleanItem({ w: 'bank', s: [{ p: 'noun', v: 'ngân hàng' }, { p: 'noun', v: 'bờ sông', pic: 'm-river', by: ['a', 'b', 'https://x.y/z'] }, { p: 'verb', v: 'gửi tiền', k: 'abc' }], pic: 'm-bank', at: 1, up: 1 });
  assert.equal(new Set(bank.s.map((s) => s.k)).size, 3); assert.equal(bank.s[2].k, 'abc'); assert.deepEqual([0, 1, 2].map((i) => L.picOf(bank, i)), ['m-bank', 'm-river', '']); assert.deepEqual(L.cleanItem(JSON.parse(JSON.stringify(bank))), bank);
  const dup = L.cleanItem({ w: 'a', s: [{ v: 'x' }, { v: 'x' }, { v: 'x' }] }); assert.equal(new Set(dup.s.map((s) => s.k)).size, 3);
  const it = L.cleanItem({ ...bank, x: [['I went to the bank.', 'Tôi ra ngân hàng.', bank.s[0].k], ['We sat on the bank.', 'Chúng tôi ngồi bên bờ.', bank.s[1].k], ['The bank is big.', 'Nó to.', 'zz9']] });
  assert.deepEqual(it.x.map((e) => e.length), [3, 3, 2]);
  const more = ['apple', 'house', 'tree', 'stone', 'shore'].map((w, i) => word(w, w === 'shore' ? 'bờ sông; bờ biển' : 'nghĩa ' + i));
  for (let n = 0; n < 40; n++) {
    const q = L.lesson([it], more, Math.random, 'context', 'hard'), g = q.find((x) => x.k === 'guess'); assert.equal(it.s[g.i ?? 0].v, g.c[0].startsWith('We') ? 'bờ sông' : 'ngân hàng');
    assert.deepEqual(q.filter((x) => x.k === 'pick').map((x) => x.i ?? 0), [0, 1, 2]); for (const x of q) if (x.options) assert.ok(!x.options.includes('shore'));
    const c = q.find((x) => x.k === 'cloze'); if (c.c[4]) assert.equal(it.s[c.i ?? 0].k, c.c[4]);
    assert.deepEqual(L.lesson([it], more, Math.random, 'picture', 'easy').filter((x) => x.k === 'picture').map((x) => x.i ?? 0), [0, 1]);
  }
  const now = Date.now(); let r = it; const got = []; for (let n = 0; n < 6; n++) { r = L.rate(r, 'ev', 3, now + n * 50 * L.DAY); got.push(L.reviewAsk('type', 'easy', r, 'ev', more).i ?? 0); } assert.deepEqual(got, [1, 2, 0, 1, 2, 0]);
  const old = L.cleanItem({ ...bank, x: [['We sat on the bank.', 'Bờ.']] }); assert.ok(!L.lesson([old], more, Math.random, 'context', 'easy').some((x) => x.k === 'guess'));
  assert.equal(L.relink(old, { s: [{ p: 'noun', v: 'bờ sông', x: [['We sat on the bank.', 'Bờ.']] }] }).x[0][2], bank.s[1].k);
});
test('đồng bộ: trộn sổ từ hai máy', () => {
  const c = (w, up, o = {}) => ({ ...mk(w), up, ...o }), bk = (...x) => ({ cards: Object.fromEntries(x.map((i) => [i.id, i])), settings: {} }), rem = (del, ...x) => ({ ...bk(...x), del }), N = 1e6, go = (a, b, base) => L.mergeBooks(a, b, base, N), ids = (r) => Object.keys(r.cards).sort().join();
  let r = go(bk(c('a', 5)), rem({}), {}); assert.ok(r.push); assert.equal(ids(r), 'a'); // lần đầu đẩy lên
  r = go(bk(), rem({}, c('a', 5)), {}); assert.deepEqual([r.pull, r.push], [['a'], false]); // máy thứ hai nhận về
  r = go(bk(c('a', 5)), rem({}, c('a', 5)), { a: 5 }); assert.deepEqual([r.pull, r.drop, r.push], [[], [], false]);
  r = go(bk(c('a', 7)), rem({}, c('a', 5)), { a: 5 }); assert.ok(r.push && !r.pull.length && r.cards.a.up === 7);
  r = go(bk(c('a', 5)), rem({}, c('a', 7)), { a: 5 }); assert.deepEqual([r.pull, r.push], [['a'], false]);
  r = go(bk(), rem({}, c('a', 5)), { a: 5 }); assert.ok(r.push && r.del.a === N && !r.cards.a); // xóa ở đây
  r = go(bk(c('a', 5)), rem({ a: 9 }), { a: 5 }); assert.deepEqual([r.drop, r.push], [['a'], false]); // xóa ở máy kia
  r = go(bk(c('a', 5)), rem({ a: 9 }), {}); assert.deepEqual(r.drop, ['a']); r = go(bk(c('a', 12)), rem({ a: 9 }), {}); assert.ok(r.cards.a && !r.del.a && r.push); // thêm lại sau khi xóa
  r = go(bk(c('a', 12)), rem({ a: 9 }), { a: 5 }); assert.ok(r.cards.a); // học tiếp sau khi máy kia xóa thì giữ
  const base = Object.fromEntries([...'abcdef'].map((x) => [x, 1])); r = go(bk(), rem({}, ...[...'abcdef'].map((x) => c(x, 1))), base); assert.equal(r.pull.length, 6); assert.ok(!Object.keys(r.del).length); // máy mất dữ liệu không được xóa kho
  // Cả hai cùng đổi: máy A ôn, máy B sửa nghĩa và ôn chiều kia
  const a0 = c('a', T), A = L.rate(a0, 'ev', 3, T + 10), B = { ...L.rate(a0, 've', 1, T + 20), s: [{ p: 'noun', v: 'nghĩa mới', d: '', k: 'q' }], ed: T + 15 };
  r = go(bk(A), rem({}, B), { a: T }); assert.equal(r.cards.a.s[0].v, 'nghĩa mới'); assert.ok(r.cards.a.srs.ev && r.cards.a.srs.ve); assert.equal(r.cards.a.log.length, 2); assert.ok(r.cards.a.up > B.up && r.push && r.pull.includes('a'));
  const r2 = go(bk(B), rem({}, r.cards.a), { a: B.up }); assert.deepEqual([r2.pull, r2.push], [['a'], false]); // máy B nhận bản ghép, không lặp vô hạn
  const und = { ...a0, up: T + 99 }; r = go(bk(und), rem({}, A), { a: A.up }); assert.ok(!r.cards.a.srs.ev); // hoàn tác không bị ghi đè
  const s = L.mergeBooks({ cards: {}, settings: { at: 5, newPerDay: 20, fams: ['a'], best: { m: 9 } } }, { cards: {}, settings: { at: 3, newPerDay: 10, fams: ['b'], best: { m: 4 } } }, {}, N).settings; assert.equal(s.newPerDay, 20); assert.deepEqual(s.fams.sort(), ['a', 'b']); assert.equal(s.best.m, 4);
});
test('cụm từ: nhóm, chọn sẵn, lưu trên thẻ', () => {
  const g = L.phraseGroups('look', { p: [['look at', 'nhìn'], ['look for', 'tìm']], n: [['look book', 'x']], c: [['_r', [['look closely', '', 'Look closely.', 'Nhìn kỹ.']]], ['a_', [['a close look', 'cái nhìn kỹ']]]] });
  assert.deepEqual(g.map((x) => x.t), ['Cụm động từ (phrasal verb)', 'Từ ghép', 'look + trạng từ', 'Tính từ + look']); assert.ok(g.every((x) => x.rows.every((r) => r.length === 4)));
  assert.deepEqual(L.phrasePicks(g, 4).map((x) => x[0]), ['look at', 'look closely', 'a close look', 'look book']); assert.deepEqual(L.phraseGroups('x', null), []); assert.deepEqual(L.phrasePicks([]), []);
  const it = mk('look'); assert.ok(!('c' in L.cleanItem(it))); assert.deepEqual(L.cleanItem({ ...it, c: [] }).c, []); assert.deepEqual(L.cleanItem({ ...it, c: [['look at', 'nhìn'], [' '], 5] }).c, [['look at', 'nhìn', '', '']]);
});
test('luyện cụm từ', async () => {
  const { readFileSync, readdirSync } = await import('node:fs'), dir = new URL('../app/dict/phrases/', import.meta.url), D = new Map(readdirSync(dir).filter((f) => f[0] === 'p').flatMap((f) => JSON.parse(readFileSync(new URL(f, dir)))));
  assert.deepEqual(L.phraseGap('look after', 'look', 'p'), [1, 'p']); assert.deepEqual(L.phraseGap('make a decision', 'decision', 'i'), [0, '']); assert.deepEqual(L.phraseGap('heavy rain', 'rain', 'a_'), [0, 'a']); assert.deepEqual(L.phraseGap('depend on', 'depend', '_p'), [1, 'p']); assert.equal(L.phraseGap('look', 'look'), null);
  const row = (w) => { const groups = L.phraseGroups(w, D.get(w)); return { id: w, w, groups, ph: L.phrasePicks(groups, 12) }; }, ks = new Set(); let total = 0;
  for (const ws of [['look'], ['decision', 'rain', 'money', 'depend', 'give', 'problem', 'improve', 'interested', 'important', 'take'], [...D.keys()].filter((_, i) => i % 9 === 0)]) for (let t = 0; t < 3; t++) {
    const qs = L.phraseDrill(ws.map(row), ws.length > 50 ? 2000 : 20); assert.ok(qs.length >= 5); total += qs.length;
    for (const q of qs) { ks.add(q.k); assert.ok(q.ans && q.m.w); assert.ok(q.m.v || q.m.t, 'phải có gợi ý nghĩa');
      if (q.opts) { assert.equal(q.opts.filter((o) => o === q.ans).length, 1); assert.equal(new Set(q.opts.map(L.norm)).size, q.opts.length); assert.ok(q.opts.length >= 3); }
      if (q.c) { assert.equal(L.norm(q.c[1]), L.norm(q.ans)); const s = q.c.slice(0, 3).join(''); assert.ok(s === q.m.w || s === q.m.e, s); } else assert.ok(q.m.v); } }
  assert.deepEqual([...ks].sort(), ['cfill', 'cmean', 'ctype', 'cwhat']); assert.ok(total > 1000); assert.deepEqual(L.phraseDrill([], 5), []);
});
test('mảnh cụm từ khớp ranh giới, tra được mọi từ', async () => {
  const { readFileSync } = await import('node:fs'), at = (f) => JSON.parse(readFileSync(new URL('../app/dict/phrases/' + f, import.meta.url))), b = at('index.json'); assert.deepEqual(b, ['aa', 'divert', 'luck', 'sexual']);
  b.forEach((lo, i) => { for (const [w] of at(`p0${i}.json`)) assert.ok(w >= lo && (i === b.length - 1 || w < b[i + 1]), w); });
});
test('mạng từ: liên kết và xếp chỗ', async () => {
  const G = await import('../app/graph.js'), it = (w, f, s = []) => ({ id: L.idOf(w), w, f: f.map((x) => [x, 'noun']), s });
  const items = [it('finance', ['financial', 'financially']), it('financial', ['finance', 'financially', 'financier']), it('financially', ['finance', 'financier']), it('terminal', ['term', 'terminate']), it('term', ['terminal', 'terminate']), it('big', [], [{ p: 'adjective', v: 'to lớn; vĩ đại' }]), it('large', [], [{ p: 'adjective', v: 'rộng; to lớn' }]), it('size', [], [{ p: 'noun', v: 'to lớn' }]), it('property', [])];
  const c = G.network(items), has = (w) => c.find((x) => x.nodes.some((n) => n.w === w)); assert.deepEqual(c.map((x) => x.nodes.length), [4, 3, 2, 1, 1]);
  assert.deepEqual(has('finance').nodes.filter((n) => !n.own).map((n) => n.w), ['financier']); assert.equal(has('finance').edges.length, 4); assert.equal(has('terminate').edges.length, 2); assert.equal(has('big').edges[0].t, 's'); assert.equal(G.network(items, { extra: false }).flatMap((x) => x.nodes).length, 9); assert.deepEqual(G.related(items, L.idOf('big')), [L.idOf('large')]); assert.deepEqual(G.network([]), []);
  const cut = G.network([it('a1', ['x1']), it('b1', ['x1'])]); assert.equal(cut.length, 1); assert.equal(cut[0].edges.length, 2); // hai từ nối nhau qua một từ chưa thêm
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, many = Array.from({ length: 400 }, (_, i) => it('w' + i, [...(rnd() < .6 ? ['w' + Math.floor(rnd() * 400)] : []), ...(rnd() < .5 ? ['z' + i, 'y' + i] : [])]));
  for (const W of [300, 1000]) for (const set of [items, many]) { const t = Date.now(), cs = G.network(set), size = new Map(cs.flatMap((x) => x.nodes).map((n) => [n.id, [50 + n.w.length * 9, 40]])), ps = cs.map((x) => G.place(x, size, W)), pk = G.packAll(ps, W), R = [];
    cs.forEach((x, i) => x.nodes.forEach((n) => { const [a, b] = ps[i].pos.get(n.id), [w, h] = size.get(n.id); R.push([pk.at[i][0] + a - w / 2, pk.at[i][1] + b - h / 2, w, h]); }));
    for (const [x, y, w, h] of R) assert.ok(x >= -1 && y >= -1 && x + w <= W + 1 && y + h <= pk.h + 1, `${W}: ${x} ${w}`); let over = 0; for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) if (R[i][0] + R[i][2] > R[j][0] + 1 && R[j][0] + R[j][2] > R[i][0] + 1 && R[i][1] + R[i][3] > R[j][1] + 1 && R[j][1] + R[j][3] > R[i][1] + 1) over++;
    assert.equal(over, 0); console.log('xếp', R.length, 'nút, rộng', W, 'cao', Math.round(pk.h), Date.now() - t, 'ms, cụm lớn nhất', cs[0].nodes.length); }
});
