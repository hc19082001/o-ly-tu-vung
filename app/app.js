import * as L from './lib.js';
import * as D from './dict.js';
import * as S from './store.js';
import * as P from './pics.js';
import * as W from './photos.js';
import * as Y from './sync.js';
import * as G from './graph.js';

const $ = (s, r = document) => r.querySelector(s), main = $('#main'), dlg = $('#dlg');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const POS = { noun: 'danh từ', verb: 'động từ', adjective: 'tính từ', adverb: 'trạng từ', preposition: 'giới từ', conjunction: 'liên từ', pronoun: 'đại từ', interjection: 'thán từ', determiner: 'từ hạn định', phrase: 'cụm từ', idiom: 'thành ngữ', number: 'số từ', 'phrasal verb': 'cụm động từ', abbreviation: 'viết tắt', 'proper noun': 'danh từ riêng', prefix: 'tiền tố', suffix: 'hậu tố' };
const pos = (p) => POS[p] || p;
const list = () => [...S.items.values()];
const SAY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>';
const sayBtn = (w, rec = '', hide = false) => `<button class="say" data-act="say" data-w="${esc(w)}" data-id="${esc(rec)}" aria-label="${hide ? 'Nghe lại' : 'Nghe phát âm ' + esc(w)}">${SAY}</button>`;

/* ---------- Phát âm ---------- */
const AUDIO = 'https://upload.wikimedia.org/wikipedia/commons/';
let player, draftRec = null;
function voice() {
  const lang = S.settings.accent === 'uk' ? 'en-GB' : 'en-US', v = self.speechSynthesis?.getVoices() ?? [], k = (x) => x.lang.replace('_', '-');
  return v.find((x) => k(x) === lang) ?? v.find((x) => k(x).startsWith('en'));
}
async function speak(text) {
  const v = voice();
  if (self.speechSynthesis && (v || !self.claude)) {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text); u.lang = S.settings.accent === 'uk' ? 'en-GB' : 'en-US'; if (v) u.voice = v; u.rate = 0.9;
    speechSynthesis.speak(u); return;
  }
  const t = await self.claude?.use('tts').catch(() => null);
  if (!t) throw 0;
  await t.speak(text, { language: 'en' });
}
function say(w, rec, quiet) {
  const order = S.settings.accent === 'uk' ? [rec?.ak, rec?.au] : [rec?.au, rec?.ak], file = order.find(Boolean);
  const fail = () => { if (!quiet) toast('Thiết bị này chưa có giọng đọc tiếng Anh.'); };
  // claude.ai chặn tải âm thanh từ trang khác nên dùng giọng đọc của máy
  if (!file || self.claude) return speak(w).catch(fail);
  player?.pause(); player = new Audio(AUDIO + file); player.play().catch(() => speak(w).catch(fail));
}

/* ---------- Tiện ích ---------- */
let toastT;
function toast(msg, label, fn) {
  const t = $('#toast'); t.textContent = msg; if (t.showPopover) { t.popover = 'manual'; if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); } // nổi trên cả hộp thoại sửa thẻ
  clearTimeout(toastT);
  if (label) { const b = document.createElement('button'); b.textContent = label; b.onclick = () => { t.textContent = ''; fn(); }; t.append(b); }
  toastT = setTimeout(() => { t.textContent = ''; }, label ? 8000 : 3500);
}
const sensesHtml = (s) => s.map((x) => `<div class="sense"><div class="row"><span class="v">${esc(x.v)}</span>${x.p ? `<span class="tag">${esc(pos(x.p))}</span>` : ''}${x.i ? `<span class="ipa small">${esc(x.i)}</span>` : ''}</div>${x.d ? `<span class="d" lang="en">${esc(x.d)}</span>` : ''}</div>`).join('');
const exHtml = (x) => x.map(([e, v]) => `<div class="ex"><span lang="en">${esc(e)}</span>${v ? `<i>${esc(v)}</i>` : ''}</div>`).join('');
const famHtml = (f) => f.length ? `<div class="col" style="gap:8px"><b>Họ từ</b><div class="chips">${f.map(([w, p]) => `<button data-act="look" data-w="${esc(w)}">${esc(w)} <small>${esc(pos(p))}</small></button>`).join('')}</div></div>` : '';
const ipaHtml = (r) => { const a = r.us, b = r.uk; return a && b && a !== b ? `<span class="ipa">Mỹ ${esc(a)}</span> <span class="ipa">Anh ${esc(b)}</span>` : a || b ? `<span class="ipa">${esc(a || b)}</span>` : ''; };

/* ---------- Hình minh họa ---------- */
// Không ghi nguồn cạnh hình vì từ khóa tìm ảnh làm lộ đáp án; nguồn nằm ở phần sửa thẻ
const picHtml = (ref) => ref ? `<button type="button" class="zoom" data-act="zoom" aria-label="Phóng to hình minh họa"><img class="pic" data-pic="${esc(ref)}" alt="Hình minh họa"></button>` : '';
// Nghĩa, hình, câu ví dụ của một thẻ. Từ nhiều nghĩa: mỗi nghĩa đi cùng hình và câu của nó
function facts(it, nx = 3) {
  const many = it.s.length > 1 && (it.s.some((_, i) => i && L.picOf(it, i)) || it.x.some((e) => e[2]));
  if (!many) return `<div class="withpic"><div class="col">${sensesHtml(it.s)}</div>${picHtml(it.pic)}</div>${exHtml(it.x.slice(0, nx))}`;
  return it.s.map((y, i) => `<div class="withpic multi"><div class="col" style="gap:8px">${sensesHtml([y])}${exHtml(it.x.filter((e) => e[2] === y.k).slice(0, 1))}</div>${picHtml(L.picOf(it, i))}</div>`).join('') + exHtml(it.x.filter((e) => !e[2]).slice(0, 2));
}
// Chọn đang gắn hình cho nghĩa nào. Thông tin hình: o.pics[mã nghĩa] = { pic, by }
function drawTargets() {
  const k = picker, all = k.targets(), box = $('#pic-t', k.el); if (!all.some((x) => x.k === k.t)) k.t = all[0]?.k;
  box.innerHTML = all.length > 1 ? `<span class="soft small">Chọn nghĩa rồi chọn hình cho nghĩa đó:</span><div class="chips" role="group" aria-label="Hình cho nghĩa">${all.map((x, i) => `<button type="button" data-act="pictarget" data-v="${esc(x.k)}" class="${x.k === k.t ? 'on' : ''}" aria-pressed="${x.k === k.t}">${i + 1}. ${esc((x.s.v || x.s.d || 'nghĩa mới').slice(0, 40))}${k.pics[x.k]?.pic ? ' ✓' : ''}</button>`).join('')}</div>` : '';
}
const drawBy = () => { drawTargets();  const el = $('#pic-by', picker.el), by = picker.get() && picker.by(); el.innerHTML = by ? `Nguồn hình đang chọn: <a href="${esc(by[2])}" target="_blank" rel="noopener">${esc(by[0])}, ${esc(by[1])}</a>` : ''; };
let picker = null; // {el, ctx(), get(), set(ref), q, n}
function mountPicker(el, o) {
  const k = picker = { el, q: '', n: 0, ...o, get: () => k.pics[k.t]?.pic ?? '', by: () => k.pics[k.t]?.by, set: (pic, by = null, t = k.t) => { k.pics[t] = { pic, by }; },
    ctx: () => { const a = k.targets(), x = a.find((y) => y.k === k.t) ?? a[0]; return { word: k.word(), senses: x ? [x.s] : [], family: k.family(), later: a.indexOf(x) > 0 }; } };
  el.innerHTML = `<b>Hình minh họa</b><p class="soft small">Bấm vào một hình để gắn vào thẻ, bấm lại để bỏ.</p><div id="pic-t" class="col" style="gap:8px"></div><div class="pics" role="group" aria-label="Hình gợi ý"></div><div class="row"><button type="button" data-act="morepic" hidden>Xem thêm hình</button></div>
    <div class="row"><input class="grow" style="width:auto" id="pic-q" placeholder="Tìm bằng tiếng Anh hoặc dán link ảnh" aria-label="Tìm hình bằng tiếng Anh hoặc dán link ảnh" autocomplete="off" autocapitalize="off" lang="en"><button type="button" data-act="ownpic">Dùng ảnh của bạn</button><input type="file" id="pic-file" accept="image/*" hidden></div><p id="pic-msg" role="status"></p><p class="soft small" id="pic-by"></p>
    <div class="row" id="hints"></div>${self.claude ? '' : '<b>Ảnh trên mạng</b><div class="chips" role="group" aria-label="Kiểu ảnh">' + Object.entries(W.STYLES).map(([k, v]) => `<button type="button" data-act="picstyle" data-v="${k}" class="${k === 'all' ? 'on' : ''}" aria-pressed="${k === 'all'}">${v}</button>`).join('') + '</div><div class="pics photos" role="group" aria-label="Ảnh chụp"></div><div class="row"><button type="button" data-act="morephoto" hidden>Xem thêm ảnh</button></div>'}
    <p class="soft small">${self.claude ? 'Cần ảnh chụp thật' : 'Chưa ưng ý'}: <a id="pic-web" target="_blank" rel="noopener">tìm trên Google Hình ảnh</a>, sao chép ảnh${self.claude ? '' : ' hoặc link ảnh'} rồi dán vào trang này.</p>`;
  loadPics();
}
async function loadPhotos(page = 0) {
  const k = picker, box = k && $('.photos', k.el); if (!box) return;
  const c = k.ctx(), hs = k.q || !c.word ? [] : P.hints(c.word, c.senses), q = k.q || (c.later && c.word ? [c.word, ...hs.slice(0, 2)].join(' ') : c.word), more = $('[data-act=morephoto]', k.el), key = [q, page, k.style, k.t].join('|'); if (!q) return; // từ nghĩa thứ hai trở đi phải kèm từ khóa của nghĩa, nếu không chỉ ra ảnh nghĩa chính
  k.pk = key; k.page = page; more.hidden = true; if (!page) { box.innerHTML = '<p class="soft">Đang tìm ảnh…</p>'; k.photos = []; }
  const sense = c.senses[0]; let r; try { r = await W.search(q, page, c.later ? [] : hs, !sense || sense.p === 'noun', k.style); } catch (e) { if (picker === k && k.pk === key) { if (!page) box.textContent = ''; box.insertAdjacentHTML('beforeend', `<p class="red">${k.photos.length ? 'Chưa tải thêm được ảnh.' : navigator.onLine === false ? 'Bạn đang mất mạng nên chưa tìm được ảnh chụp.' : 'Kho ảnh đang bận hoặc tạm giới hạn lượt tìm. Chờ khoảng một phút.'} <button type="button" class="link" data-act="rephoto">Thử lại</button></p>`); } return; }
  if (picker !== k || k.pk !== key) return;
  if (!page) box.textContent = '';
  const at = k.photos.length; k.photos.push(...r);
  box.insertAdjacentHTML('beforeend', r.map((p, i) => `<button type="button" data-act="photo" data-i="${at + i}" aria-pressed="false" title="${esc(p.title)}"><img src="${esc(p.thumb)}" alt="${esc(p.title)}" loading="lazy" referrerpolicy="no-referrer"></button>`).join(''));
  if (!k.photos.length) box.innerHTML = '<p>Không có ảnh chụp cho từ này. Thử tìm bằng một từ cụ thể hơn.</p>'; else more.hidden = !r.length || page > 8;
}
async function hintChips(k, n, ctx) {
  const h = $('#hints', k.el), base = ctx.word, syn = base ? await P.synonyms(base).catch(() => []) : []; if (picker !== k || k.n !== n) return;
  const t = base ? [...(self.claude ? [] : P.hints(base, ctx.senses ?? []).map((x) => base + ' ' + x)), ...new Set([...(ctx.family ?? []).slice(0, 3), ...syn.slice(0, 3)])].filter((x) => x !== base) : []; h.innerHTML = t.length ? `<span class="soft small">Tìm theo nghĩa và từ gần nghĩa:</span>${t.map((x) => `<button type="button" class="hintq" data-act="hintq" data-q="${esc(x)}" lang="en">${esc(x)}</button>`).join('')}` : '';
}
async function loadPics() {
  drawBy();
  const k = picker, n = ++k.n, box = $('.pics', k.el), ctx = k.ctx();
  $('#pic-web', k.el).href = 'https://www.google.com/search?udm=2&q=' + encodeURIComponent(k.q || ctx.word);
  const base = ctx.word; hintChips(k, n, ctx);
  const lq = (k.q || base) + '|' + k.t; if (k.lastq !== lq) { k.lastq = lq; loadPhotos(); }
  const qk = k.q || base; if (k.wideq !== qk) k.wide = false; const max = k.wide ? 48 : k.q ? 12 : 8;
  let r; try { r = k.q ? await P.find(k.q, max) : ctx.word ? await P.suggest(ctx, max) : []; } catch { if (picker === k && k.n === n) box.innerHTML = '<p class="red">Không tải được kho hình. Kiểm tra mạng rồi thử lại.</p>'; return; }
  if (picker !== k || k.n !== n) return;
  $('[data-act=morepic]', k.el).hidden = k.wide || r.length < max;
  const cur = k.get(), refs = r.map((p) => [p.id, p.label]); if (cur && !refs.some((x) => x[0] === cur)) refs.unshift([cur, 'Hình đang chọn']);
  box.innerHTML = refs.map(([id, label]) => `<button type="button" data-act="pic" data-ref="${esc(id)}" aria-pressed="${id === cur}" title="${esc(label)}"><img data-pic="${esc(id)}" alt="${esc(label)}"></button>`).join('') || '<p>Chưa có hình phù hợp. Thử tìm bằng một từ gần nghĩa, hoặc dùng ảnh của bạn.</p>';
  P.fill(box);
}
async function linkPic(u) {
  const k = picker, t = k.t, msg = $('#pic-msg', k.el), inp = $('#pic-q', k.el), typed = inp.value; k.n++;
  if (self.claude && !u.startsWith('data:')) { msg.textContent = 'Trang này không tải được ảnh từ link. Hãy sao chép chính bức ảnh (chuột phải, Sao chép hình ảnh) rồi dán vào đây.'; return; }
  msg.textContent = 'Đang tải ảnh từ link…';
  try {
    const d = await P.fromLink(u); if (picker !== k || inp.value !== typed) return;
    k.set(d, null, t); k.q = inp.value = ''; await loadPics(); if (picker !== k) return;
    msg.textContent = d.startsWith('https:') ? 'Đã gắn ảnh vào thẻ. Trang gốc không cho lưu bản sao, nên ảnh chỉ hiện khi có mạng và link còn hoạt động.' : 'Đã gắn ảnh vào thẻ.';
  } catch { if (picker === k && inp.value === typed) msg.textContent = 'Không mở được ảnh từ link này. Có thể đây là link trang web, không phải link ảnh. Hãy sao chép chính bức ảnh rồi dán vào đây.'; }
}
async function ownPic(file) {
  const k = picker, t = k?.t; if (!k || !file) return;
  try { const d = await P.shrink(file); if (picker !== k) return; k.set(d, null, t); loadPics(); toast('Đã gắn ảnh của bạn.'); } catch { toast('Không đọc được ảnh này. Hãy dùng ảnh JPG hoặc PNG.'); }
}

/* ---------- Ôn tập ---------- */
let study = null; // {only, cur:{id,dir}, q, shown, typed, verdict, put, done, undo}; q: dạng câu, null là flashcard
const REVIEW = { card: ['Flashcard', 'Lật thẻ rồi tự đánh giá.'], mix: ['Xáo trộn', 'Mỗi thẻ một cách ôn ngẫu nhiên, theo độ khó bạn chọn.'], pick: ['Trắc nghiệm', 'Chọn đáp án đúng trong bốn đáp án.'], type: ['Gõ từ', 'Xem nghĩa rồi gõ từ tiếng Anh.'], listen: ['Nghe', 'Nghe phát âm rồi gõ lại từ.'], cloze: ['Điền câu', 'Điền từ còn thiếu vào câu ví dụ.'], spell: ['Xếp chữ', 'Xếp các chữ cái thành từ.'] };
const RLEVEL = { auto: ['Tự động', 'từ càng nhớ lâu thì câu càng khó'], easy: ['Dễ', 'flashcard, trắc nghiệm, nghe và chọn'], mid: ['Vừa', 'flashcard, trắc nghiệm, xếp chữ, điền câu'], hard: ['Khó', 'flashcard, gõ từ, nghe và gõ, điền câu'] };
const reviewOf = () => REVIEW[S.settings.review] ? S.settings.review : 'card', rlevelOf = () => RLEVEL[S.settings.rlevel] ? S.settings.rlevel : 'auto';
const reviewPick = () => `<div class="col" style="gap:8px"><b>Cách ôn</b><div class="chips" role="group" aria-label="Cách ôn">${Object.entries(REVIEW).map(([k, v]) => chip('review', k, k === reviewOf(), v[0])).join('')}</div><p class="soft">${REVIEW[reviewOf()][1]}${reviewOf() === 'card' ? '' : ' Từ mới vẫn học bằng flashcard trước.'}</p></div>${reviewOf() === 'mix' ? `<div class="col" style="gap:8px"><b>Độ khó</b><div class="chips" role="group" aria-label="Độ khó">${Object.entries(RLEVEL).map(([k, v]) => chip('rlevel', k, k === rlevelOf(), v[0])).join('')}</div><p class="soft">${RLEVEL[rlevelOf()][0]}: ${RLEVEL[rlevelOf()][1]}.</p></div>` : ''}`;
const setCard = (cur) => Object.assign(study, { cur, shown: false, typed: '', verdict: '', pick: null, put: [], q: cur ? L.reviewAsk(reviewOf(), rlevelOf(), S.items.get(cur.id), cur.dir, list()) : null });
const nextCard = () => {
  if (study.only) { study.only = study.only.filter((id) => S.items.get(id)?.flag); return study.only.length ? { id: study.only[0], dir: 'ev' } : null; }
  return L.queue(list(), S.settings, Date.now()).next;
};
function begin(only) { study = { only, done: 0 }; advance(); }
function advance() {
  const n = nextCard(); setCard(n);
  render(); if (!n) return;
  const it = S.items.get(n.id), q = study.q;
  if (q) {
    const ear = q.k === 'listen' || q.k === 'hear';
    if (ear || (S.settings.autoplay && q.k === 'pick' && q.dir === 'ev')) say(it.w, it, !ear);
    ($('#ans') ?? main).focus({ preventScroll: true }); window.scrollTo(0, 0);
  } else if (n.dir === 'ev') { if (S.settings.autoplay) say(it.w, it, true); main.focus({ preventScroll: true }); } else $('#typed')?.focus();
}
function show() {
  const it = S.items.get(study.cur.id);
  if (study.cur.dir === 've') { study.typed = $('#typed')?.value ?? ''; study.verdict = study.typed.trim() ? L.check(study.typed, it.w) : 'blank'; if (S.settings.autoplay) say(it.w, it, true); }
  study.shown = true; render(); $('.rates .hint')?.focus({ preventScroll: true }); window.scrollTo(0, 0);
}
function grade(g) {
  const { id, dir } = study.cur, it = S.items.get(id);
  study.undo = structuredClone(it); study.done++;
  S.save(L.rate(it, dir, g, Date.now(), S.settings)); advance();
}
function undo() {
  const old = study.undo; if (!old) return;
  const dir = study.undoDir ?? L.DIRS.find((d) => JSON.stringify(S.items.get(old.id)?.srs[d]) !== JSON.stringify(old.srs[d])) ?? 'ev';
  S.save({ ...old, up: Date.now() }); study.undo = null; study.done--;
  setCard({ id: old.id, dir }); render();
}
/* ---------- Cụm từ đi kèm: cụm động từ, thành ngữ, collocation ---------- */
const phrMemo = new Map(); // từ → nhóm cụm từ; lỗi mạng thì không nhớ để lần sau tra lại
async function phrOf(w) { const k = w.toLowerCase(); if (!phrMemo.has(k)) phrMemo.set(k, L.phraseGroups(w, await D.phrases(w))); return phrMemo.get(k); }
const phrText = ([c, v, e, t]) => `<span><b lang="en">${esc(c)}</b>${v ? ` <span>${esc(v)}</span>` : ''}</span>${e ? `<span class="ex"><span lang="en">${esc(e)}</span>${t ? `<i>${esc(t)}</i>` : ''}</span>` : ''}`;
const phrStudy = (a) => a.length ? `<b>Cụm từ hay gặp</b><ul class="fam">${a.map((x) => `<li class="phr">${sayBtn(x[0])}<div>${phrText(x)}</div></li>`).join('')}</ul>` : '';
const phrSlot = (it) => `<div class="col phrs" style="gap:6px" data-phr="${esc(it.id)}">${phrStudy(it.c ?? (phrMemo.has(it.w.toLowerCase()) ? L.phrasePicks(phrMemo.get(it.w.toLowerCase())) : []))}</div>`;
async function phrFill(it) { // thẻ cũ chưa chọn cụm nào: lấy sẵn vài cụm từ từ điển
  if (it.c || phrMemo.has(it.w.toLowerCase())) return; const g = await phrOf(it.w).catch(() => null);
  const box = g && [...document.querySelectorAll('[data-phr]')].find((x) => x.dataset.phr === it.id); if (box) box.innerHTML = phrStudy(L.phrasePicks(g));
}
// Khi thêm từ: add.ph = nhóm cụm từ, add.pc = các cụm đang chọn
async function phrLoad(mine) {
  mine.pe = false; try { mine.ph = await phrOf(mine.rec.w); mine.pc ??= new Map(L.phrasePicks(mine.ph).map((x) => [x[0], x])); } catch { mine.pe = true; }
  if (add === mine && $('#phr')) $('#phr').innerHTML = phrPick();
}
function phrPick() {
  if (add.pe) return '<p class="soft">Chưa tải được cụm từ. <button class="link" data-act="phretry">Thử lại</button></p>'; if (!add.ph) return '<p class="soft">Đang tìm cụm từ…</p>'; if (!add.ph.length) return '';
  const have = !!S.items.get(L.idOf(add.rec.w)), all = add.pall ?? new Set();
  return `<div><b>Cụm từ nên học</b>${have ? '' : '<p class="soft">Cụm được chọn sẽ hiện trên thẻ khi ôn, tối đa 12 cụm.</p>'}</div>${add.ph.map((g, i) => { const n = all.has(i) ? g.rows.length : 3; return `<div class="col" style="gap:8px"><p class="soft"><b>${esc(g.t)}</b></p>${g.rows.slice(0, n).map((x) => `<div class="phrow"><label class="pick">${have ? '' : `<input type="checkbox" name="phr" value="${esc(x[0])}" ${add.pc.has(x[0]) ? 'checked' : ''}>`}<span>${phrText(x)}</span></label>${g.dict ? `<button data-act="look" data-w="${esc(x[0])}" aria-label="Tra ${esc(x[0])}">Tra</button>` : ''}</div>`).join('')}${g.rows.length > n ? `<div><button data-act="phrall" data-i="${i}">Xem thêm ${g.rows.length - n} cụm</button></div>` : ''}</div>`; }).join('')}`;
}
const withPhr = (it) => add.pc ? { ...it, c: [...add.pc.values()] } : it;
const famKey = (w, p) => w + '|' + p, famMemo = new Map(); // nghĩa của họ từ, tra lúc ôn nên thẻ cũ cũng có
const famLine = ([w, p]) => { const m = famMemo.get(famKey(w, p)); return `<b lang="en">${esc(w)}</b>${m?.p || p ? ` <span class="tag">${esc(pos(m?.p || p))}</span>` : ''} <span class="${m?.v ? '' : 'soft'}">${m ? esc(m.v || 'chưa có nghĩa trong từ điển') : '…'}</span>`; };
const famStudy = (f) => f.length ? `<div class="col" style="gap:4px"><b>Họ từ</b><ul class="fam">${f.map((x) => `<li data-fam="${esc(famKey(...x))}">${famLine(x)}</li>`).join('')}</ul></div>` : '';
async function famFill(f) {
  await Promise.all(f.map(async ([w, p]) => {
    const key = famKey(w, p); if (famMemo.has(key)) return; let failed = false;
    try { famMemo.set(key, L.famMeaning((await D.lookup(w))?.rec, p)); } catch { failed = true; }
    document.querySelectorAll('[data-fam]').forEach((li) => { if (li.dataset.fam !== key) return; if (failed) li.lastElementChild.textContent = 'chưa tải được nghĩa'; else li.innerHTML = famLine([w, p]); });
  }));
}
function studyView() {
  const { cur } = study, it = cur && S.items.get(cur.id);
  if (!it) {
    const flagged = study.only;
    return `<section class="sheet hero"><h1>${study.done ? 'Xong lượt ôn này' : 'Hết thẻ cần ôn'}</h1><p>${study.done ? `Bạn đã trả lời ${study.done} thẻ.` : ''} ${flagged ? '' : 'Thẻ tiếp theo sẽ tự hiện khi đến hạn.'}</p><div class="row"><button class="main" data-act="endstudy">Về trang ôn tập</button><a class="btn" href="#game">Luyện tập</a>${study.undo ? '<button data-act="undo">Hoàn tác thẻ vừa rồi</button>' : ''}</div></section>`;
  }
  phrFill(it); famFill(it.f); // tra từ lúc còn ở mặt trước để lật thẻ là có ngay
  const left = study.only ? study.only.length : L.queue(list(), S.settings, Date.now()).total, ve = cur.dir === 've', c = it.srs[cur.dir];
  const kind = !c ? 'Từ mới' : c.state === 2 ? 'Ôn lại' : 'Đang học';
  let body;
  if (!study.shown && study.q) body = askView(study, study.q, it);
  else if (!study.shown) body = ve
    ? `<div class="col">${it.s.map((s) => `<div class="sense"><div class="row"><span class="v">${esc(s.v || L.mask(s.d, it.w))}</span>${s.p ? `<span class="tag">${esc(pos(s.p))}</span>` : ''}</div>${s.v && s.d ? `<span class="d" lang="en">${esc(L.mask(s.d, it.w))}</span>` : ''}</div>`).join('')}</div>
      ${it.s.some((_, i) => i && L.picOf(it, i)) ? `<div class="picrow">${it.s.map((_, i) => picHtml(L.picOf(it, i))).join('')}</div>` : picHtml(it.pic)}<form class="foot col" data-form="answer"><label for="typed">Gõ từ tiếng Anh</label><input id="typed" autocomplete="off" autocapitalize="off" spellcheck="false" lang="en"><button class="main">Kiểm tra</button></form>`
    : `<div class="col" style="margin:auto 0"><div class="word" lang="en">${esc(it.w)}</div><div class="row">${sayBtn(it.w, it.id)}${ipaHtml(it)}</div></div><div class="foot"><button class="main" style="width:100%" data-act="show">Xem nghĩa</button></div>`;
  else {
    const p = L.preview(it, cur.dir, Date.now(), S.settings), hint = !study.verdict || study.verdict === 'right' ? 3 : study.verdict === 'near' && !ve ? 2 : 1, did = { pick: 'chọn', hear: 'chọn', spell: 'xếp' }[study.q?.k] ?? 'gõ';
    const say1 = { right: 'Đúng rồi', near: `Gần đúng, bạn gõ “${esc(study.typed.trim())}”`, wrong: `Chưa đúng, bạn ${did} “${esc(study.typed.trim())}”`, blank: 'Đáp án' }[study.verdict];
    body = `${say1 ? `<p class="verdict ${study.verdict === 'right' ? '' : 'red'}">${say1}</p>` : ''}<div class="word" lang="en">${esc(it.w)}</div><div class="row">${sayBtn(it.w, it.id)}${ipaHtml(it)}</div>
      ${facts(it)}${it.note ? `<p>${esc(it.note)}</p>` : ''}${phrSlot(it)}${famStudy(it.f)}
      <div class="foot rates">${['Quên', 'Khó', 'Được', 'Dễ'].map((t, i) => `<button class="r${i + 1} ${hint === i + 1 ? 'hint' : ''}" data-act="grade" data-g="${i + 1}">${t}<small>${p[i]}</small></button>`).join('')}</div>`;
  }
  return `<div class="col" style="max-width:760px;margin:auto"><div class="row desk"><span>${kind}, ${study.q ? { ...Object.fromEntries(Object.entries(REVIEW).map(([k, v]) => [k, v[0].toLowerCase()])), hear: 'nghe và chọn' }[study.q.k] : ve ? 'Việt → Anh' : 'Anh → Việt'}</span><span class="soft" style="margin-left:auto">Còn ${left} thẻ</span></div><div class="prog"><i style="width:${100 * study.done / (study.done + left)}%"></i></div>
    <section class="sheet card" data-q="${esc(it.id)}">${body}</section><div class="row">${study.undo ? '<button data-act="undo">Hoàn tác</button>' : ''}<button data-act="edit" data-id="${esc(it.id)}">Sửa thẻ</button><button data-act="endstudy">Dừng ôn</button></div></div>`;
}
const SEED = ['resilient', 'decide', 'environment', 'achieve', 'give up'];
function home() {
  const all = list(), q = L.queue(all, S.settings, Date.now()), flag = all.filter((i) => i.flag);
  if (!all.length) return `<section class="sheet hero"><h1>Trang đầu của sổ từ</h1><p>Gõ một từ tiếng Anh. Nghĩa, phiên âm, họ từ và câu ví dụ sẽ được điền sẵn.</p><form class="row" data-form="quick"><input class="grow" style="width:auto" id="quick" aria-label="Từ tiếng Anh" placeholder="Ví dụ: resilient" autocomplete="off" autocapitalize="off" lang="en"><button class="main">Tra từ</button></form><div class="chips">${SEED.map((w) => `<button data-act="look" data-w="${w}" lang="en">${w}</button>`).join('')}</div><p>Chưa biết học từ nào? <a href="#game">Chọn từ theo trình độ</a></p></section>`;
  const upcoming = all.flatMap((i) => L.DIRS.filter((d) => d === 'ev' || S.settings.reverse).map((d) => i.srs[d]?.due)).filter((t) => t > Date.now()).sort((a, b) => a - b)[0];
  const known = all.filter((i) => i.srs.ev?.state === 2 && i.srs.ev.stability >= 21).length;
  return `<div class="two"><section class="sheet hero">${q.total
    ? `<h1>Thẻ cần ôn hôm nay</h1><div class="big">${q.total}</div><div class="counts"><span><b>${q.review.length}</b>đến hạn</span><span><b>${q.learn.length + q.later.length}</b>đang học</span><span><b>${q.fresh.length}</b>mới</span></div>${reviewPick()}<div><button class="main" data-act="study">Bắt đầu ôn</button></div>`
    : `<h1>Hôm nay đã ôn xong</h1><p>${upcoming ? `Thẻ tiếp theo đến hạn sau ${L.span(upcoming - Date.now())}.` : 'Thêm từ mới để tiếp tục.'}</p><div class="row"><a class="btn main" href="#them-tu">Thêm từ mới</a><a class="btn" href="#game">Luyện tập</a></div>`}</section>
  <div class="col"><form class="plain col" data-form="quick"><label for="quick">Thêm từ mới</label><input id="quick" placeholder="Gõ từ tiếng Anh" autocomplete="off" autocapitalize="off" lang="en"><button class="main">Tra từ</button></form>
  ${flag.length ? `<div class="plain col"><h2>${flag.length} từ bạn vừa sai khi luyện tập</h2><p class="soft" lang="en">${esc(flag.slice(0, 6).map((i) => i.w).join(', '))}${flag.length > 6 ? '…' : ''}</p><button data-act="studyflag">Ôn lại các từ này</button></div>` : ''}
  <div class="desk counts" style="padding:6px 4px"><span><b>${all.length}</b><span class="soft">từ trong sổ</span></span><span><b>${known}</b><span class="soft">từ đã nhớ lâu</span></span></div></div></div>`;
}

/* ---------- Thêm từ ---------- */
let add = { q: '', rec: null, from: '', sug: null, busy: false, err: '' };
async function look(q) {
  q = q.trim(); if (!q) return;
  add = { q, busy: true }; $('#toast').textContent = ''; if (location.hash !== '#them-tu') location.hash = '#them-tu'; else render();
  const mine = add;
  try {
    const r = await D.lookup(q); if (add !== mine) return;
    if (r) Object.assign(add, { rec: r.rec, from: r.from }); else add.sug = L.spelling(q, await D.words());
  } catch { add.err = 'Không tải được từ điển. Kiểm tra mạng rồi thử lại.'; }
  if (add !== mine) return;
  add.busy = false; draftRec = add.rec; if (add.rec) phrLoad(add); if (route() === 'them-tu') render(); window.scrollTo({ top: 0 });
}
// pics: hình đã chọn theo số thứ tự nghĩa trong từ điển
const fromRec = (r, idx, pics = add.pics ?? {}) => {
  const s = idx.map((i, n) => ({ ...r.s[i], k: L.keyOf(r.s[i]), ...(n ? pics[i] : {}) })), x = [...s.flatMap((y) => (y.x ?? []).map((e) => [e[0], e[1], y.k])), ...(r.x ?? [])].filter((e, i, a) => a.findIndex((o) => o[0] === e[0]) === i).slice(0, Math.min(12, Math.max(6, s.length + 2)));
  return L.cleanItem({ ...r, s, x, srs: {}, intro: {}, note: '', pic: pics[idx[0]]?.pic ?? '', by: pics[idx[0]]?.by ?? null, at: Date.now(), up: Date.now() });
};
const picked = () => [...main.querySelectorAll('[name=sense]:checked')].map((c) => +c.value);
function addView() {
  const r = add.rec, have = r && S.items.get(L.idOf(r.w));
  let out = '';
  if (add.busy) out = '<p class="wait">Đang tra từ điển…</p>';
  else if (add.err) out = `<div class="plain col"><p class="red">${esc(add.err)}</p><div><button data-act="look" data-w="${esc(add.q)}">Thử lại</button></div></div>`;
  else if (add.sug) out = `<section class="sheet col"><h2>Không tìm thấy “${esc(add.q)}”</h2>${add.sug.length ? `<p>Có phải bạn muốn tìm:</p><div class="chips">${add.sug.map((w) => `<button data-act="look" data-w="${esc(w)}" lang="en">${esc(w)}</button>`).join('')}</div>` : ''}<div><button data-act="manual">Tự điền thẻ cho từ này</button></div></section>`;
  else if (r) out = `<section class="sheet col">${add.from ? `<p class="soft">“${esc(add.from)}” là một dạng của từ:</p>` : ''}
    <div class="word" lang="en">${esc(r.w)}</div><div class="row">${sayBtn(r.w, '*')}${ipaHtml(r)}${r.l ? `<span class="tag">Trình độ ${esc(r.l)}</span>` : ''}</div>
    ${have ? `<p><b>Từ này đã có trong sổ.</b></p><div><button class="main" data-act="edit" data-id="${esc(have.id)}">Mở thẻ</button></div>` : '<p>Chọn nghĩa bạn muốn học, nên chọn một đến ba nghĩa. Mỗi nghĩa có thể gắn một hình riêng ở phần bên dưới.</p>'}
    <div class="col" style="gap:10px">${r.s.map((s, i) => `<label class="pick">${have ? '' : `<input type="checkbox" name="sense" value="${i}" ${i ? '' : 'checked'}>`}<span>${sensesHtml([s])}${exHtml((s.x ?? []).slice(0, 2))}</span></label>`).join('')}</div>
    ${have ? '' : '<div class="col" id="pics" style="gap:8px"></div>'}<div class="col" id="phr" style="gap:14px">${phrPick()}</div>
    ${r.x?.length ? `<div class="col" style="gap:8px"><b>Câu ví dụ khác</b>${exHtml(r.x)}</div>` : ''}${famHtml(r.f ?? [])}
    ${r.s.some((s) => s.ai) ? '<p class="soft small">Nghĩa và câu ví dụ trong các ô chọn do AI soạn sẵn trong bộ từ điển mở EVE, có thể có chỗ chưa chuẩn.</p>' : ''}
    ${have ? '' : '<div class="row"><button class="main" data-act="save">Lưu vào sổ từ</button><button data-act="presave">Sửa trước khi lưu</button></div>'}</section>`;
  return `<div class="col" style="max-width:820px;margin:auto"><h1 class="desk">Thêm từ</h1><div class="search"><form data-form="look"><input id="q" value="${esc(add.q)}" placeholder="Gõ từ tiếng Anh" aria-label="Từ tiếng Anh" autocomplete="off" autocapitalize="off" spellcheck="false" lang="en"><button class="main">Tra từ</button></form><div class="sug" id="sug"></div></div>${out || '<p class="desk"><span class="soft">Từ điển có hơn 83.000 từ và cụm từ. Gõ dạng nào cũng được: went, children, studying.</span></p>'}</div>`;
}
function store(it) {
  S.save(it); add = { q: '' }; draftRec = null;
  toast(`Đã thêm “${it.w}”.`, 'Hoàn tác', () => { S.remove(it.id); render(); });
  render(); $('#q')?.focus();
}

/* ---------- Sửa thẻ ---------- */
let draft = null; // {it, isNew}
const newKey = () => 'n' + Math.random().toString(36).slice(2, 10);
const rowS = (s = {}) => `<div class="edit" data-row="s" data-k="${esc(s.k || newKey())}" data-g="${esc(s.g ?? '')}" data-i="${esc(s.i ?? '')}"><select aria-label="Từ loại">${[...new Set(['', ...Object.keys(POS), s.p ?? ''])].map((p) => `<option value="${esc(p)}" ${p === (s.p ?? '') ? 'selected' : ''}>${esc(pos(p) || 'Từ loại')}</option>`).join('')}</select><input class="v2" aria-label="Nghĩa tiếng Việt" placeholder="Nghĩa tiếng Việt" value="${esc(s.v ?? '')}"><button data-act="delrow">Xóa</button><textarea rows="2" aria-label="Nghĩa tiếng Anh" placeholder="Nghĩa tiếng Anh" lang="en">${esc(s.d ?? '')}</textarea></div>`;
const rowX = (x = ['', '']) => `<div class="edit two2" data-row="x" data-k="${esc(x[2] ?? '')}"><textarea style="grid-column:auto" rows="2" aria-label="Câu tiếng Anh" placeholder="Câu tiếng Anh" lang="en">${esc(x[0])}</textarea><textarea style="grid-column:auto" rows="2" aria-label="Bản dịch" placeholder="Bản dịch">${esc(x[1])}</textarea><button data-act="delrow">Xóa</button></div>`;
const rowC = (x = ['', '', '', '']) => `<div class="edit two2" data-row="c" data-x="${esc(JSON.stringify([x[2] ?? '', x[3] ?? '']))}"><textarea style="grid-column:auto" rows="1" aria-label="Cụm từ" placeholder="Cụm từ tiếng Anh" lang="en">${esc(x[0])}</textarea><textarea style="grid-column:auto" rows="1" aria-label="Nghĩa của cụm" placeholder="${esc(x[3] ? 'Nghĩa (đã có câu dịch)' : 'Nghĩa tiếng Việt')}">${esc(x[1])}</textarea><button data-act="delrow">Xóa</button></div>`;
function openEdit(it, isNew) {
  draft = { it, isNew };
  dlg.innerHTML = `<form class="col" data-form="edit"><h2>${isNew ? 'Thẻ mới' : 'Sửa thẻ'}</h2>
    <div class="row"><div class="field grow"><label for="e-w">Từ</label><input id="e-w" value="${esc(it.w)}" ${isNew ? '' : 'readonly'} lang="en"></div><div class="field grow"><label for="e-us">Phiên âm Mỹ</label><input id="e-us" value="${esc(it.us)}"></div><div class="field grow"><label for="e-uk">Phiên âm Anh</label><input id="e-uk" value="${esc(it.uk)}"></div></div>
    <b>Nghĩa</b><div class="col" id="e-s">${(it.s.length ? it.s : [{}]).map(rowS).join('')}</div><div><button type="button" data-act="adds">Tự nhập nghĩa</button></div><div class="col tips" id="t-s"></div>
    <div class="col" id="e-pics" style="gap:8px"></div>
    <b>Câu ví dụ</b><div class="col" id="e-x">${it.x.map(rowX).join('')}</div><div><button type="button" data-act="addx">Tự nhập câu</button></div><div class="col tips" id="t-x"></div>
    <b>Cụm từ đi kèm</b><div class="col" id="e-c">${(it.c ?? []).map(rowC).join('')}</div><div><button type="button" data-act="addc">Tự nhập cụm từ</button></div><div class="col tips" id="t-c"></div>
    <div class="field"><label for="e-f">Họ từ, cách nhau bằng dấu phẩy</label><input id="e-f" value="${esc(it.f.map((f) => f[0]).join(', '))}" lang="en"></div><div class="col tips" id="t-f"></div>
    <div class="field"><label for="e-n">Ghi chú</label><textarea id="e-n" rows="2">${esc(it.note)}</textarea></div>
    <p class="red" id="e-err" role="alert"></p>
    <div class="row"><button class="main">Lưu thẻ</button><button type="button" data-act="close">Đóng</button>${isNew ? '' : '<button type="button" class="danger" style="margin-left:auto" data-act="delete">Xóa từ</button>'}</div></form>`;
  dlg.querySelectorAll('[data-act=delrow]').forEach((b) => { b.type = 'button'; });
  if (!dlg.open) dlg.showModal();
  draft.pics = Object.fromEntries(it.s.map((s, i) => [s.k, i ? { pic: s.pic ?? '', by: s.by ?? null } : { pic: it.pic, by: it.by }]));
  mountPicker($('#e-pics'), { pics: draft.pics, word: () => $('#e-w').value.trim(), family: readF, targets: () => { const a = readS(); return (a.length ? a : [{ k: $('[data-row=s]', dlg)?.dataset.k ?? 'x', v: '', d: '' }]).map((s) => ({ k: s.k, s })); } });
  loadTips();
}
const readS = () => [...dlg.querySelectorAll('[data-row=s]')].map((r) => ({ p: $('select', r).value, v: $('input', r).value.trim(), d: $('textarea', r).value.trim(), g: r.dataset.g, i: r.dataset.i, k: r.dataset.k })).filter((x) => x.v || x.d);
const readX = () => [...dlg.querySelectorAll('[data-row=x]')].map((r) => [...[...r.querySelectorAll('textarea')].map((t) => t.value.trim()), r.dataset.k]).filter((e) => e[0]);
const readC = () => [...dlg.querySelectorAll('[data-row=c]')].map((r) => [...[...r.querySelectorAll('textarea')].map((t) => t.value.trim()), ...JSON.parse(r.dataset.x)]).filter((e) => e[0]);
const readF = () => $('#e-f').value.split(',').map((t) => t.trim()).filter(Boolean);
// Gợi ý từ từ điển ngay trong lúc sửa: nghĩa, câu ví dụ, họ từ chưa có trên thẻ
async function loadTips() {
  const d = draft, w = $('#e-w').value.trim(); d.rec = null; d.tip = w ? 'wait' : ''; drawTips();
  let r = null, bad = ''; try { r = w ? await D.lookup(w) : null; } catch { bad = 'err'; }
  if (draft !== d || $('#e-w')?.value.trim() !== w) return;
  d.rec = r && !r.from ? r.rec : null; d.tip = bad; drawTips();
  const g = d.rec && await phrOf(d.rec.w).catch(() => null); if (!g || draft !== d || !dlg.open || $('#e-w')?.value.trim() !== w) return;
  if (!d.it.c && !d.ph && !readC().length) L.phrasePicks(g).forEach((x) => addRow('#e-c', rowC(x))); // thẻ cũ: điền sẵn các cụm đang hiện khi ôn
  d.ph = g.flatMap((y) => y.rows.map((x) => [x, y.t])); drawTips();
}
const same = (a, b) => a.toLowerCase().trim() === b.toLowerCase().trim();
function drawTips() {
  const { rec: r, tip, all } = draft, s = readS(), x = readX(), f = readF().map((y) => y.toLowerCase());
  $('#t-s').innerHTML = tip === 'wait' ? '<p class="soft">Đang tìm gợi ý…</p>' : tip ? '<p class="red">Chưa tải được gợi ý từ từ điển. <button type="button" class="link" data-act="retip">Thử lại</button></p>' : '';
  $('#t-x').textContent = $('#t-f').textContent = $('#t-c').textContent = ''; if (!r) return;
  const box = (id, title, rows, n) => { if (rows.length) $('#' + id).innerHTML = `<p class="soft"><b>${title}</b></p>${(all?.[id] ? rows : rows.slice(0, n)).join('')}${!all?.[id] && rows.length > n ? `<div><button type="button" data-act="alltips" data-v="${id}">Xem thêm ${rows.length - n} gợi ý</button></div>` : ''}`; };
  const row = (act, i, html, name) => `<div class="tip"><div>${html}</div><button type="button" data-act="${act}" data-i="${i}" aria-label="Thêm ${esc(name)}">Thêm</button></div>`;
  box('t-s', 'Nghĩa khác trong từ điển', r.s.flatMap((y, i) => s.some((o) => o.p === y.p && (y.v ? same(o.v, y.v) : same(o.d, y.d ?? ''))) ? [] : [row('tips', i, sensesHtml([y]) + exHtml((y.x ?? []).slice(0, 1)), 'nghĩa ' + (y.v || y.d))]), 3);
  draft.ex = [...r.s.flatMap((y) => { const k = s.find((o) => o.p === y.p && same(o.v, y.v))?.k ?? ''; return (y.x ?? []).map((e) => [e[0], e[1], k]); }), ...(r.x ?? [])].filter((e, i, a) => a.findIndex((o) => o[0] === e[0]) === i);
  box('t-x', 'Câu ví dụ khác trong từ điển', draft.ex.flatMap((e, i) => x.some((o) => same(o[0], e[0])) ? [] : [row('tipx', i, exHtml([e]), 'câu ' + e[0])]), 3);
  { const c = readC(); box('t-c', 'Cụm từ khác trong từ điển', (draft.ph ?? []).flatMap(([y, t], i) => c.some((o) => same(o[0], y[0])) ? [] : [row('tipc', i, `<span class="soft small">${esc(t)}</span>` + phrText(y), 'cụm ' + y[0])]), 4); }
  const fam = (r.f ?? []).filter(([w]) => !f.includes(w.toLowerCase()));
  $('#t-f').innerHTML = fam.length ? `<p class="soft"><b>Bấm để thêm vào họ từ</b></p><div class="chips">${fam.map(([w, p]) => `<button type="button" data-act="tipf" data-w="${esc(w)}" lang="en">${esc(w)} <small lang="vi">${esc(pos(p))}</small></button>`).join('')}</div>` : '';
}
const addRow = (id, html) => { const el = $(id); el.insertAdjacentHTML('beforeend', html); el.lastElementChild.querySelector('[data-act]').type = 'button'; };
const roomFor = (k, what) => { [...dlg.querySelectorAll(`[data-row=${k}]`)].forEach((r) => { if ([...r.querySelectorAll('input,textarea')].every((t) => !t.value.trim())) r.remove(); }); const ok = dlg.querySelectorAll(`[data-row=${k}]`).length < 12; if (!ok) toast(`Mỗi thẻ chứa tối đa 12 ${what}.`); return ok; };
function saveEdit() {
  const { it, isNew } = draft, err = (m) => { $('#e-err').textContent = m; };
  const now = S.items.get(it.id) ?? it, w = $('#e-w').value.trim();
  const s = readS(), x = readX();
  if (!w) return err('Hãy nhập từ tiếng Anh.');
  if (!s.some((y) => y.v)) return err('Cần ít nhất một nghĩa tiếng Việt.');
  s.sort((a, b) => !a.v - !b.v);
  const f = readF().map((t) => [t, (it.f.find((o) => o[0] === t) ?? draft.rec?.f?.find((o) => o[0] === t))?.[1] ?? '']);
  const pics = draft.pics, top = pics[s[0].k] ?? pics.x;
  const out = L.cleanItem({ ...(isNew ? it : now), w, us: $('#e-us').value.trim(), uk: $('#e-uk').value.trim(), s: s.map((y, i) => i ? { ...y, ...pics[y.k] } : y), x, f, ...(it.c || draft.ph || readC().length ? { c: readC() } : {}), note: $('#e-n').value.trim(), pic: top?.pic ?? '', by: top?.by ?? null, up: Date.now() });
  if (isNew && S.items.has(out.id)) return err('Từ này đã có trong sổ.');
  dlg.close(); if (isNew) return store(out);
  S.save({ ...out, id: it.id, ed: Date.now() }); toast('Đã lưu thẻ.'); render();
}

/* ---------- Sổ từ ---------- */
let find = '', sort = 'new', shown = 100;
const status = (i) => { const c = i.srs.ev; if (!c) return 'Chưa học'; if (c.state !== 2) return 'Đang học'; const d = c.due - Date.now(); return c.due < L.endOfDay(Date.now()) ? 'Đến hạn' : 'Sau ' + L.span(d); };
const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
function rows() {
  const k = plain(find), by = { new: (a, b) => b.at - a.at, az: (a, b) => a.w.localeCompare(b.w), due: (a, b) => (a.srs.ev?.due ?? Infinity) - (b.srs.ev?.due ?? Infinity) || 0, hard: (a, b) => (b.srs.ev?.lapses ?? 0) + (b.srs.ve?.lapses ?? 0) - (a.srs.ev?.lapses ?? 0) - (a.srs.ve?.lapses ?? 0) };
  const r = list().filter((i) => !k || plain(i.w + ' ' + i.s.map((s) => s.v).join(' ')).includes(k)).sort(by[sort]);
  return r.length ? `<ul class="list">${r.slice(0, shown).map((i) => `<li><button data-act="edit" data-id="${esc(i.id)}"><b lang="en">${esc(i.w)}</b><span class="m">${esc(L.senses(i).slice(0, 3).map((n) => L.meaning(i, n)).join(' / '))}</span><span class="tag">${status(i)}</span></button></li>`).join('')}</ul>${r.length > shown ? '<p style="padding-top:14px"><button data-act="more">Xem thêm</button></p>' : ''}` : `<p class="soft" style="padding:20px 0">Không có từ nào khớp “${esc(find)}”.</p>`;
}
let book = 'list', mapId = '', extra = true; // book: danh sách hoặc mạng từ; mapId: từ đang mở sơ đồ tư duy
const bookRows = () => book === 'net' ? netView() : rows();
function drawBook() { $('#rows').innerHTML = bookRows(); netDraw(); }
const bookView = () => {
  if (!S.items.size) return '<div class="col"><h1 class="desk">Sổ từ</h1><section class="sheet hero"><h2>Sổ chưa có từ nào</h2><div><a class="btn main" href="#them-tu">Thêm từ đầu tiên</a></div></section></div>';
  if (mapId && S.items.has(mapId)) return mapView(S.items.get(mapId));
  return `<div class="col"><div class="row"><h1 class="desk">Sổ từ</h1><div class="chips seg" role="group" aria-label="Cách xem">${[['list', 'Danh sách'], ['net', 'Mạng từ']].map(([v, n]) => `<button data-act="book" data-v="${v}" aria-pressed="${v === book}" class="${v === book ? 'on' : ''}">${n}</button>`).join('')}</div></div><section class="plain"><div class="row" style="margin-bottom:10px"><input class="grow" style="width:auto" id="find" type="search" value="${esc(find)}" placeholder="Tìm theo từ hoặc nghĩa" aria-label="Tìm trong sổ">${book === 'net' ? `<label class="row" style="gap:8px;flex-wrap:nowrap"><input type="checkbox" id="extra" ${extra ? 'checked' : ''}>Hiện họ từ chưa thêm</label>` : `<select id="sort" style="width:auto" aria-label="Sắp xếp">${[['new', 'Mới thêm'], ['az', 'A đến Z'], ['due', 'Sắp đến hạn'], ['hard', 'Hay quên']].map(([v, t]) => `<option value="${v}" ${v === sort ? 'selected' : ''}>${t}</option>`).join('')}</select>`}</div><div id="rows">${bookRows()}</div></section></div>`;
};
/* Mạng từ: nút là chữ thật trên trang, chỉ đường nối vẽ bằng SVG */
let net = null; // các cụm đang hiện
const learned = (i) => { const c = i.srs.ev; return !c ? 'n0' : c.state === 2 && c.stability >= 21 ? 'n2' : 'n1'; };
function netView() {
  const k = plain(find), hit = (n) => n.own && plain(n.w + ' ' + S.items.get(n.id).s.map((s) => s.v).join(' ')).includes(k);
  net = G.network(list(), { extra }).filter((c) => !k || c.nodes.some(hit)); if (!net.length) return `<p class="soft" style="padding:20px 0">Không có từ nào khớp “${esc(find)}”.</p>`;
  const node = (n) => n.own ? `<button class="node ${learned(S.items.get(n.id))} ${k && hit(n) ? 'hit' : ''}" data-act="map" data-id="${esc(n.id)}" data-n="${esc(n.id)}" lang="en" title="${esc(L.meaning(S.items.get(n.id)))}">${esc(n.w)}</button>` : `<button class="node out" data-act="look" data-w="${esc(n.w)}" data-n="${esc(n.id)}" lang="en" title="Chưa có trong sổ, bấm để tra">${esc(n.w)}</button>`;
  return `<div class="legend small"><span><i class="node n0"></i>Chưa học</span><span><i class="node n1"></i>Đang học</span><span><i class="node n2"></i>Đã nhớ lâu</span>${extra ? '<span><i class="node out"></i>Chưa thêm vào sổ</span>' : ''}<span><i class="line"></i>Cùng họ từ</span><span><i class="line dash"></i>Gần nghĩa</span></div><p class="soft small">Bấm vào một từ để mở sơ đồ tư duy của từ đó.</p><div class="net" id="net"><svg aria-hidden="true"></svg>${net.flatMap((c) => c.nodes).map(node).join('')}</div>`;
}
let netW = 0;
function netDraw() {
  const el = $('#net'); if (!el || !net) return; const W = netW = el.clientWidth; if (!W) return;
  const at = new Map([...el.querySelectorAll('[data-n]')].map((b) => [b.dataset.n, b])), size = new Map([...at].map(([id, b]) => [id, [Math.min(W, b.offsetWidth), b.offsetHeight]]));
  const ps = net.map((c) => G.place(c, size, W)), pk = G.packAll(ps, W), wide = Math.max(...ps.map((p, i) => pk.at[i][0] + p.w)), dx = Math.max(0, (W - wide) / 2); let lines = '';
  net.forEach((c, i) => {
    const xy = (id) => { const [x, y] = ps[i].pos.get(id); return [x + pk.at[i][0] + dx, y + pk.at[i][1]]; };
    for (const n of c.nodes) { const [x, y] = xy(n.id), [w, h] = size.get(n.id); at.get(n.id).style.transform = `translate(${Math.round(x - w / 2)}px,${Math.round(y - h / 2)}px)`; }
    for (const e of c.edges) { const [a, b] = xy(e.a), [x, y] = xy(e.b), bend = Math.min(18, Math.hypot(x - a, y - b) / 8), l = Math.hypot(x - a, y - b) || 1; lines += `<path class="${e.t === 's' ? 'dash' : ''}" d="M${a.toFixed(1)} ${b.toFixed(1)}Q${((a + x) / 2 - (y - b) / l * bend).toFixed(1)} ${((b + y) / 2 + (x - a) / l * bend).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}"/>`; }
  });
  el.style.height = Math.ceil(pk.h) + 'px'; const svg = $('svg', el); svg.setAttribute('viewBox', `0 0 ${W} ${Math.ceil(pk.h)}`); svg.innerHTML = lines; el.classList.add('ready');
}
/* Sơ đồ tư duy của một từ: từ ở giữa, mỗi nhánh một loại thông tin */
function mapView(it) {
  const own = (w) => S.items.get(L.idOf(w)), near = G.related(list(), it.id).map((id) => S.items.get(id)), ex = it.x.slice(0, 2);
  const branch = (side, t, html) => html ? `<section class="branch ${side}"><h2>${t}</h2>${html}</section>` : '';
  const fam = it.f.map((x) => `<button class="leaf" ${own(x[0]) ? `data-act="map" data-id="${esc(own(x[0]).id)}"` : `data-act="look" data-w="${esc(x[0])}"`}><span data-fam="${esc(famKey(...x))}">${famLine(x)}</span>${own(x[0]) ? '' : '<small class="soft">Chưa thêm</small>'}</button>`).join('');
  return `<div class="col"><div class="row"><button data-act="unmap">Quay lại sổ từ</button><span class="desk soft">Sơ đồ tư duy</span></div><section class="plain"><div class="mind" id="mind"><svg aria-hidden="true"></svg>
    <div class="side left">${branch('left', 'Nghĩa', it.s.length ? `<ul>${it.s.map((s) => `<li>${esc(s.v || s.d)}${s.p ? ` <span class="tag">${esc(pos(s.p))}</span>` : ''}</li>`).join('')}</ul>` : '')}${branch('left', 'Ví dụ', ex.length ? exHtml(ex) : '')}${branch('left', 'Ghi chú', it.note ? `<p>${esc(it.note)}</p>` : '')}</div>
    <div class="core"><div class="word" lang="en">${esc(it.w)}</div><div class="row">${sayBtn(it.w, it.id)}${ipaHtml(it)}</div>${picHtml(it.pic)}<span class="tag">${status(it)}</span><button data-act="edit" data-id="${esc(it.id)}">Mở thẻ</button></div>
    <div class="side right">${branch('right', 'Họ từ', fam)}<section class="branch right phb"><h2>Cụm từ</h2>${phrSlot(it)}</section>${branch('right', 'Gần nghĩa', near.map((o) => `<button class="leaf" data-act="map" data-id="${esc(o.id)}"><span><b lang="en">${esc(o.w)}</b> ${esc(L.meaning(o))}</span></button>`).join(''))}</div></div></section></div>`;
}
function mindDraw() {
  const el = $('#mind'); if (!el) return; const box = el.getBoundingClientRect(), c = $('.core', el).getBoundingClientRect(), svg = $('svg', el); let d = '';
  for (const b of el.querySelectorAll('.branch')) { const r = b.getBoundingClientRect(); if (!r.height) continue; const y = r.top - box.top + 22;
    if (r.left >= c.right || r.right <= c.left) { const right = r.left >= c.right, x0 = (right ? c.right : c.left) - box.left, y0 = c.top + c.height / 2 - box.top, x1 = (right ? r.left : r.right) - box.left, m = (x0 + x1) / 2; d += `<path d="M${x0} ${y0}C${m} ${y0} ${m} ${y} ${x1} ${y}"/>`; }
    else { const x1 = r.left - box.left, x0 = Math.max(4, x1 - 12), y0 = c.bottom - box.top; d += `<path d="M${x0} ${y0 - 14}V${y - 10}Q${x0} ${y} ${x1} ${y}"/>`; } } // màn hình hẹp: thân dọc bên trái
  svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`); svg.innerHTML = d;
}
const seen = new ResizeObserver(() => { const n = $('#net'); if (n && n.clientWidth !== netW) netDraw(); mindDraw(); });
function bookDraw() {
  seen.disconnect(); if (route() !== 'so-tu') return; netDraw(); const n = $('#net'), m = $('#mind'); if (n) seen.observe(n);
  if (m) { mindDraw(); seen.observe(m); m.querySelectorAll('.branch, .core').forEach((x) => seen.observe(x)); const it = S.items.get(mapId); phrFill(it); famFill(it.f); }
}
document.fonts?.ready.then(() => netDraw());

/* ---------- Luyện tập ---------- */
let game = null, tick;
const flagWrong = (ids) => ids.forEach((id) => { const i = S.items.get(id); if (i && !i.flag) S.save({ ...i, flag: true, up: Date.now() }); });
const sec = (ms) => (ms / 1000).toFixed(1).replace('.', ',') + ' giây';
function startMatch() {
  const p = L.weakest(list(), 6, Date.now()); if (p.length < 4) return;
  const used = [], mean = (i) => { const v = L.shuffle(L.senses(i)).map((n) => L.meaning(i, n)).find((x) => !used.some((u) => L.overlap(u, x))) ?? L.meaning(i); used.push(v); return v; }; // từ nhiều nghĩa: mỗi lượt lấy một nghĩa
  game = { type: 'match', n: p.length, a: L.shuffle(p).map((i) => i.id), b: L.shuffle(p).map((i) => i.id), txt: Object.fromEntries(p.map((i) => [i.id, [i.w, mean(i)]])), done: [], wrong: new Set(), sel: null, at: Date.now() };
  render(); clearInterval(tick); tick = setInterval(() => { const c = $('#clock'); if (c && !game?.end) c.textContent = sec(Date.now() - game.at); else clearInterval(tick); }, 100);
}
const LEVELS = { A1: 'mới bắt đầu', A2: 'cơ bản', B1: 'trung cấp', B2: 'trung cấp trên', C1: 'cao cấp', C2: 'thành thạo' };
const WAY = { shuffle: ['Xáo trộn', 'Hệ thống chọn ngẫu nhiên cách học cho từng từ trong bài.'], steps: ['Từng bước', 'Xem nghĩa, chọn nghĩa rồi luyện dần.'], cards: ['Flashcard', 'Lật thẻ và tự đánh giá đã nhớ hay chưa.'], context: ['Qua câu', 'Đoán nghĩa từ trong câu trước khi xem đáp án.'], sound: ['Nghe trước', 'Nghe phát âm, nhận ra từ rồi mới xem nghĩa.'], picture: ['Qua hình', 'Nhìn hình để nhớ từ. Từ chưa có hình sẽ được tự gắn hình, đổi được trong Sổ từ.'] };
const HARD = { easy: ['Dễ', 'nhận ra từ'], mid: ['Vừa', 'nhớ lại có gợi ý'], hard: ['Khó', 'tự viết ra từ'] };
const wayOf = () => WAY[S.settings.way] ? S.settings.way : 'steps', hardOf = () => HARD[S.settings.hard] ? S.settings.hard : 'mid';
const NAMES = { quiz: 'Trắc nghiệm', listen: 'Nghe và gõ', cloze: 'Điền từ vào câu', spell: 'Xếp chữ cái', test: 'Bài kiểm tra', learn: 'Học từ mới', phr: 'Cụm từ', fam: 'Họ từ', famlearn: 'Học họ từ' };
// Học họ từ: chọn từ trong sổ, xem cả họ rồi luyện
const famWords = () => { const ok = new Set(S.settings.fams ?? []); return list().filter((i) => i.f.length && L.meaning(i)).sort((a, b) => ok.has(a.id) - ok.has(b.id) || b.at - a.at); };
const famRows = async (its, recs) => Promise.all(its.map(async (i) => L.famRow(i, await Promise.all(i.f.map(async ([w]) => { const r = await D.lookup(w); if (!r || r.from) return null; if (recs) recs[r.rec.w] = r.rec; return r.rec; })))));
async function learnFam(its, n) {
  const g = game = { type: 'wait', msg: 'Đang chuẩn bị bài họ từ…' }, recs = {}; render();
  try {
    const rows = []; for (let i = 0; i < its.length && rows.length < n; i += 4) rows.push(...(await famRows(its.slice(i, i + 4), recs)).filter((r) => r.fam.length));
    if (game !== g) return; rows.length = Math.min(rows.length, n);
    if (!rows.length) { game = { type: 'famlist', max: 60 }; render(); return toast('Từ điển chưa có nghĩa cho họ từ của từ này. Hãy chọn từ khác.'); }
    game = { type: 'drill', mode: 'famlearn', recs, words: rows.map((r) => r.id), qs: L.famLesson(rows), k: 0, wrong: new Set(), errs: 0, slips: [] }; ready();
  } catch { if (game === g) { game = { type: 'famlist', max: 60 }; render(); toast('Không tải được từ điển. Kiểm tra mạng rồi thử lại.'); } }
}
function famListView() {
  const all = famWords(), ok = new Set(S.settings.fams ?? []), left = all.filter((i) => !ok.has(i.id)).length;
  return `<div class="col" style="max-width:820px;margin:auto"><h1 class="desk">Học họ từ</h1><section class="sheet col"><p>${left ? `Còn ${left} trên ${all.length} từ trong sổ chưa học họ từ.` : `Bạn đã học họ từ của cả ${all.length} từ. Bấm vào một từ để học lại.`}</p>${left ? `<div><button class="main" data-act="famnext">Học ${Math.min(2, left)} từ tiếp theo</button></div><p class="soft">Hoặc bấm vào từ bạn muốn học:</p>` : ''}
    <ul class="list">${all.slice(0, game.max).map((i) => `<li><button data-act="famone" data-id="${esc(i.id)}"><b lang="en">${esc(i.w)}</b><span class="m" lang="en">${esc(i.f.slice(0, 4).map((f) => f[0]).join(', '))}</span><span class="tag">${ok.has(i.id) ? 'Đã học' : 'Chưa học'}</span></button></li>`).join('')}</ul>${all.length > game.max ? '<div><button data-act="fammore">Xem thêm</button></div>' : ''}</section><div><button data-act="endgame">Quay lại</button></div></div>`;
}
const famAdd = (w) => S.items.has(L.idOf(w)) ? '<span class="soft small">Đã có trong sổ</span>' : `<button data-act="famadd" data-w="${esc(w)}" aria-label="Thêm ${esc(w)} vào sổ">Thêm vào sổ</button>`;
function famIntro(r) {
  const it = S.items.get(r.id);
  return `<h2>Họ từ của <span lang="en">${esc(r.w)}</span></h2><div class="famcard root"><div class="row"><span class="word" lang="en">${esc(r.w)}</span>${sayBtn(r.w, r.id)}${ipaHtml(it)}<span class="tag">${esc(pos(r.p))}</span></div><p>${esc(r.v)}</p></div>
    ${r.fam.map((m) => { const ex = m.x.find((e) => e[1] && L.blank(e[0], m.w)) ?? null, tip = L.affix(r.w, m.w, m.p); return `<div class="famcard"><div class="row"><span class="word" lang="en">${esc(m.w)}</span>${sayBtn(m.w)}${m.us ? `<span class="ipa">${esc(m.us)}</span>` : ''}<span class="tag">${esc(pos(m.p))}</span><span class="end">${famAdd(m.w)}</span></div><p>${esc(m.v)}</p>${tip.map(([a, t]) => `<p class="soft small"><b lang="en">${esc(a)}</b> ${esc(t)}.</p>`).join('')}${ex ? exHtml([ex]) : ''}</div>`; }).join('')}
    <div class="foot"><button class="main" style="width:100%" data-act="next">Luyện tập họ từ này</button></div>`;
}
async function startFam(n) { // ưu tiên từ sắp quên, sau đó tới từ chưa học
  const has = (i) => i.f.length && L.meaning(i), weak = L.weakest(list(), Infinity, Date.now()).filter(has), ids = new Set(weak.map((i) => i.id)), its = [...weak, ...L.shuffle(list().filter((i) => has(i) && !ids.has(i.id)))].slice(0, n);
  const g = game = { type: 'wait', msg: 'Đang chuẩn bị bài họ từ…' }; render();
  try {
    const rows = await famRows(its);
    if (game !== g) return; const qs = L.famDrill(rows, n);
    if (!qs.length) { game = null; render(); return toast('Chưa có họ từ phù hợp. Hãy thêm từ khác vào sổ.'); }
    game = { type: 'drill', mode: 'fam', n, qs, total: qs.length, k: 0, wrong: new Set(), errs: 0, slips: [] }; ready();
  } catch { if (game === g) { game = null; render(); toast('Không tải được từ điển. Kiểm tra mạng rồi thử lại.'); } }
}
async function startPhr(n) { // ưu tiên từ sắp quên; lấy cụm đã chọn trên thẻ, thẻ chưa chọn thì lấy cụm gợi ý
  const weak = L.weakest(list(), Infinity, Date.now()).filter(L.meaning), ids = new Set(weak.map((i) => i.id)), its = [...weak, ...L.shuffle(list().filter((i) => L.meaning(i) && !ids.has(i.id)))];
  const g = game = { type: 'wait', msg: 'Đang chuẩn bị bài cụm từ…' }; render();
  try {
    const rows = [];
    for (let i = 0; i < its.length && rows.length < n; i += 8) rows.push(...(await Promise.all(its.slice(i, i + 8).map(async (it) => { const groups = await phrOf(it.w); return { id: it.id, w: it.w, groups: [...groups, ...(it.c?.length ? [{ k: '', rows: it.c.filter((x) => !groups.some((y) => y.rows.some((z) => z[0] === x[0]))) }] : [])], ph: it.c ?? L.phrasePicks(groups) }; }))).filter((r) => r.ph.length));
    if (game !== g) return; const qs = L.phraseDrill(rows.slice(0, n), n);
    if (!qs.length) { game = null; render(); return toast('Các từ trong sổ chưa có cụm từ. Hãy thêm những từ như look, decision, money.'); }
    game = { type: 'drill', mode: 'phr', n, qs, total: qs.length, k: 0, wrong: new Set(), errs: 0, slips: [] }; ready();
  } catch { if (game === g) { game = null; render(); toast('Không tải được cụm từ. Kiểm tra mạng rồi thử lại.'); } }
}
function startDrill(mode, n = 10) {
  if (mode === 'phr') return startPhr(n);
  if (mode === 'fam') return startFam(n);
  const qs = L.drill(mode, list(), n, Date.now()); if (!qs.length) return toast('Chưa đủ từ cho dạng này. Hãy ôn thêm vài từ nữa.');
  game = { type: 'drill', mode, n, qs, total: qs.length, k: 0, wrong: new Set() }; ready();
}
async function startLesson(words) {
  const way = wayOf(), old = (w) => w.s.length > 1 && w.x.length && !w.x.some((e) => e[2]);
  if (words.some(old)) words = await Promise.all(words.map(async (w) => { if (!old(w)) return w; const r = (await D.lookup(w.w).catch(() => null))?.rec, n = r ? L.relink(w, r) : w; if (n !== w) S.save(n); return n; }));
  if (way === 'picture' && words.some((w) => !L.hasPic(w))) {
    const g = game = { type: 'wait' }; render();
    words = await Promise.all(words.map(async (w) => {
      if (L.hasPic(w)) return w; let pic = '', by = null;
      try { if (self.claude) pic = (await P.suggest({ word: w.w, senses: w.s, family: w.f.map((f) => f[0]) }, 1))[0]?.id ?? ''; else { const r = await W.one(w.w, P.hints(w.w, w.s.slice(0, 1))); if (r) { pic = await P.shrink(r.blob); by = r.by; } } } catch { /* học không có hình */ }
      const now = S.items.get(w.id); if (!pic || !now || L.hasPic(now)) return now ?? w;
      const up = { ...now, pic, by, up: Date.now(), ed: Date.now() }; S.save(up); return up;
    }));
    if (game !== g) return;
  }
  game = { type: 'drill', mode: 'learn', words: words.map((w) => w.id), qs: L.lesson(words, list(), Math.random, way === 'shuffle' ? L.deal(words) : way, hardOf()), k: 0, wrong: new Set(), miss: {} }; ready();
}
function ready() { // vào một câu mới
  while (game.qs[game.k] && !S.items.get(game.qs[game.k].id)) game.k++;
  const q = game.qs[game.k]; Object.assign(game, { verdict: '', typed: '', pick: null, put: [], shown: false });
  if (!q) finish();
  render(); window.scrollTo(0, 0); if (!q) return;
  const it = S.items.get(q.id);
  const ear = q.k === 'listen' || q.k === 'hear';
  if (ear || (S.settings.autoplay && (q.k === 'intro' || q.k === 'fintro' || (/^(pick|flash)$/.test(q.k) && q.dir === 'ev')))) say(it.w, it, !ear);
  ($('#ans') ?? $('.card [data-act=next], .card [data-act=flip]') ?? main).focus({ preventScroll: true });
}
function finish() {
  game.end = true;
  if (game.mode === 'famlearn') S.configure({ fams: [...new Set([...(S.settings.fams ?? []), ...game.words])].slice(-3000) });
  if (game.mode !== 'learn') return;
  for (const id of game.words) { const it = S.items.get(id); if (it && !it.srs.ev) S.save(L.rate(it, 'ev', L.lessonGrade(game.miss[id] ?? 0), Date.now(), S.settings)); }
}
const live = () => route() === 'on-tap' ? study && !study.shown && study.q ? { st: study, q: study.q } : null : game?.type === 'drill' && !game.verdict && game.qs[game.k] ? { st: game, q: game.qs[game.k] } : null;
function answer(ok, verdict) {
  if (route() === 'on-tap') { // trang Ôn tập: lật sang mặt sau để tự đánh giá
    const it = S.items.get(study.cur.id), q = study.q; study.verdict = verdict ?? (ok ? 'right' : 'wrong'); study.shown = true;
    if (S.settings.autoplay && !(q.k === 'pick' && q.dir === 'ev') && q.k !== 'hear') say(it.w, it, true);
    render(); $('.rates .hint')?.focus({ preventScroll: true }); return window.scrollTo(0, 0);
  }
  const q = game.qs[game.k], it = S.items.get(q.id); if (game.verdict) return;
  game.verdict = verdict ?? (ok ? 'right' : 'wrong');
  if (q.m) { if (!ok) { game.errs++; game.slips.push(q.m); if (game.mode === 'famlearn' && (q.again ?? 0) < 2) game.qs.push({ ...q, again: (q.again ?? 0) + 1 }); } famFill([[it.w, it.s[0]?.p ?? ''], ...it.f]); }
  else if (!ok && !q.free) {
    game.wrong.add(q.id);
    if (game.mode === 'learn') { game.miss[q.id] = (game.miss[q.id] ?? 0) + 1; if ((q.again ?? 0) < 2) game.qs.push({ ...q, again: (q.again ?? 0) + 1 }); } else flagWrong([q.id]);
  }
  if (S.settings.autoplay && !(q.k === 'pick' && q.dir === 'ev') && q.k !== 'hear') q.m ? say(q.m.w, game.recs?.[q.m.w] ?? null, true) : say(it.w, it, true);
  render(); $('[data-act=next]')?.focus({ preventScroll: true }); $('.after')?.scrollIntoView({ block: 'nearest' });
}
function typeAnswer(text) {
  const c = live(); if (!c) return;
  const it = S.items.get(c.q.id); c.st.typed = text; if (!text.trim()) return answer(false, 'blank');
  const r = c.q.k === 'cloze' && L.check(text, c.q.c[1]) === 'right' ? 'right' : L.check(text, c.q.k === 'ctype' ? c.q.ans : c.q.m?.w ?? it.w); answer(r === 'right', r);
}
function putLetter(i) {
  const c = live(); if (c?.q.k !== 'spell' || c.st.put.includes(i)) return;
  c.st.put.push(i);
  if (c.st.put.length === c.q.t.length) { const got = c.st.put.map((x) => c.q.t[x]).join(''), it = S.items.get(c.q.id); c.st.typed = got; return answer(got === it.w.toLowerCase().replace(/[^a-z]/g, '')); }
  render();
}
/* Chọn từ mới theo trình độ */
async function chooseLevel(level) {
  const own = level === 'own', g = game = { type: 'choose', level, own, cand: own ? L.fresh(list()).slice(0, 5) : [], busy: !own }; S.configure({ level }); render(); if (own) return;
  try {
    const have = new Set([...S.items.keys(), ...(S.settings.known ?? [])]), all = (await D.levels())[level];
    g.rest = L.shuffle(all.filter((w) => !have.has(L.idOf(w))).slice(0, 60)); while (g.cand.length < 5 && g.rest.length) await pull(g);
  } catch { g.err = true; }
  g.busy = false; if (game === g) render();
}
async function pull(g, at = g.cand.length) { while (g.rest.length) { const r = (await D.lookup(g.rest.pop()))?.rec; if (r?.s[0]?.v) { g.cand[at] = r; return true; } } return false; }
function tapMatch(side, id) {
  if (game.bad || game.done.includes(id)) return;
  if (!game.sel || game.sel[0] === side) { game.sel = game.sel?.[1] === id && game.sel[0] === side ? null : [side, id]; return render(); }
  const [s0, id0] = game.sel; game.sel = null;
  if (id0 === id) {
    game.done.push(id);
    if (game.done.length === game.n) {
      game.end = Date.now() - game.at; flagWrong([...game.wrong]);
      const best = S.settings.best ?? {}, k = 'match' + game.n; if (!best[k] || game.end < best[k]) { game.record = !!best[k]; S.configure({ best: { ...best, [k]: game.end } }); }
    }
    return render();
  }
  game.wrong.add(side === 'a' ? id : id0);
  const g = game; g.bad = { [s0]: id0, [side]: id }; render(); setTimeout(() => { g.bad = null; if (game === g) render(); }, 450);
}
const wrongHtml = (ids) => ids.length ? `<div class="col" style="gap:8px"><b>Từ cần xem lại</b>${ids.map((id) => S.items.get(id)).filter(Boolean).map((i) => `<p><b lang="en">${esc(i.w)}</b>: ${esc(L.meaning(i))}</p>`).join('')}<p class="soft small">Các từ này được đưa vào mục ôn lại ở trang Ôn tập. Lịch ôn của bạn không bị thay đổi.</p></div>` : '<p>Không sai từ nào.</p>';
const card = (h, p, btn, extra = '') => `<section class="sheet"><div class="col"><h2>${h}</h2><p>${p}</p>${extra}</div><div class="row">${btn}</div></section>`;
function hubView() {
  const pool = L.weakest(list(), Infinity, Date.now()), n = pool.length, nf = L.fresh(list()).length, lv = nf ? 'own' : LEVELS[S.settings.level] ? S.settings.level : 'B1', b = S.settings.best?.['match' + Math.min(6, n)];
  const nfam = list().filter((i) => i.f.length && L.meaning(i)).length;
  const nfl = famWords().filter((i) => (S.settings.fams ?? []).includes(i.id)).length;
  const play = (m, t) => `<button class="main" data-act="drill" data-m="${m}">${t}</button>`, nc = pool.filter((i) => L.clozes(i).length).length, ns = pool.filter((i) => L.spellable(i.w)).length;
  return `<div class="col" style="gap:20px"><h1 class="desk">Luyện tập</h1><div class="games g3">${card('Học từ mới', `Mỗi bài 5 từ. Cách học: ${WAY[wayOf()][0].toLowerCase()}, mức ${HARD[hardOf()][0].toLowerCase()}. Học xong, từ vào lịch ôn.`, `${nf ? `<button class="main" data-act="lesson">Học ${Math.min(5, nf)} từ trong sổ</button>` : ''}<button class="${nf ? '' : 'main'}" data-act="level" data-l="${lv}">Chọn từ và cách học</button>`, nf ? `<p class="soft">Sổ của bạn có ${nf} từ chưa học.</p>` : '')}
    ${n < 4 ? card('Kiểm tra từ cũ', `Cần ít nhất 4 từ đã học và khác nghĩa nhau. Bạn đang có ${n} từ.`, '<a class="btn" href="#on-tap">Đi ôn tập</a>') : card('Kiểm tra từ cũ', 'Trộn trắc nghiệm, nghe, điền câu và tự gõ. Chấm điểm ở cuối bài.', `${play('test', `Kiểm tra ${Math.min(10, n)} câu`)}${n > 10 ? `<button data-act="drill" data-m="test" data-n="20">${Math.min(20, n)} câu</button>` : ''}`)}${nfam ? card('Họ từ', 'Học các từ cùng họ với từ trong sổ: nghĩa, phát âm, ví dụ. Sau đó làm bài kiểm tra.', `<button class="main" data-act="famlist">Học họ từ</button><button data-act="drill" data-m="fam">Kiểm tra họ từ</button>`, `<p class="soft">Đã học họ từ của ${nfl} trên ${nfam} từ.</p>`) : card('Họ từ', 'Chưa dùng được vì sổ chưa có từ nào có họ từ. Hãy thêm những từ như decide, achieve, environment.', '<a class="btn" href="#them-tu">Thêm từ</a>')}${list().some((i) => L.meaning(i)) ? card('Cụm từ', 'Cụm động từ, thành ngữ và collocation của các từ trong sổ: chọn từ còn thiếu, chọn nghĩa, tự gõ.', `${play('phr', 'Luyện 10 câu')}<button data-act="drill" data-m="phr" data-n="20">20 câu</button>`) : ''}</div>
    ${n < 4 ? '' : `<h2 class="desk">Game</h2><div class="games g3">${card('Nối từ với nghĩa', `Ghép ${Math.min(6, n)} cặp nhanh nhất có thể.`, '<button class="main" data-act="match">Chơi nối từ</button>', b ? `<p class="soft">Kỷ lục: ${sec(b)}</p>` : '')}${card('Trắc nghiệm', 'Mỗi câu 4 đáp án, hỏi xen kẽ hai chiều.', play('quiz', 'Chơi trắc nghiệm'))}${card('Nghe và gõ', 'Nghe phát âm rồi gõ lại từ.', play('listen', 'Chơi nghe và gõ'))}${nc ? card('Điền từ vào câu', 'Điền từ còn thiếu trong câu ví dụ.', play('cloze', 'Chơi điền từ')) : ''}${ns ? card('Xếp chữ cái', 'Xếp các chữ cái bị xáo trộn thành từ.', play('spell', 'Chơi xếp chữ')) : ''}</div><p class="desk"><span class="soft">Kiểm tra và game ưu tiên từ bạn sắp quên và hay sai. Lịch ôn không thay đổi, từ sai được đưa vào mục ôn lại.</span></p>`}</div>`;
}
const chip = (act, v, on, text, title = '') => `<button data-act="${act}" data-l="${v}" aria-pressed="${on}" class="${on ? 'on' : ''}" title="${esc(title)}">${text}</button>`;
const NSENSE = { 1: '1 nghĩa', 2: '2 nghĩa', 3: '3 nghĩa', 6: 'Tối đa 6 nghĩa' }, nsense = () => NSENSE[S.settings.nsense] ? +S.settings.nsense : 2;
const firstSenses = (r) => r.s.flatMap((s, i) => s.v ? [i] : []).slice(0, nsense());
function chooseView() {
  const g = game, way = wayOf(), hard = hardOf(), nf = L.fresh(list()).length;
  return `<div class="col" style="max-width:820px;margin:auto"><h1 class="desk">Học từ mới</h1><section class="sheet col">
    <div class="col" style="gap:8px"><b>Cách học</b><div class="chips" role="group" aria-label="Cách học">${Object.entries(WAY).map(([k, v]) => chip('way', k, k === way, v[0])).join('')}</div><p class="soft">${WAY[way][1]}</p></div>
    <div class="col" style="gap:8px"><b>Độ khó</b><div class="chips" role="group" aria-label="Độ khó">${Object.entries(HARD).map(([k, v]) => chip('hard', k, k === hard, v[0])).join('')}</div><p class="soft">${HARD[hard][0]}: ${HARD[hard][1]}.</p></div>
    <div class="col" style="gap:8px"><b>Nguồn từ</b><div class="chips" role="group" aria-label="Nguồn từ">${nf || g.own ? chip('level', 'own', g.own, `Trong sổ (${nf})`) : ''}${Object.entries(LEVELS).map(([l, t]) => chip('level', l, l === g.level, l, t)).join('')}</div><p class="soft">${g.own ? 'Các từ đã lưu nhưng chưa học.' : `${g.level}: ${LEVELS[g.level]}. Bấm “Đã biết” để đổi từ khác.`}</p></div>
    ${g.own ? '' : `<div class="col" style="gap:8px"><b>Số nghĩa mỗi từ</b><div class="chips" role="group" aria-label="Số nghĩa mỗi từ">${Object.entries(NSENSE).map(([k, v]) => chip('nsense', k, +k === nsense(), v)).join('')}</div><p class="soft">Lấy các nghĩa thông dụng nhất. Càng nhiều nghĩa, bài học càng dài.</p></div>`}
    ${g.busy ? '<p>Đang chọn từ…</p>' : g.err ? '<p class="red">Không tải được từ điển. Kiểm tra mạng rồi chọn lại trình độ.</p>' : !g.cand.length ? '<p>Không còn từ mới ở đây. Hãy chọn nguồn khác.</p>' : `<ul class="list new">${g.cand.map((r, i) => `<li><div><b lang="en">${esc(r.w)}</b> <span class="tag">${esc(pos(r.s[0].p))}</span><br>${esc((g.own ? L.senses(r) : firstSenses(r)).map((n) => L.meaning(r, n)).join(' / '))}</div>${g.own ? '' : `<button data-act="known" data-i="${i}" aria-label="Đã biết từ ${esc(r.w)}">Đã biết</button>`}</li>`).join('')}</ul><div><button class="main" data-act="learnnew">Học ${g.cand.length} từ này</button></div>${g.own ? '' : '<p class="soft small">Các từ này sẽ được thêm vào sổ từ. Nghĩa thông dụng do AI soạn sẵn trong từ điển EVE.</p>'}`}</section><div><button data-act="endgame">Quay lại</button></div></div>`;
}
// Vẽ một câu hỏi; g là phiên đang chạy (bài luyện hoặc phiên ôn)
function askView(g, q, it) {
  const si = it.s[q.i]?.v ? q.i : 0, pic = picHtml(L.picOf(it, si)), done = g.verdict, mean = `<h2 style="font-size:28px">${esc(L.meaning(it, si))}</h2><p class="soft">${esc(pos(it.s[si].p))}</p>`; // si: nghĩa đang hỏi
  const form = (label) => done ? '' : `<form class="foot col" data-form="drill"><label for="ans">${label}</label><input id="ans" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" lang="en"><div class="row"><button class="main">Kiểm tra</button><button type="button" data-act="giveup">Không nhớ</button></div></form>`;
  const head = `<div class="word" lang="en">${esc(it.w)}</div><div class="row">${sayBtn(it.w, it.id)}${ipaHtml(it)}</div>`, big = `<div>${sayBtn(it.w, it.id, true).replace('class="say"', 'class="say bigsay"')}</div>`;
  const opts = (byMeaning) => `<div class="opts foot">${q.options.map((id) => S.items.get(id)).filter(Boolean).map((o) => `<button ${done ? 'disabled style="opacity:1"' : ''} class="${done ? (o.id === q.id ? 'ok' : o.id === g.pick ? 'no' : '') : ''}" data-act="pick" data-id="${esc(o.id)}">${esc(byMeaning ? L.meaning(o, o.id === q.id ? si : 0) : o.w)}${done && o.id === q.id ? ' <b style="margin-left:auto">Đáp án</b>' : ''}</button>`).join('')}</div>`;
  let body = '';
  const fopts = (show = esc) => `<div class="opts foot">${q.opts.map((o) => `<button ${done ? 'disabled style="opacity:1"' : ''} class="${done ? (o === q.ans ? 'ok' : o === g.pick ? 'no' : '') : ''}" data-act="fpick" data-v="${esc(o)}">${show(o)}${done && o === q.ans ? ' <b style="margin-left:auto">Đáp án</b>' : ''}</button>`).join('')}</div>`, root = `<p class="soft">Họ từ của <b lang="en">${esc(it.w)}</b></p>`;
  if (q.k === 'fintro') body = famIntro(q.row);
  else if (q.k === 'ffill') body = `${root}<h2>Chọn dạng từ đúng</h2><p class="sent" lang="en">${esc(q.c[0])}<span class="gap">${done ? esc(q.c[1]) : '<span aria-label="chỗ trống">_______</span>'}</span>${esc(q.c[2])}</p>${done ? `<p class="soft">${esc(q.c[3])}</p>` : ''}${fopts()}`;
  else if (q.k === 'fmean') body = `${done ? root : ''}<h2>Từ nào có nghĩa là “${esc(q.m.v)}”?</h2><p class="soft">${esc(pos(q.m.p))}</p>${fopts()}`;
  else if (q.k === 'fpos') body = `${root}<h2><span lang="en">${esc(q.m.w)}</span> là từ loại nào?</h2><div>${sayBtn(q.m.w)}</div>${fopts((o) => esc(pos(o)))}`;
  else if (q.k === 'ftype') body = `${root}<h2>Viết dạng ${esc(pos(q.m.p))} của <span lang="en">${esc(it.w)}</span></h2><p>Nghĩa: ${esc(q.m.v)}</p>${form('Từ cần viết')}`;
  else if (q.k === 'cfill' || q.k === 'ctype') { const [a, w, z, t] = q.c, hint = q.k === 'ctype' ? w[0] : ''; body = `<h2>${q.k === 'cfill' ? 'Chọn từ còn thiếu trong cụm' : 'Viết từ còn thiếu trong cụm'}</h2><p class="sent" lang="en">${esc(a)}<span class="gap">${done ? esc(w) : `<span aria-label="chỗ trống">${esc(hint)}______</span>`}</span>${esc(z)}</p>${q.m.v ? `<p>Nghĩa của cụm: ${esc(q.m.v)}</p>` : ''}${t || !q.m.v ? `<p class="soft">${t ? '' : 'Ví dụ: '}${esc(t || q.m.t)}</p>` : ''}${q.k === 'cfill' ? fopts() : form(`Từ còn thiếu, bắt đầu bằng chữ ${esc(hint)}`)}`; }
  else if (q.k === 'cmean') body = `<h2>Cụm nào có nghĩa là “${esc(q.m.v)}”?</h2>${fopts()}`;
  else if (q.k === 'cwhat') body = `<h2><span lang="en">${esc(q.m.w)}</span> nghĩa là gì?</h2><div>${sayBtn(q.m.w)}</div>${fopts()}`;
  else if (q.k === 'flash') body = !g.shown ? `<div class="col" style="margin:auto 0">${q.dir === 'ev' ? head : mean}</div><div class="foot"><button class="main" style="width:100%" data-act="flip">Lật thẻ</button></div>`
    : `${head}${facts(it, 2)}<div class="foot two2b"><button class="danger" data-act="self" data-ok="">Chưa nhớ</button><button class="main" data-act="self" data-ok="1">Đã nhớ</button></div>`;
  else if (q.k === 'guess') body = `<h2>Từ tô đậm nghĩa là gì?</h2><p class="sent" lang="en">${esc(q.c[0])}<span class="gap">${esc(q.c[1])}</span>${esc(q.c[2])}</p>${opts(true)}`;
  else if (q.k === 'hear') body = `<h2>Bạn vừa nghe từ nào?</h2>${big}${opts(false)}`;
  else if (q.k === 'picture') body = `<h2>Hình này là từ nào?</h2><div class="bigpic">${pic}</div>${opts(false)}`;
  else if (q.k === 'intro') body = `<div class="word" lang="en">${esc(it.w)}</div><div class="row">${sayBtn(it.w, it.id)}${ipaHtml(it)}</div>${facts(it, 2)}<div class="foot"><button class="main" style="width:100%" data-act="next">Tiếp tục</button></div>`;
  else if (q.k === 'pick') body = q.dir === 'ev' ? head + opts(true) : mean + pic + opts(false);
  else if (q.k === 'listen') body = `<h2>Nghe và gõ lại từ</h2>${big}${form('Từ bạn nghe được')}`;
  else if (q.k === 'type') body = `${mean}${pic}${form('Gõ từ tiếng Anh')}`;
  else if (q.k === 'cloze') body = `<p class="sent" lang="en">${esc(q.c[0])}<span class="gap">${done ? esc(q.c[1]) : `<span aria-hidden="true">${esc(q.c[1][0])}______</span>`}</span>${esc(q.c[2])}</p><p class="soft">${esc(q.c[3])}</p>${form(`Từ còn thiếu, bắt đầu bằng chữ ${esc(q.c[1][0])}`)}`;
  else if (q.k === 'spell') { let n = 0; const on = g.put.map((i) => q.t[i]); body = `${mean}${pic}<div class="slots" aria-label="Chữ đã xếp" lang="en">${[...it.w].map((c) => /[a-z]/i.test(c) ? `<span>${esc(on[n++] ?? '')}</span>` : `<i>${c === ' ' ? '&nbsp;' : esc(c)}</i>`).join('')}</div>${done ? '' : `<div class="foot col"><div class="tiles">${q.t.map((c, i) => `<button data-act="tile" data-i="${i}" ${g.put.includes(i) ? 'disabled' : ''} lang="en">${esc(c)}</button>`).join('')}</div><div class="row"><button data-act="untile" ${g.put.length ? '' : 'disabled'}>Xóa chữ cuối</button><button data-act="giveup">Không nhớ</button></div></div>`}`; }
  return body;
}
function drillView() {
  const g = game, q = g.qs[g.k];
  if (g.end || !q) {
    if (g.mode === 'learn') return `<section class="sheet hero"><h1>Đã học ${g.words.length} từ</h1><div class="col" style="gap:8px">${g.words.map((id) => S.items.get(id)).filter(Boolean).map((i) => `<p><b lang="en">${esc(i.w)}</b>: ${esc(L.meaning(i))}${i.srs.ev ? ` <span class="soft">(ôn lại sau ${L.span(Math.max(0, i.srs.ev.due - Date.now()))})</span>` : ''}</p>`).join('')}</div><div class="row"><button class="main" data-act="endgame">Xong</button><a class="btn" href="#on-tap">Đi ôn tập</a></div></section>`;
    if (g.mode === 'famlearn') { const bad = [...new Map(g.slips.map((m) => [m.w, m])).values()], more = famWords().some((i) => !(S.settings.fams ?? []).includes(i.id)); return `<section class="sheet hero"><h1>Đã học họ từ của ${g.words.map((id) => S.items.get(id)?.w).filter(Boolean).map((w) => `<span lang="en">${esc(w)}</span>`).join(', ')}</h1>${bad.length ? `<div class="col" style="gap:8px"><b>Dạng từ cần xem lại</b><ul class="fam">${bad.map((m) => `<li><b lang="en">${esc(m.w)}</b> <span class="tag">${esc(pos(m.p))}</span> ${esc(m.v)}</li>`).join('')}</ul></div>` : '<p>Không sai câu nào.</p>'}<div class="row">${more ? '<button class="main" data-act="famnext">Học từ tiếp theo</button>' : ''}<button class="${more ? '' : 'main'}" data-act="drill" data-m="fam">Kiểm tra họ từ</button><button data-act="famlist">Chọn từ khác</button></div></section>`; }
    if (g.mode === 'phr') { const ok = g.total - g.errs; return `<section class="sheet hero"><h1>Đúng ${ok} trên ${g.total} câu</h1><p class="big">${Math.round(100 * ok / g.total)}%</p>${g.slips.length ? `<div class="col" style="gap:8px"><b>Cụm từ cần xem lại</b><ul class="fam">${g.slips.map((m) => `<li class="phr">${sayBtn(m.w)}<div>${phrText([m.w, m.v, m.e, m.t])}</div></li>`).join('')}</ul></div>` : '<p>Không sai câu nào.</p>'}<div class="row"><button class="main" data-act="drill" data-m="phr" data-n="${g.n}">Làm lượt mới</button><button data-act="endgame">Chọn bài khác</button></div></section>`; }
    if (g.mode === 'fam') { const ok = g.total - g.errs; return `<section class="sheet hero"><h1>Đúng ${ok} trên ${g.total} câu</h1><p class="big">${Math.round(100 * ok / g.total)}%</p>${g.slips.length ? `<div class="col" style="gap:8px"><b>Dạng từ cần xem lại</b><ul class="fam">${g.slips.map((m) => `<li><b lang="en">${esc(m.w)}</b> <span class="tag">${esc(pos(m.p))}</span> ${esc(m.v)}</li>`).join('')}</ul><p class="soft small">Bấm để thêm vào sổ từ:</p><div class="chips">${[...new Set(g.slips.map((m) => m.w))].filter((w) => !S.items.has(L.idOf(w))).map((w) => `<button data-act="look" data-w="${esc(w)}" lang="en">${esc(w)}</button>`).join('')}</div></div>` : '<p>Không sai câu nào.</p>'}<div class="row"><button class="main" data-act="drill" data-m="fam" data-n="${g.n}">Làm lượt mới</button><button data-act="endgame">Chọn bài khác</button></div></section>`; }
    const ok = g.total - g.wrong.size; return `<section class="sheet hero"><h1>Đúng ${ok} trên ${g.total} câu</h1>${g.mode === 'test' ? `<p class="big">${Math.round(100 * ok / g.total)}%</p>` : ''}${wrongHtml([...g.wrong])}<div class="row"><button class="main" data-act="drill" data-m="${g.mode}" data-n="${g.n}">Làm lượt mới</button><button data-act="endgame">Chọn bài khác</button></div></section>`;
  }
  const it = S.items.get(q.id), done = g.verdict, body = askView(g, q, it);
  const others = q.m ? [] : L.senses(it).filter((n) => n !== (it.s[q.i]?.v ? q.i : 0)).slice(0, 5).map((n) => L.meaning(it, n));
  const said = esc(g.typed.trim()), msg = { right: 'Đúng rồi', near: `Gần đúng, bạn gõ “${said}”`, wrong: q.options || q.opts ? 'Chưa đúng' : `Chưa đúng, bạn ${q.k === 'spell' ? 'xếp' : 'gõ'} “${said}”`, blank: 'Đáp án' }[done];
  const after = done && g.mode === 'phr' ? `<div class="after col"><p class="verdict ${done === 'right' ? '' : 'red'}" role="status">${msg}</p><div class="row"><span class="word" style="font-size:28px" lang="en">${esc(q.m.w)}</span>${sayBtn(q.m.w)}</div>${q.m.v ? `<p>${esc(q.m.v)}</p>` : ''}${q.m.e ? exHtml([[q.m.e, q.m.t]]) : ''}<button class="main" data-act="next">Câu tiếp</button></div>` : done && q.m ? `<div class="after col"><p class="verdict ${done === 'right' ? '' : 'red'}" role="status">${msg}</p><div class="row"><span class="word" style="font-size:28px" lang="en">${esc(q.m.w)}</span>${sayBtn(q.m.w)}<span class="tag">${esc(pos(q.m.p))}</span></div><p>${esc(q.m.v)}</p>${famStudy([[it.w, it.s[0]?.p ?? ''], ...it.f])}<button class="main" data-act="next">Câu tiếp</button></div>` : done ? `<div class="after col"><p class="verdict ${done === 'right' ? '' : 'red'}" role="status">${msg}</p>${q.options ? (q.k === 'guess' ? `<p class="soft">${esc(it.x.find((x) => x[0].startsWith(q.c[0]) && x[0].endsWith(q.c[2]))?.[1] ?? '')}</p>` : '') : `<div class="row"><span class="word" style="font-size:32px" lang="en">${esc(it.w)}</span>${sayBtn(it.w, it.id)}${ipaHtml(it)}</div>${q.k === 'listen' || q.k === 'cloze' ? `<p>${esc(L.meaning(it, q.i))}</p>` : ''}`}${others.length ? `<p class="soft"><b>Nghĩa khác:</b> ${esc(others.join(' / '))}</p>` : ''}<button class="main" data-act="next">Câu tiếp</button></div>` : '';
  return `<div class="col" style="max-width:760px;margin:auto"><div class="row desk"><span>${NAMES[g.mode]}, ${/learn$/.test(g.mode) ? 'bước' : 'câu'} ${g.k + 1} trên ${g.qs.length}</span></div><div class="prog"><i style="width:${100 * g.k / g.qs.length}%"></i></div><section class="sheet card" data-q="${esc(q.id)}">${body}${after}</section><div><button data-act="endgame">Thoát</button></div></div>`;
}
function gameView() {
  if (!game) return hubView();
  if (game.type === 'wait') return '<section class="sheet hero"><h1>' + (game.msg ?? 'Đang tìm hình cho bài học…') + '</h1><div><button data-act="endgame">Thoát</button></div></section>';
  if (game.type === 'choose') return chooseView();
  if (game.type === 'famlist') return famListView();
  if (game.type === 'drill') return drillView();
  const again = (act) => `<div class="row"><button class="main" data-act="${act}">Chơi lại</button><button data-act="endgame">Chọn game khác</button></div>`;
  if (game.type === 'match') {
    if (game.end) return `<section class="sheet hero"><h1>${sec(game.end)}</h1>${game.record ? '<p><b>Kỷ lục mới.</b></p>' : ''}${wrongHtml([...game.wrong])}${again('match')}</section>`;
    const btn = (side) => (id) => `<button class="${side === 'a' ? 'w' : ''} ${game.done.includes(id) ? 'gone' : game.bad?.[side] === id ? 'no' : game.sel?.[0] === side && game.sel[1] === id ? 'on' : ''}" data-act="tap" data-side="${side}" data-id="${esc(id)}">${esc(game.txt[id][side === 'a' ? 0 : 1])}</button>`;
    return `<div class="col" style="max-width:820px;margin:auto"><div class="row desk"><h1>Nối từ</h1><span id="clock" style="margin-left:auto;font-variant-numeric:tabular-nums">${sec(Date.now() - game.at)}</span></div><section class="plain match"><div>${game.a.map(btn('a')).join('')}</div><div>${game.b.map(btn('b')).join('')}</div></section><div><button data-act="endgame">Thoát</button></div></div>`;
  }
}

/* ---------- Cài đặt ---------- */
let incoming = null, installer = null; // installer: lời mời cài đặt của trình duyệt (Chrome, Edge)
const inApp = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installer = e; if (route() === 'cai-dat' && !incoming) render(); });
addEventListener('appinstalled', () => { installer = null; toast('Đã cài ứng dụng Ô Ly.'); if (route() === 'cai-dat' && !incoming) render(); });
// Giao diện sáng/tối: chọn riêng cho từng máy, không đồng bộ. index.html đặt sớm để không nháy màu khi mở app
const hostLook = self.claude ? document.documentElement.dataset.theme : undefined, darkOS = matchMedia('(prefers-color-scheme: dark)');
let theme = 'auto'; try { theme = localStorage.getItem('oly-look') ?? 'auto'; } catch { /* không cho lưu thì theo máy */ }
function paint() {
  const r = document.documentElement, t = theme === 'light' || theme === 'dark' ? theme : hostLook; if (t) r.dataset.theme = t; else delete r.dataset.theme;
  const m = $('meta[name=theme-color]'); if (m) m.content = (t ? t === 'dark' : darkOS.matches) ? '#170d2b' : '#43277f';
}
function setLook(v) { theme = v; try { if (v === 'auto') localStorage.removeItem('oly-look'); else localStorage.setItem('oly-look', v); } catch { /* chỉ giữ tới khi đóng trang */ } paint(); }
if (theme !== 'auto' || !self.claude) paint(); darkOS.addEventListener('change', () => { if (theme === 'auto' && !self.claude) paint(); });
const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'vừa xong' : m < 60 ? m + ' phút trước' : new Date(t).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }); };
const syncLine = () => Y.state.busy ? 'Đang đồng bộ…' : Y.state.error ? `<span class="red">${esc(Y.state.error)}</span>` : Y.state.last ? `Đồng bộ lần cuối: ${ago(Y.state.last)}.` : 'Chưa đồng bộ lần nào.';
function syncView() {
  if (self.claude || S.state.mode !== 'local') return '';
  if (Y.state.on) return `<section class="plain col" id="sync"><h2>Đồng bộ giữa các máy</h2><p>Đang dùng kho <b>${esc(Y.state.repo)}</b>. Sổ từ tự đồng bộ khi bạn mở app và sau khi học.</p><p id="sync-line" role="status">${syncLine()}</p><button class="main" data-act="syncnow">Đồng bộ ngay</button><button data-act="synccode">Sao chép mã kết nối cho máy khác</button><p class="soft small">Mã kết nối mở được kho sổ từ của bạn. Chỉ gửi cho chính mình và xóa tin nhắn sau khi dán.</p><button data-act="syncoff">Ngắt kết nối máy này</button></section>`;
  return `<section class="plain col" id="sync"><h2>Đồng bộ giữa các máy</h2><p class="soft">Dùng một kho GitHub riêng tư của bạn để giữ sổ từ giống nhau trên máy tính và điện thoại. Miễn phí, chỉ cài một lần.</p>
    <p><b>Máy đầu tiên</b></p><ol class="steps"><li><a href="https://github.com/new?name=o-ly-data&visibility=private" target="_blank" rel="noopener">Tạo kho o-ly-data</a>, chọn <b>Private</b>.</li><li><a href="https://github.com/settings/personal-access-tokens/new?name=O+Ly&expires_in=365&contents=write" target="_blank" rel="noopener">Tạo mã truy cập</a>: ở <b>Repository access</b> chọn <b>Only select repositories</b> rồi chọn <b>o-ly-data</b>; ở <b>Permissions</b> cần có <b>Contents: Read and write</b>.</li><li>Sao chép mã bắt đầu bằng <b>github_pat_</b> và dán vào đây.</li></ol>
    <p><b>Máy thứ hai</b>: dán mã kết nối sao chép từ máy đầu tiên.</p>
    <form class="col" data-form="sync"><label for="sync-key">Mã kết nối</label><input id="sync-key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false"><p class="red" id="sync-err" role="alert"></p><button class="main">Kết nối</button></form></section>`;
}
async function syncOn(f) {
  const btn = $('button', f), err = $('#sync-err'); err.textContent = ''; btn.disabled = true; btn.textContent = 'Đang kết nối…';
  try { await Y.connect($('input', f).value); render(); if (!Y.state.error) toast('Đã kết nối và đồng bộ.'); } catch (e) { err.textContent = e.message; btn.disabled = false; btn.textContent = 'Kết nối'; }
}
function installView() {
  if (self.claude) return '';
  const move = Y.state.on ? '' : '<p class="soft">Sổ từ nằm riêng trên từng máy. Để hai máy giống nhau, hãy bật “Đồng bộ giữa các máy” ở trên.</p>';
  if (inApp()) return `<section class="plain col"><h2>Ứng dụng</h2><p>Bạn đang dùng Ô Ly dưới dạng ứng dụng. App tự cập nhật khi có mạng.</p>${move}</section>`;
  const how = installer ? '<button class="main" data-act="install">Cài ứng dụng</button>'
    : isApple() ? '<ol class="steps"><li>Mở trang này bằng <b>Safari</b>.</li><li>Bấm nút <b>Chia sẻ</b> (hình vuông có mũi tên lên).</li><li>Chọn <b>Thêm vào MH chính</b>, rồi bấm <b>Thêm</b>.</li></ol><p class="soft">Ứng dụng trên iPhone có sổ từ riêng, tách khỏi Safari. Nếu đã có từ trong Safari, hãy bật đồng bộ hoặc tải file sao lưu trước khi cài.</p>'
    : '<ol class="steps"><li>Mở trang này bằng <b>Chrome</b>.</li><li>Bấm nút menu <b>⋮</b> ở góc trên.</li><li>Chọn <b>Cài đặt ứng dụng</b> hoặc <b>Thêm vào màn hình chính</b>.</li></ol>';
  return `<section class="plain col" id="install"><h2>Cài thành ứng dụng</h2><p class="soft">Ô Ly có biểu tượng riêng trên màn hình chính, mở toàn màn hình và dùng được khi không có mạng.</p>${how}${move}</section>`;
}
function setView() {
  const s = S.settings, sel = (id, v, o) => `<select id="${id}">${o.map(([a, t]) => `<option value="${a}" ${String(a) === String(v) ? 'selected' : ''}>${t}</option>`).join('')}</select>`, chk = (id, v) => `<input type="checkbox" id="${id}" ${v ? 'checked' : ''}>`;
  const where = { cloud: 'Sổ từ được lưu trong tài khoản claude.ai của bạn và đồng bộ giữa các thiết bị.', local: Y.state.on ? 'Sổ từ lưu trong trình duyệt này và đồng bộ qua kho GitHub của bạn.' : 'Sổ từ chỉ lưu trong trình duyệt này. Xóa dữ liệu trình duyệt là mất, hãy sao lưu thường xuyên.', none: 'Trình duyệt này không lưu được dữ liệu.', lost: 'Đang mất kết nối với nơi lưu trữ.' }[S.state.mode];
  return `<div class="two"><div class="col"><h1 class="desk">Cài đặt</h1><section class="plain">
    <div class="set"><label for="s-look">Giao diện<span class="soft small">Chọn riêng cho từng máy</span></label>${sel('s-look', theme, [['auto', 'Theo máy'], ['light', 'Sáng'], ['dark', 'Tối']])}</div>
    <div class="set"><label for="s-new">Từ mới mỗi ngày</label>${sel('s-new', s.newPerDay, [0, 5, 10, 15, 20, 30, 50].map((n) => [n, n]))}</div>
    <div class="set"><label for="s-rev">Học cả chiều Việt → Anh<span class="soft small">Bắt đầu khi đã thuộc chiều Anh → Việt</span></label>${chk('s-rev', s.reverse)}</div>
    <div class="set"><label for="s-ret">Mức nhớ mong muốn<span class="soft small">Cao hơn thì phải ôn nhiều hơn</span></label>${sel('s-ret', s.retention, [[0.8, '80%'], [0.85, '85%'], [0.9, '90%'], [0.95, '95%']])}</div>
    <div class="set"><label for="s-acc">Giọng đọc</label>${sel('s-acc', s.accent, [['us', 'Mỹ'], ['uk', 'Anh']])}</div>
    <div class="set" style="border:0"><label for="s-auto">Tự phát âm khi ôn</label>${chk('s-auto', s.autoplay)}</div></section></div>
  <div class="col"><section class="plain col"><h2>Sao lưu</h2><p class="soft">${where}</p><button data-act="export">Tải file sao lưu</button><button data-act="copy">Sao chép nội dung sao lưu</button><label for="file">Khôi phục từ file</label><input type="file" id="file" accept=".json,application/json">${incoming ? `<p>${incoming.add.length} từ mới, ${incoming.update.length} từ cập nhật, ${incoming.same} từ giữ nguyên${incoming.broken ? `, ${incoming.broken} mục lỗi bị bỏ qua` : ''}.</p><div class="row"><button class="main" data-act="apply" ${incoming.add.length + incoming.update.length ? '' : 'disabled'}>Khôi phục</button><button data-act="cancelin">Hủy</button></div>` : ''}</section>
  ${syncView()}${installView()}
  ${self.claude ? '' : '<section class="plain col"><h2>Dùng khi không có mạng</h2><p class="soft">Tải toàn bộ từ điển và kho hình, khoảng 60 MB.</p><button data-act="offline">Tải từ điển về máy</button></section>'}
  <section class="desk small"><p class="soft">Lịch ôn: FSRS. Từ điển: <a style="color:inherit" href="https://github.com/quangnd159/eve-dictionary">EVE</a>, tổng hợp từ Wiktionary (CC BY-SA 4.0), FVDP của Hồ Ngọc Đức (GPL-2.0), Tatoeba (CC BY 2.0 FR), Open English WordNet (CC BY 4.0), CEFR-J, Octanove, wordfreq, CMUdict. Hình: <a style="color:inherit" href="https://mulberrysymbols.org">Mulberry Symbols</a> © Steve Lee và <a style="color:inherit" href="https://openmoji.org">OpenMoji</a> (đều CC BY-SA 4.0), đã nén lại.${self.claude ? '' : ' Ảnh chụp và file phát âm: Wikimedia Commons, từ bạn tìm được gửi tới trang này, tác giả ghi dưới ảnh trên thẻ.'} Phần nghĩa thông dụng do AI soạn sẵn.</p></section></div></div>`;
}

/* ---------- Điều hướng, sự kiện ---------- */
const VIEWS = { 'on-tap': () => study ? studyView() : home(), 'them-tu': addView, 'so-tu': bookView, game: gameView, 'cai-dat': setView };
const route = () => { const h = location.hash.slice(1); return VIEWS[h] ? h : 'on-tap'; };
function render() {
  if (S.state.mode === 'loading') return;
  const r = route(); main.innerHTML = VIEWS[r](); P.fill(main); bookDraw();
  if (!dlg.open) picker = null;
  if ($('#pics')) mountPicker($('#pics'), { pics: add.pics ??= {}, t: add.t, word: () => add.rec.w, family: () => (add.rec.f ?? []).map((f) => f[0]), targets: () => { const p = picked(); return (p.length ? p : [0]).map((i) => ({ k: String(i), s: add.rec.s[i] })); } });
  document.querySelectorAll('nav a').forEach((a) => a.getAttribute('href') === '#' + r ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
}
let newer = false; // máy chủ đã có bản app mới hơn
function bar() { const s = $('#status'); s.textContent = S.state.error; if (!S.state.error && newer) s.innerHTML = 'App có bản mới. <button class="link" style="color:inherit" data-act="reload">Tải lại</button>'; }
async function exportFile() {
  const text = L.backup(list(), S.settings, Date.now()), d = new Date(), name = `o-ly-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
  if (self.claude) { const dl = await claude.use('downloads').catch(() => null); if (!dl) return toast('Không tải được file ở đây. Hãy dùng nút sao chép.'); return dl.save({ filename: name, data: text }).then(() => toast('Đã tạo file sao lưu.'), () => toast('Chưa lưu file sao lưu.')); }
  // Trên điện thoại: mở bảng chia sẻ để gửi file qua Zalo, Drive, AirDrop hoặc lưu vào máy
  if (matchMedia('(pointer: coarse)').matches) { const f = new File([text], name, { type: 'application/json' }); if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; /* không chia sẻ được thì tải xuống */ } } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
}
const ACT = {
  reload: () => location.reload(),
  say: (b) => say(b.dataset.w, b.dataset.id === '*' ? draftRec : S.items.get(b.dataset.id) ?? game?.recs?.[b.dataset.w]),
  look: (b) => { if (dlg.open) dlg.close(); look(b.dataset.w); },
  study: () => begin(null), studyflag: () => begin(list().filter((i) => i.flag).map((i) => i.id)),
  pic: (b) => { const on = picker.get() === b.dataset.ref; picker.set(on ? '' : b.dataset.ref); picker.el.querySelectorAll('[data-act=pic]').forEach((x) => x.setAttribute('aria-pressed', !on && x === b)); drawBy(); },
  zoom: (b) => { const im = $('img', b); if (!im?.src) return; const z = $('#zoom'); z.innerHTML = '<button type="button" aria-label="Đóng hình"><img alt="Hình minh họa phóng to"></button>'; const i = $('img', z); i.referrerPolicy = 'no-referrer'; i.src = im.src; z.showModal(); },
  pictarget: (b) => { const k = picker; k.t = b.dataset.v; k.q = $('#pic-q', k.el).value = ''; loadPics(); $('#pic-t .on', k.el)?.focus({ preventScroll: true }); },
  morepic: () => { picker.wide = true; picker.wideq = picker.q || picker.ctx().word; loadPics(); },
  picstyle: (b) => { picker.style = b.dataset.v; b.parentElement.querySelectorAll('button').forEach((x) => { x.setAttribute('aria-pressed', x === b); x.classList.toggle('on', x === b); }); loadPhotos(); },
  morephoto: () => loadPhotos(picker.page + 1), rephoto: () => loadPhotos(picker.page),
  hintq: (b) => { picker.q = $('#pic-q', picker.el).value = b.dataset.q; loadPics(); },
  photo: async (b) => {
    const k = picker, t = k.t, p = k.photos[+b.dataset.i]; b.classList.add('busy');
    try { const d = await P.shrink(await W.blob(p)); if (picker !== k) return; k.set(d, p.by, t); if (k.t === t) k.el.querySelectorAll('.pics [aria-pressed]').forEach((x) => x.setAttribute('aria-pressed', x === b)); drawBy(); toast('Đã gắn ảnh vào thẻ.'); }
    catch { toast('Không tải được ảnh này. Hãy chọn ảnh khác.'); } finally { b.classList.remove('busy'); }
  },
  ownpic: () => $('#pic-file', picker.el).click(),
  show, undo, grade: (b) => grade(+b.dataset.g), endstudy: () => { study = null; render(); },
  save: () => { const p = picked(); if (!p.length) return toast('Hãy chọn ít nhất một nghĩa.'); store(withPhr(fromRec(add.rec, p))); },
  phretry: () => phrLoad(add), phrall: (b) => { add.pall = new Set(add.pall).add(+b.dataset.i); $('#phr').innerHTML = phrPick(); },
  presave: () => { const p = picked(); openEdit(withPhr(fromRec(add.rec, p.length ? p : [0])), true); },
  manual: () => openEdit(L.cleanItem({ w: add.q, at: Date.now(), up: Date.now() }), true),
  edit: (b) => { const i = S.items.get(b.dataset.id); if (i) openEdit(i, false); },
  adds: () => { $('#e-s').insertAdjacentHTML('beforeend', rowS()); $('#e-s').lastElementChild.querySelector('[data-act]').type = 'button'; },
  addx: () => { $('#e-x').insertAdjacentHTML('beforeend', rowX()); $('#e-x').lastElementChild.querySelector('[data-act]').type = 'button'; },
  delrow: (b) => { const s = b.closest('[data-row=s]'); b.closest('[data-row]').remove(); drawTips(); if (s) loadPics(); },
  tips: (b) => { const y = draft.rec.s[+b.dataset.i]; if (!roomFor('s', 'nghĩa')) return; const k = readS().some((o) => o.k === L.keyOf(y)) ? newKey() : L.keyOf(y); addRow('#e-s', rowS({ ...y, k })); const e = y.x?.[0] && [...y.x[0].slice(0, 2), k]; if (e && !readX().some((o) => same(o[0], e[0])) && readX().length < 12) addRow('#e-x', rowX(e)); drawTips(); loadPics(); toast('Đã thêm nghĩa' + (e ? ' và câu ví dụ.' : '.')); },
  tipx: (b) => { if (!roomFor('x', 'câu ví dụ')) return; addRow('#e-x', rowX(draft.ex[+b.dataset.i])); drawTips(); toast('Đã thêm câu ví dụ.'); },
  tipc: (b) => { if (!roomFor('c', 'cụm từ')) return; addRow('#e-c', rowC(draft.ph[+b.dataset.i][0])); drawTips(); toast('Đã thêm cụm từ.'); }, addc: () => { if (roomFor('c', 'cụm từ')) addRow('#e-c', rowC()); },
  tipf: (b) => { $('#e-f').value = [...readF(), b.dataset.w].join(', '); drawTips(); },
  alltips: (b) => { draft.all = { ...draft.all, [b.dataset.v]: true }; drawTips(); }, retip: () => loadTips(), close: () => dlg.close(),
  delete: () => { const old = S.items.get(draft.it.id); dlg.close(); S.remove(old.id); if (study?.cur?.id === old.id) advance(); else render(); toast(`Đã xóa “${old.w}”.`, 'Hoàn tác', () => { S.save({ ...old, up: Date.now() }); render(); }); },
  book: (b) => { book = b.dataset.v; render(); $(`[data-act=book][data-v=${book}]`).focus(); }, map: (b) => { mapId = b.dataset.id; render(); window.scrollTo(0, 0); $('[data-act=unmap]').focus({ preventScroll: true }); }, unmap: () => { const id = mapId; mapId = ''; render(); const n = [...main.querySelectorAll('[data-id]')].find((x) => x.dataset.id === id); n?.focus({ preventScroll: true }); n?.scrollIntoView({ block: 'center' }); },
  more: () => { shown += 200; $('#rows').innerHTML = rows(); },
  match: startMatch, drill: (b) => startDrill(b.dataset.m, +b.dataset.n || 10), lesson: () => startLesson(L.fresh(list()).slice(0, 5)), endgame: () => { game = null; render(); }, tap: (b) => tapMatch(b.dataset.side, b.dataset.id),
  pick: (b) => { const c = live(); if (!c) return; c.st.pick = b.dataset.id; const o = S.items.get(b.dataset.id); c.st.typed = c.q.k === 'guess' || (c.q.k === 'pick' && c.q.dir === 'ev') ? L.meaning(o) : o.w; answer(b.dataset.id === c.q.id); },
  famlist: () => { game = { type: 'famlist', max: 60 }; render(); window.scrollTo(0, 0); }, fammore: () => { game.max += 100; render(); },
  famnext: () => { const ok = new Set(S.settings.fams ?? []); learnFam(famWords().filter((i) => !ok.has(i.id)), 2); }, famone: (b) => learnFam([S.items.get(b.dataset.id)], 1),
  famadd: (b) => { const r = game.recs[b.dataset.w], m = game.qs[game.k].row.fam.find((x) => x.w === r.w), at = r.s.findIndex((s) => s.p === m.p && s.v); S.save(fromRec(r, [Math.max(0, at)], {})); b.parentElement.innerHTML = famAdd(r.w); toast(`Đã thêm “${r.w}” vào sổ.`); },
  fpick: (b) => { const c = live(); if (!c) return; c.st.pick = b.dataset.v; answer(b.dataset.v === c.q.ans); },
  next: () => { game.k++; ready(); }, giveup: () => answer(false, 'blank'),
  tile: (b) => putLetter(+b.dataset.i), untile: () => { live()?.st.put.pop(); render(); },
  level: (b) => chooseLevel(b.dataset.l),
  review: (b) => { S.configure({ review: b.dataset.l }); render(); main.querySelector('[data-act=review].on')?.focus({ preventScroll: true }); },
  rlevel: (b) => { S.configure({ rlevel: b.dataset.l }); render(); main.querySelector('[data-act=rlevel].on')?.focus({ preventScroll: true }); },
  way: (b) => { S.configure({ way: b.dataset.l }); render(); main.querySelector('[data-act=way].on')?.focus({ preventScroll: true }); },
  nsense: (b) => { S.configure({ nsense: +b.dataset.l }); render(); main.querySelector('[data-act=nsense].on')?.focus({ preventScroll: true }); },
  hard: (b) => { S.configure({ hard: b.dataset.l }); render(); main.querySelector('[data-act=hard].on')?.focus({ preventScroll: true }); },
  flip: () => { const q = game.qs[game.k], it = S.items.get(q.id); game.shown = true; if (q.dir === 've' && S.settings.autoplay) say(it.w, it, true); render(); $('.card [data-ok="1"]')?.focus({ preventScroll: true }); window.scrollTo(0, 0); },
  self: (b) => { const q = game.qs[game.k]; if (!b.dataset.ok) { game.miss[q.id] = (game.miss[q.id] ?? 0) + 1; if ((q.again ?? 0) < 2) game.qs.push({ ...q, again: (q.again ?? 0) + 1 }); } game.k++; ready(); },
  known: async (b) => {
    const g = game, i = +b.dataset.i, r = g.cand[i]; if (g.lock) return; g.lock = true; b.disabled = true;
    S.configure({ known: [...(S.settings.known ?? []), L.idOf(r.w)].slice(-3000) });
    if (!await pull(g, i).catch(() => false)) g.cand.splice(i, 1);
    g.lock = false; if (game === g) { render(); main.querySelector(`[data-act=known][data-i="${i}"]`)?.focus(); }
  },
  learnnew: () => { if (game.lock) return; if (game.own) return startLesson(game.cand); const its = game.cand.map((r) => fromRec(r, firstSenses(r), {})); its.forEach(S.save); startLesson(its); },
  export: exportFile, copy: () => navigator.clipboard.writeText(L.backup(list(), S.settings, Date.now())).then(() => toast('Đã sao chép. Dán vào một file .json để giữ lại.'), () => toast('Trình duyệt không cho sao chép.')),
  apply: () => { const all = [...incoming.add, ...incoming.update]; all.forEach(S.save); incoming = null; render(); toast(`Đã khôi phục ${all.length} từ.`); }, cancelin: () => { incoming = null; render(); },
  syncnow: () => Y.run(), syncoff: () => { Y.disconnect(); render(); toast('Đã ngắt kết nối. Sổ từ trên máy này vẫn còn.'); },
  synccode: async () => { try { await navigator.clipboard.writeText(Y.code()); toast('Đã sao chép. Dán mã này vào app ở máy kia.'); } catch { toast('Trình duyệt không cho sao chép.'); } },
  install: async () => { const e = installer; if (!e) return; installer = null; e.prompt(); await e.userChoice.catch(() => {}); if (route() === 'cai-dat') render(); },
  offline: async (b) => { b.disabled = true; try { await D.downloadAll((k, n) => { b.textContent = `Đã tải ${Math.round(100 * k / n)}%`; }); await P.downloadAll(); b.textContent = navigator.serviceWorker?.controller ? 'Đã tải xong' : 'Tải lại trang rồi bấm lần nữa'; } catch { b.textContent = 'Lỗi mạng, bấm để thử lại'; b.disabled = false; } },
};
const FORM = { look: (f) => look($('input', f).value), quick: (f) => look($('input', f).value), answer: show, edit: saveEdit, sync: syncOn, drill: () => typeAnswer($('#ans').value) };
document.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) ACT[b.dataset.act](b); else if ($('#sug')) $('#sug').textContent = ''; });
document.addEventListener('submit', (e) => { e.preventDefault(); FORM[e.target.dataset.form]?.(e.target); });
let picT;
document.addEventListener('paste', (e) => { const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/')); if (picker && f) { e.preventDefault(); ownPic(f); } });
document.body.append(Object.assign(document.createElement('dialog'), { id: 'zoom', ariaLabel: 'Hình phóng to' }));
$('#zoom').addEventListener('click', () => $('#zoom').close()); $('#zoom').addEventListener('close', () => { $('#zoom').textContent = ''; ($('#ans') ?? $('#typed'))?.focus({ preventScroll: true }); });
dlg.addEventListener('close', () => { picker = null; dlg.textContent = ''; if ($('#pics')) render(); });
let wordT; document.addEventListener('input', (e) => { if (e.target.id === 'e-w') { clearTimeout(wordT); wordT = setTimeout(() => { if ($('#e-w')) { loadTips(); loadPics(); } }, 500); } });
document.addEventListener('input', (e) => { if (picker && e.target.closest('[data-row=s]')) drawTargets(); });
document.addEventListener('input', async (e) => {
  if (e.target.id === 'pic-q') { clearTimeout(picT); picT = setTimeout(() => { if (!picker || !picker.el.contains(e.target)) return; $('#pic-msg', picker.el).textContent = ''; const u = P.link(e.target.value); if (u) linkPic(u); else { picker.q = e.target.value.trim(); loadPics(); } }, 600); }
  if (e.target.id === 'find') { find = e.target.value; drawBook(); }
  if (e.target.id === 'q') { const v = add.q = e.target.value, w = await D.prefix(v).catch(() => []); if ($('#q')?.value === v && $('#sug') && !add.busy && document.activeElement?.id === 'q') $('#sug').innerHTML = w.map((x) => `<button data-act="look" data-w="${esc(x)}" lang="en">${esc(x)}</button>`).join(''); }
});
const SET = { 's-new': (t) => ({ newPerDay: +t.value }), 's-rev': (t) => ({ reverse: t.checked }), 's-ret': (t) => ({ retention: +t.value }), 's-acc': (t) => ({ accent: t.value }), 's-auto': (t) => ({ autoplay: t.checked }) };
document.addEventListener('change', async (e) => {
  const t = e.target; if (t.name === 'phr') { const x = add.ph.flatMap((g) => g.rows).find((y) => y[0] === t.value); if (!t.checked) add.pc.delete(t.value); else if (add.pc.size < 12) add.pc.set(t.value, x); else { t.checked = false; toast('Mỗi thẻ chứa tối đa 12 cụm từ.'); } }
  if (t.id === 's-look') setLook(t.value); if (SET[t.id]) S.configure(SET[t.id](t));
  if (t.id === 'pic-file') { ownPic(t.files[0]); t.value = ''; }
  if (t.name === 'sense' && picker && !picker.q) loadPics();
  if (t.id === 'sort') { sort = t.value; drawBook(); } if (t.id === 'extra') { extra = t.checked; drawBook(); }
  if (t.id === 'file' && t.files[0]) { try { incoming = L.restore(await t.files[0].text(), S.items); render(); } catch (x) { toast(x.message); t.value = ''; } }
});
document.addEventListener('keydown', (e) => {
  const c = !$('dialog[open]') && !e.ctrlKey && !e.metaKey && !e.altKey && live();
  if (c && c.q.k === 'spell') {
    if (e.key === 'Backspace') { e.preventDefault(); c.st.put.pop(); render(); } else if (/^[a-z]$/i.test(e.key)) { const i = c.q.t.findIndex((x, j) => x === e.key.toLowerCase() && !c.st.put.includes(j)); if (i >= 0) putLetter(i); }
    return;
  }
  if (e.target.id === 'pic-q' && e.key === 'Enter') return e.preventDefault();
  if ($('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey || route() !== 'on-tap' || !study?.cur || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if (!study.shown && !study.q && study.cur.dir === 'ev' && (e.key === ' ' || e.key === 'Enter') && e.target.tagName !== 'BUTTON') { e.preventDefault(); show(); } else if (study.shown && /^[1-4]$/.test(e.key)) { e.preventDefault(); grade(+e.key); }
});
addEventListener('hashchange', () => { if (route() !== 'so-tu') mapId = ''; if (route() !== 'game' && game?.end) game = null; render(); window.scrollTo(0, 0); if (route() === 'them-tu' && !add.busy && !add.rec) $('#q')?.focus(); });
addEventListener('beforeunload', (e) => { if (S.pending()) e.preventDefault(); });
// Dữ liệu từ thiết bị khác tới: chỉ vẽ lại khi người dùng không gõ, không ôn, không chơi
const calm = () => !$('dialog[open]') && !game && !study && route() !== 'them-tu' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '');
let loaded = false;
const boot = (d) => {
  if (d?.add) { add = d.add; draftRec = add.rec ?? null; }
  S.start((what) => { bar(); if (what === 'data' && (!loaded || calm())) { const f = !loaded && S.state.mode !== 'loading'; if (f) loaded = true; render(); if (f && route() === 'them-tu') $('#q')?.focus(); if (f) Y.start((w) => { const l = $('#sync-line'); if (l) l.innerHTML = syncLine(); if (w === 'data' && calm()) render(); }); } });
};
const hot = self.claude?.hot;
hot?.snapshot?.(() => ({ add: add.busy ? { q: add.q } : add }));
if (hot?.ready) hot.ready(boot); else boot(hot?.data);
self.speechSynthesis?.getVoices();
setInterval(() => { if (calm() && route() === 'on-tap' && loaded) render(); }, 60000);
// Thẻ trình duyệt mở lâu: khi quay lại thì hỏi máy chủ xem app đã có bản mới chưa
let tag, asked = 0;
async function fresher() {
  if (self.claude || Date.now() - asked < 60000) return; asked = Date.now();
  const r = await fetch('app.js', { method: 'HEAD', cache: 'no-store' }).catch(() => null), now = r?.ok && (r.headers.get('etag') ?? r.headers.get('last-modified')); if (!now) return;
  if (tag && now !== tag) { newer = true; bar(); } else tag = now;
}
fresher(); document.addEventListener('visibilitychange', () => { if (!document.hidden) fresher(); }); setInterval(fresher, 600000);
if (!self.claude && 'serviceWorker' in navigator && self.isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
