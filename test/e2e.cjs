// node test/e2e.cjs : chạy app thật trong Chromium, cả bản tự đặt (IndexedDB) lẫn bản claude.ai (db giả lập)
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict');
const root = path.join(__dirname, '../app'), shots = process.env.SHOTS;
const mime = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json' };
const srv = http.createServer((q, s) => { const f = path.join(root, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]); fs.readFile(f, (e, d) => { s.writeHead(e ? 404 : 200, { etag: global.TAG ?? 'a', 'content-type': mime[f.split('.').pop()] || 'text/plain' }); s.end(d); }); });
const errs = [];
const watch = (p) => { p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/ERR_|Failed to load/.test(m.text())) errs.push(m.text()); }); };
const snap = (p, n) => shots && p.screenshot({ path: `${shots}/${n}.png` });
(async () => {
  await new Promise((r) => srv.listen(0, r)); const url = `http://localhost:${srv.address().port}/`;
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 780 } }); ctx.setDefaultTimeout(8000);
  await ctx.route(/wikimedia|googleapis|gstatic|bing\.net/, (r) => r.abort());
  let busy = true; const asked = [], acao = { 'access-control-allow-origin': '*' };
  await ctx.route(/commons\.wikimedia\.org\/w\/api/, (r) => { const q = new URL(r.request().url()).searchParams; asked.push(q.get('gsrsearch')); if (busy) { busy = false; return r.fulfill({ status: 429, headers: acao, body: 'busy' }); } r.fulfill({ headers: acao, json: { query: { pages: Array.from({ length: 12 }, (_, i) => ({ index: i, title: `File:Photo ${q.get('gsroffset')}-${i}.jpg`, imageinfo: [{ mime: 'image/jpeg', thumburl: `https://upload.wikimedia.org/p${i}.png`, descriptionurl: 'https://commons.wikimedia.org/wiki/File:P.jpg', extmetadata: { Artist: { value: '<a href="#">Lan <b>Anh</b></a>' }, LicenseShortName: { value: 'CC BY-SA 4.0' } } }] })) } } }); });
  await ctx.route(/upload\.wikimedia\.org\/p\d/, (r) => r.fulfill({ headers: { ...acao, 'content-type': 'image/png' }, body: fs.readFileSync(path.join(root, 'icon-192.png')) }));
  await ctx.addInitScript(() => { let off = +localStorage.off || 0; const R = Date; self.__skip = (ms) => { off += ms; localStorage.off = off; }; self.Date = class extends R { constructor(...a) { a.length ? super(...a) : super(R.now() + off); } static now() { return R.now() + off; } }; });
  const p = await ctx.newPage(); watch(p); await p.goto(url);
  const noWide = async (n) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'tràn ngang: ' + n);
  await p.getByText('Trang đầu của sổ từ').waitFor(); await snap(p, 'm-empty');
  // Tra và lưu
  await p.goto(url + '#game'); await p.getByText('sổ chưa có từ nào có họ từ').waitFor(); await p.goto(url + '#on-tap');
  const addWord = async (w, save = true) => { await p.goto(url + '#them-tu'); await p.fill('#q', w); await p.press('#q', 'Enter'); if (save) { await p.click('[data-act=save]'); await p.getByText('Đã thêm').waitFor(); } };
  await addWord('enviroment', false); await p.locator('.chips button', { hasText: /^environment$/ }).click(); await p.locator('.word', { hasText: 'environment' }).waitFor(); await p.click('[data-act=save]');
  await addWord('went', false); await p.getByText('là một dạng của từ').waitFor(); assert.equal(await p.locator('.word').textContent(), 'go'); await p.click('[data-act=save]');
  await addWord('resilient', false); await p.locator('.word').waitFor(); await snap(p, 'm-add'); await noWide('thêm từ'); assert.match(await p.locator('main').innerText(), /kiên cường[\s\S]*Children are often[\s\S]*resilience/); await p.click('[data-act=save]');
  // Ảnh chụp: kho bận rồi thử lại, xem thêm, tìm theo nghĩa, chọn, ghi tác giả
  await addWord('river', false); await p.locator('.photos img').first().waitFor().catch(() => {}); if (await p.locator('[data-act=rephoto]').count()) { await p.click('[data-act=rephoto]'); await p.locator('.photos img').first().waitFor(); }
  await p.click('[data-act=morephoto]'); await p.locator('.photos img').nth(20).waitFor({ state: 'attached' }); await p.locator('.hintq').first().click(); await p.waitForTimeout(300); assert.match(asked.at(-1), /^river \w+ filetype/);
  await p.locator('.photos button').nth(1).click(); await p.getByText('Đã gắn ảnh vào thẻ').waitFor(); await p.locator('#hints').scrollIntoViewIfNeeded(); await snap(p, 'm-photo'); await noWide('ảnh chụp'); await p.click('[data-act=save]');
  await p.goto(url + '#on-tap'); await p.click('[data-act=study]'); await p.evaluate(() => 0); await p.goto(url + '#so-tu'); await p.locator('.list button', { hasText: 'river' }).click(); await p.locator('#e-pics [aria-pressed=true] img[src^="data:image/jpeg"]').waitFor();
  const it = await p.evaluate(() => new Promise((ok) => { const r = indexedDB.open('o-ly', 1); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('c:river'); g.onsuccess = () => ok(g.result); }; })); assert.deepEqual(it.by, ['Lan Anh', 'CC BY-SA 4.0', 'https://commons.wikimedia.org/wiki/File:P.jpg']); await p.click('[data-act=delete]'); await p.goto(url + '#on-tap'); await p.click('[data-act=endstudy]');
  // Ảnh Bing theo từ khóa: nhiều cụm, bỏ ảnh trùng và cụm không có ảnh, hết Bing thì sang Wikimedia
  const png2 = fs.readFileSync(path.join(root, 'icon-192.png')), bq = [];
  const bingRoute = (r) => { const q = new URL(r.request().url()).searchParams.get('q'); bq.push(q); if (/photo|example/.test(q)) return r.fulfill({ status: 404, headers: acao, body: '' }); r.fulfill({ headers: { ...acao, 'content-type': 'image/png' }, body: Buffer.concat([png2, Buffer.from(/real life|close up/.test(q) ? 'same' : q)]) }); };
  await ctx.route(/mm\.bing\.net\/th/, bingRoute);
  await addWord('mortgage', false); await p.locator('.photos [title=mortgage]').waitFor(); assert.ok(bq.length === 12 && bq.every((q) => q.startsWith('mortgage'))); const n1 = await p.locator('.photos img').count(); assert.ok(n1 < 12 && n1 > 6); assert.ok(bq.some((q) => /loan|property|house/.test(q)));
  await p.locator('.photos').scrollIntoViewIfNeeded(); await snap(p, 'm-bing'); await noWide('ảnh Bing');
  await p.click('[data-act=morephoto]'); await p.waitForFunction((n) => document.querySelectorAll('.photos img').length > n, n1); await p.click('[data-act=morephoto]'); await p.waitForFunction((n) => document.querySelectorAll('.photos img').length > n + 12, n1); assert.ok(new Set(bq).size === bq.length && bq.length > 25); await p.locator('[data-act=morephoto]:not([hidden])').waitFor(); const n2 = await p.locator('.photos img').count(); await p.click('[data-act=morephoto]'); await p.waitForFunction((n) => document.querySelectorAll('.photos img').length === n + 12, n2);
  await p.click('[data-v=drawn]'); await p.locator('.photos [title="mortgage cartoon"]').waitFor(); assert.equal(await p.locator('.photos [title=mortgage]').count(), 0); await p.click('[data-v=all]'); await p.locator('.photos [title=mortgage]').waitFor();
  await p.locator('.photos [title=mortgage]').click(); await p.locator('.photos [title=mortgage][aria-pressed=true]').waitFor(); await p.locator('.pics:not(.photos) img').first().waitFor();
  assert.match(await p.locator('#pic-by').innerText(), /Bing, mortgage/); await p.locator('.photos [title="mortgage"]').click(); await p.getByText('Đã gắn ảnh vào thẻ').waitFor();
  await ctx.unroute(/mm\.bing\.net\/th/, bingRoute);
  // Dán link ảnh: trang không cho sao chép (lưu link), trang cho sao chép (lưu bản thu nhỏ), link hỏng
  const png = fs.readFileSync(path.join(root, 'icon-192.png'));
  await ctx.route(/gstatic\.com\/images|open\.test|dead\.test/, (r) => { const u = r.request().url(); if (u.includes('dead')) return r.fulfill({ status: 404, body: '' }); r.fulfill({ headers: { 'content-type': 'image/png', 'access-control-allow-origin': u.includes('open.test') ? '*' : 'https://none.test' }, body: png }); });
  await addWord('mortgage', false); await p.locator('.word').waitFor(); const G = 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcTWzAR&s';
  await p.fill('#pic-q', 'https://dead.test/a.jpg'); await p.getByText('Không mở được ảnh từ link này').waitFor(); assert.ok(!asked.some((q) => q.startsWith('http')));
  await p.fill('#pic-q', 'https://open.test/a.png'); await p.locator('.pics [aria-pressed=true] img[src^="data:image/jpeg"]').waitFor();
  await p.fill('#pic-q', G); await p.locator(`.pics [aria-pressed=true] img[src="${G}"]`).waitFor(); await p.locator('#pic-msg').scrollIntoViewIfNeeded(); await snap(p, 'm-link'); await noWide('link ảnh');
  await p.click('[data-act=presave]'); await p.locator(`#e-pics [aria-pressed=true] img[src="${G}"]`).waitFor(); await p.click('dialog [data-act=close]'); await p.waitForTimeout(200); // trang vẽ lại sau khi đóng hộp thoại
  // Hình: gợi ý theo nghĩa, tìm, chọn, ảnh riêng
  await addWord('apple', false); await p.locator('.pics img[src]').first().waitFor(); await p.locator('.pics').first().scrollIntoViewIfNeeded(); await p.locator('.pics button').first().click(); assert.equal(await p.locator('.pics [aria-pressed=true]').count(), 1); await p.waitForTimeout(300); await snap(p, 'm-pics'); await noWide('hình');
  await p.fill('#pic-q', 'cat'); await p.locator('.pics img[alt=cat]').first().waitFor(); assert.equal(await p.locator('.pics [aria-pressed=true]').count(), 1); await p.locator('.photos img').first().waitFor(); await p.click('[data-act=save]'); await p.getByText('Đã thêm “apple”').waitFor();
  await p.goto(url + '#so-tu'); await p.locator('.list button', { hasText: 'apple' }).click(); await p.locator('#e-pics [aria-pressed=true] img[src]').waitFor();
  await p.setInputFiles('#pic-file', path.join(root, 'icon-512.png')); await p.getByText('Đã gắn ảnh').waitFor(); await p.click('dialog .main'); await p.getByText('Đã lưu thẻ').waitFor(); await p.waitForTimeout(300); await p.reload(); await p.locator('.list button', { hasText: 'apple' }).click(); await p.locator('#e-pics [aria-pressed=true] img[src^="data:image/jpeg"]').waitFor(); await p.click('[data-act=delete]');
  // Từ nhiều nghĩa: mỗi nghĩa một hình, lưu, sửa, xóa nghĩa đầu thì hình đi theo đúng nghĩa
  await addWord('light', false); await p.locator('.word', { hasText: 'light' }).waitFor(); assert.equal(await p.locator('#pic-t button').count(), 0); await p.locator('[name=sense]').nth(8).check(); await p.locator('#pic-t button').nth(1).waitFor();
  await p.locator('#pics .pics:not(.photos) button').first().click(); await p.locator('#pic-t button').nth(0).filter({ hasText: '✓' }).waitFor(); const r1 = await p.locator('#pics .pics [aria-pressed=true]').getAttribute('data-ref');
  await p.locator('#pic-t button').nth(1).click(); await p.fill('#pic-q', 'feather'); await p.locator('#pics .pics img[alt=feather]').first().waitFor(); assert.equal(await p.locator('#pics .pics [aria-pressed=true]').count(), 0); await p.locator('#pics .pics img[alt=feather]').first().click(); const r2 = await p.locator('#pics .pics [aria-pressed=true]').getAttribute('data-ref'); await p.locator('#pic-t').scrollIntoViewIfNeeded(); await snap(p, 'm-two'); await noWide('hai hình'); await p.click('[data-act=save]'); await p.getByText('Đã thêm “light”').waitFor(); await p.waitForTimeout(400);
  const light = () => p.evaluate(() => new Promise((ok) => { const r = indexedDB.open('o-ly', 1); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('c:light'); g.onsuccess = () => ok(g.result); }; }));
  { const i = await light(); assert.equal(i.pic, r1); assert.equal(i.s[1].pic, r2); assert.equal(i.s[1].v, 'nhẹ'); assert.ok(i.x.some((e) => e[2] === i.s[1].k)); }
  await p.goto(url + '#so-tu'); await p.reload(); await p.locator('.list button', { hasText: 'light' }).click(); await p.locator('#e-pics #pic-t button').nth(1).filter({ hasText: '✓' }).waitFor(); await snap(p, 'm-two-edit'); await p.locator('#e-s [data-act=delrow]').first().click(); await p.locator(`#e-pics .pics [data-ref="${r2}"][aria-pressed=true]`).waitFor(); await p.click('dialog .main'); await p.getByText('Đã lưu thẻ').waitFor(); await p.waitForTimeout(400); { const i = await light(); assert.equal(i.s[0].v, 'nhẹ'); assert.equal(i.pic, r2); assert.ok(!i.s[0].pic); }
  await p.locator('.list button', { hasText: 'light' }).click(); await p.click('[data-act=delete]'); await p.waitForTimeout(200);
  for (const w of ['decide', 'bank', 'achieve']) await addWord(w);
  // Sửa thẻ: gợi ý nghĩa, câu, họ từ từ từ điển; thêm xong không mất phần đang sửa
  await p.goto(url + '#so-tu'); await p.locator('.list button', { hasText: 'bank' }).click(); await p.locator('#t-s .tip').first().waitFor(); await p.fill('#e-n', 'ghi chú đang viết'); { const v = await p.locator('#e-s .v2').count(), tip = await p.locator('#t-s .tip .v').first().innerText(); await snap(p, 'm-edit');
    await p.click('[data-act=alltips][data-v=t-s]'); assert.ok(await p.locator('#t-s .tip').count() > 3); await p.locator('#t-s .tip button').first().click(); assert.equal(await p.locator('#e-s .v2').count(), v + 1); assert.equal(await p.locator('#e-s .v2').last().inputValue(), tip); assert.ok(!(await p.locator('#t-s .tip .v').allInnerTexts()).includes(tip)); await p.waitForTimeout(150); await snap(p, 'm-edit2');
    const x = await p.locator('#e-x [data-row]').count(); await p.locator('#t-x .tip button').first().click(); assert.equal(await p.locator('#e-x [data-row]').count(), x + 1); await p.locator('#t-x').scrollIntoViewIfNeeded(); await snap(p, 'm-edit3');
    assert.ok((await p.locator('#e-x textarea').first().boundingBox()).width > 200);
    await p.locator('#e-s [data-act=delrow]').last().click(); assert.ok((await p.locator('#t-s .tip .v').allInnerTexts()).includes(tip)); await p.locator('#t-s .tip', { hasText: tip }).first().locator('button').click();
    const fam = p.locator('#t-f button'); if (await fam.count()) { const w = await fam.first().getAttribute('data-w'); await fam.first().click(); assert.ok((await p.inputValue('#e-f')).includes(w)); }
    assert.equal(await p.inputValue('#e-n'), 'ghi chú đang viết'); assert.ok(await p.evaluate(() => { const d = document.querySelector('dialog'); return d.scrollWidth <= d.clientWidth; })); await p.click('dialog .main'); await p.getByText('Đã lưu thẻ').waitFor(); await p.locator('.list button', { hasText: 'bank' }).click(); assert.equal(await p.locator('#e-s .v2').count(), v + 1); assert.equal(await p.locator('#e-s .v2').last().inputValue(), tip); await p.click('dialog [data-act=close]'); await p.waitForTimeout(200); }
  await addWord('decide', false); await p.getByText('Từ này đã có trong sổ').waitFor();
  await p.fill('#q', 'reli'); await p.locator('#sug button').first().waitFor(); assert.match(await p.locator('#sug').innerText(), /religion|religious/);
  // Tự điền
  await addWord('zzqxw', false); await p.click('[data-act=manual]'); await p.click('dialog .main'); await p.getByText('Cần ít nhất một nghĩa').waitFor();
  await p.fill('dialog .v2', '<img src=x onerror=window.bad=1>'); await p.click('dialog .main'); await p.getByText('Đã thêm').waitFor();
  await p.goto(url + '#so-tu'); await p.fill('#find', 'quyet dinh'); assert.equal(await p.locator('.list li').count(), 1); await p.fill('#find', ''); assert.equal(await p.locator('.list li').count(), 7); await snap(p, 'm-book'); await noWide('sổ từ');
  assert.equal(await p.evaluate(() => window.bad), undefined);
  // Ôn
  await p.reload(); await p.goto(url + '#on-tap'); await p.locator('.big', { hasText: '7' }).waitFor(); await snap(p, 'm-home');
  await p.click('[data-act=study]'); await snap(p, 'm-front'); await p.click('[data-act=show]');
  { const fam = p.locator('.fam li'); await p.waitForFunction(() => ![...document.querySelectorAll('.fam li')].some((x) => x.textContent.endsWith('…'))); const t = await fam.allInnerTexts(); console.log('họ từ:', t.join(' | ')); assert.ok(t.length && t.every((x) => !/chưa/.test(x))); await fam.last().scrollIntoViewIfNeeded(); await snap(p, 'm-fam'); }
  await snap(p, 'm-back'); await noWide('mặt sau');
  const w1 = await p.locator('.word').textContent(); await p.click('[data-g="1"]'); await p.click('[data-act=undo]'); assert.equal(await p.locator('.word').textContent(), w1);
  await p.click('[data-act=show]'); await p.click('[data-g="4"]');
  for (let i = 0; i < 6; i++) { await p.keyboard.press('Space'); await p.locator('.rates').waitFor(); await p.keyboard.press('4'); }
  await p.getByText('Xong lượt ôn này').waitFor();
  // Game
  await p.goto(url + '#game'); await p.click('[data-act=match]'); await snap(p, 'm-match'); await noWide('nối từ');
  const ids = await p.locator('[data-side=a]').evaluateAll((x) => x.map((e) => e.dataset.id)); assert.equal(ids.length, 6);
  await p.click(`[data-side=a][data-id="${ids[0]}"]`); await p.click(`[data-side=b][data-id="${ids[1]}"]`); await p.waitForTimeout(600);
  for (const id of ids) { await p.click(`[data-side=a][data-id="${id}"]`); await p.click(`[data-side=b][data-id="${id}"]`); }
  await p.getByText('Từ cần xem lại').waitFor(); await p.click('[data-act=endgame]');
  await snap(p, 'm-hub'); await noWide('luyện tập'); await p.click('[data-m=quiz]'); for (let i = 0; i < 7; i++) { await p.locator('.opts button').first().click(); if (!i) await snap(p, 'm-quiz'); await p.click('[data-act=next]'); }
  await p.getByText(/Đúng \d trên 7 câu/).waitFor();
  // Các dạng mới: trả lời đúng theo dữ liệu đã lưu, riêng câu đầu của mỗi dạng bỏ qua
  const db = async () => { for (let a = await read(), b; ; a = b) { await p.waitForTimeout(150); b = await read(); if (JSON.stringify(a) === JSON.stringify(b)) return b; } }; // đợi app ghi xong
  const read = () => p.evaluate(() => new Promise((ok) => { const r = indexedDB.open('o-ly', 1); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').getAll(); g.onsuccess = () => ok(g.result.filter((x) => x.w)); }; }));
  const solve = async () => { // trả lời đúng câu đang hiện
    if (await p.locator('[data-act=flip]').count()) { await p.click('[data-act=flip]'); await p.click('[data-ok="1"]'); return false; }
    const id = await p.locator('.card').getAttribute('data-q'), it = (await db()).find((i) => i.id === id);
    if (await p.locator('.opts').count()) await p.click(`.opts [data-id="${id}"]`);
    else if (await p.locator('.tiles').count()) { for (const c of it.w.toLowerCase().replace(/[^a-z]/g, '')) await p.keyboard.press(c); }
    else { await p.fill('#ans', it.w); await p.keyboard.press('Enter'); }
    await p.getByText('Đúng rồi').waitFor();
  };
  for (const m of ['test', 'listen', 'cloze', 'spell']) {
    await p.goto(url + '#game'); if (await p.locator('.card,.hero').count()) await p.click('[data-act=endgame]');
    await p.click(`[data-m=${m}]`); await snap(p, 'm-' + m); await noWide(m); let n = 0;
    while (!(await p.getByText(/Đúng \d+ trên/).count())) { if (!n++ && await p.locator('[data-act=giveup]').count()) { await p.click('[data-act=giveup]'); if (m !== 'test') await snap(p, 'm-' + m + '2'); } else await solve(); await p.click('[data-act=next]'); }
    console.log(m, n, await p.locator('.hero h1').innerText()); if (m === 'test') await snap(p, 'm-test2');
  }
  await p.click('[data-act=endgame]');
  global.TAG = 'b'; await p.evaluate(() => { __skip(61000); document.dispatchEvent(new Event('visibilitychange')); }); await p.getByText('App có bản mới').waitFor(); await p.click('[data-act=reload]'); await p.locator('.games').first().waitFor(); assert.equal(await p.getByText('App có bản mới').count(), 0);
  // Hình trong bài: to, không kèm dòng nguồn, bấm để phóng to, đóng rồi vẫn làm bài tiếp
  await p.goto(url + '#so-tu'); for (const w of await p.locator('.list b').allInnerTexts()) { await p.locator('.list button', { has: p.locator('b', { hasText: new RegExp('^' + w + '$') }) }).click(); await p.setInputFiles('#pic-file', path.join(root, 'icon-512.png')); await p.locator('#e-pics [aria-pressed=true] img[src^="data:image/jpeg"]').waitFor(); await p.click('dialog .main'); await p.waitForTimeout(150); }
  await p.goto(url + '#game'); await p.locator('[data-m=spell]').first().click(); { await p.locator('.card .zoom').waitFor();
    const bx = await p.locator('.card .zoom').first().boundingBox(); assert.ok(bx.width > 250 && bx.height >= 180); assert.equal(await p.locator('.card figcaption, .card a[href*=bing]').count(), 0); await snap(p, 'm-big'); await noWide('hình lớn');
    await p.locator('.card .zoom').first().click(); await p.locator('#zoom img[src]').waitFor(); await snap(p, 'm-zoom'); await p.click('#zoom'); await p.locator('#zoom img').waitFor({ state: 'detached' }); assert.ok(await p.locator('.card').count()); await p.click('[data-act=endgame]').catch(() => {}); await p.goto(url + '#game'); await p.reload(); }
  // Họ từ: chọn đáp án đầu tiên hoặc bỏ qua, điểm cuối bài phải khớp số câu đúng đã thấy
  await p.click('[data-m=fam]'); await p.locator('.card').waitFor(); { let good = 0, all = 0; const ks = new Set();
    while (await p.locator('.card').count()) { const k = await p.locator('.card h2').innerText(), kind = k.startsWith('Chọn') ? 'fill' : k.startsWith('Từ nào') ? 'mean' : k.startsWith('Viết') ? 'type' : 'pos'; if (!ks.has(kind)) { ks.add(kind); await snap(p, 'm-f' + kind); } await noWide('họ từ'); if (await p.locator('.opts').count()) await p.locator('.opts button').first().click(); else await p.click('[data-act=giveup]'); await p.locator('.verdict').waitFor(); all++; if (await p.getByText('Đúng rồi').count()) good++; if (all === 1) { await p.waitForTimeout(200); await p.screenshot({ path: shots ? shots + '/m-fafter.png' : undefined, fullPage: true }); assert.ok(await p.locator('.fam li').count() > 1); } await p.click('[data-act=next]'); }
    assert.equal(await p.locator('.hero h1').innerText(), `Đúng ${good} trên ${all} câu`); assert.ok(all >= 5); console.log('họ từ', all, [...ks].join()); await snap(p, 'm-fend'); await p.click('[data-act=endgame]'); }
  // Học họ từ: chọn từ, xem cả họ, thêm một từ vào sổ, sai thì gặp lại, học xong được đánh dấu
  await p.click('[data-act=famlist]'); await snap(p, 'm-flist'); await noWide('chọn họ từ'); await p.locator('.list button', { hasText: 'decide' }).first().click(); await p.locator('.famcard').nth(2).waitFor(); await snap(p, 'm-flearn'); await noWide('học họ từ'); { await p.screenshot({ path: shots ? shots + '/m-flearn-full.png' : undefined, fullPage: true });
    const w = await p.locator('[data-act=famadd]').first().getAttribute('data-w'); await p.locator('[data-act=famadd]').first().click(); await p.getByText('Đã có trong sổ').first().waitFor(); assert.ok((await db()).some((x) => x.w === w)); await p.click('.card [data-act=next]'); let n = 0, missed = 0;
    while (await p.locator('.card').count()) { if (await p.locator('.opts').count()) await p.locator('.opts button').first().click(); else await p.click('[data-act=giveup]'); await p.locator('.verdict').waitFor(); if (await p.locator('.verdict.red').count()) missed++; await p.click('[data-act=next]'); assert.ok(++n < 30); }
    assert.ok(n >= 4); console.log('học họ từ', n, 'sai', missed); assert.match(await p.locator('.hero h1').innerText(), /Đã học họ từ của decide/); await snap(p, 'm-flend'); await p.click('[data-act=famlist]'); assert.equal(await p.locator('.list button', { hasText: 'decide' }).locator('.tag', { hasText: 'Đã học' }).count(), 1); await p.click('[data-act=famnext]'); await p.locator('.famcard').nth(1).waitFor(); await p.click('[data-act=endgame]'); await p.goto(url + '#so-tu'); await p.locator('.list button', { has: p.locator('b', { hasText: new RegExp('^' + w + '$') }) }).click(); await p.click('[data-act=delete]'); await p.goto(url + '#game'); }
  // Học từ mới theo trình độ: chọn, đổi từ đã biết, sai một lần, học xong vào lịch ôn
  const had = (await db()).length; await p.click('[data-act=level]'); await p.locator('.list.new li').nth(4).waitFor(); await p.click('[data-act=level][data-l=A2]'); await p.locator('.list.new li').nth(4).waitFor();
  const w0 = await p.locator('.list.new b').first().innerText(); await p.locator('[data-act=known]').first().click(); await p.waitForFunction((w) => document.querySelector('.list.new b')?.textContent !== w, w0); await snap(p, 'm-level'); await noWide('chọn từ');
  const five = await p.locator('.list.new b').allInnerTexts(); assert.ok(!five.includes(w0)); await p.click('[data-act=learnnew]'); await snap(p, 'm-intro'); let steps = 0, missed = '';
  while (!(await p.getByText('Đã học 5 từ').count())) {
    if (!(await p.locator('.opts,.tiles,#ans').count())) await p.click('[data-act=next]');
    else { if (!missed && await p.locator('.tiles').count()) { missed = await p.locator('.card h2').innerText(); await p.click('[data-act=giveup]'); } else await solve(); await p.click('[data-act=next]'); }
    assert.ok(++steps < 30);
  }
  await snap(p, 'm-learned'); { const now = await db(), got = now.filter((i) => five.includes(i.w)); assert.equal(now.length, had + 5); assert.ok(got.every((i) => i.srs.ev.reps === 1)); assert.deepEqual(got.map((i) => i.log[0][2]).sort(), [2, 3, 3, 3, 3]); console.log('học', five.join(', '), steps, 'bước'); }
  await p.click('[data-act=endgame]');
  // Các cách học còn lại
  let hue = 0; await ctx.route(/mm\.bing\.net\/th/, (r) => r.fulfill({ headers: { ...acao, 'content-type': 'image/svg+xml' }, body: `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect width="320" height="240" fill="hsl(${hue += 37} 80% 50%)"/></svg>` }));
  for (const [way, hard] of [['cards', 'mid'], ['context', 'mid'], ['sound', 'mid'], ['picture', 'hard'], ['steps', 'hard'], ['shuffle', 'mid']]) {
    await p.click('[data-act=level]'); await p.locator('.list.new li').nth(4).waitFor(); await p.click(`[data-act=way][data-l=${way}]`); await p.click(`[data-act=hard][data-l=${hard}]`); if (way === 'cards') { await snap(p, 'm-way'); await noWide('cách học'); }
    five.push(...await p.locator('.list.new b').allInnerTexts()); await p.click('[data-act=learnnew]'); await p.locator('.card').waitFor(); const kinds = new Set(); let n = 0;
    while (!(await p.getByText('Đã học 5 từ').count())) {
      const k = await p.evaluate(() => document.querySelector('.card h2')?.textContent.slice(0, 20) ?? ''); if (!kinds.has(k)) { kinds.add(k); if (n < 12 && /Từ tô|Bạn vừa|Hình này/.test(k)) await snap(p, 'm-' + way); }
      if (await p.locator('.opts,.tiles,#ans,[data-act=flip]').count()) { if (way === 'cards' && n === 1) { await p.click('[data-act=flip]'); await snap(p, 'm-cards'); await p.click('[data-ok=""]'); n++; continue; } if (await solve() === false) { n++; continue; } }
      await noWide(way); await p.click('[data-act=next]'); assert.ok(++n < 45);
    }
    console.log(way, hard, n, 'bước'); await p.click('[data-act=endgame]');
  }
  { const d = await db(), mine = d.filter((i) => five.includes(i.w)); assert.equal(mine.length, 35); assert.ok(mine.every((i) => i.srs.ev)); assert.equal(mine.filter((i) => i.pic.startsWith('data:image/jpeg')).length, 5); }
  for (const w of five) { await p.goto(url + '#so-tu'); await p.fill('#find', w); await p.locator('.list button').filter({ has: p.locator(`b:text-is("${w}")`) }).click(); await p.click('[data-act=delete]'); }
  await p.fill('#find', '');
  await p.goto(url + '#on-tap'); if (await p.locator('[data-act=endstudy]').count()) await p.click('[data-act=endstudy]'); await p.click('[data-act=studyflag]'); await p.click('[data-act=show]'); await p.click('[data-g="3"]');
  // Chiều ngược sau một ngày
  await p.click('[data-act=endstudy]').catch(() => {}); await p.evaluate(() => __skip(864e5)); await p.reload(); await p.click('[data-act=study]');
  for (let i = 0; i < 12 && !(await p.locator('#typed').count()); i++) { await p.click('[data-act=show]'); await p.click('[data-g="4"]'); }
  await p.fill('#typed', 'zzz'); await snap(p, 'm-type'); await p.press('#typed', 'Enter'); await p.getByText('Chưa đúng').waitFor();
  // Các cách ôn ngoài flashcard: đúng thì gợi ý "Được", sai thì gợi ý "Quên", bấm đánh giá là ghi vào lịch ôn
  await p.click('[data-act=endstudy]'); const logs = async () => (await db()).reduce((n, i) => n + i.log.length, 0);
  for (const way of ['mix', 'pick', 'type', 'listen', 'cloze', 'spell', 'card']) {
    await p.evaluate(() => __skip(900 * 864e5)); await p.reload(); await p.click(`[data-act=review][data-l=${way}]`);
    if (way === 'mix') { await p.click('[data-act=rlevel][data-l=hard]'); await p.click('[data-act=rlevel][data-l=auto]'); await p.locator('.hero').scrollIntoViewIfNeeded(); await snap(p, 'm-review'); await p.getByText('Xáo trộn', { exact: true }).waitFor(); } await noWide('cách ôn');
    const was = await logs(); await p.click('[data-act=study]');
    if (way === 'mix') { for (let i = 0; i < 6; i++) { const flash = await p.locator('[data-act=show],#typed').count(); if (await p.locator('[data-act=show]').count()) await p.click('[data-act=show]'); else if (flash) await p.press('#typed', 'Enter'); else await solve(); await p.click('[data-g="3"]'); await p.waitForTimeout(120); } assert.equal(await logs(), was + 6); await p.click('[data-act=endstudy]'); continue; }
    if (way === 'card') { assert.ok(await p.locator('[data-act=show],#typed').count()); await p.click('[data-act=endstudy]'); continue; }
    await p.locator('.opts,.tiles,#ans').waitFor(); await snap(p, 'm-r-' + way); await noWide(way); await solve(); assert.ok(await p.locator('.rates .r3.hint').count()); await p.click('[data-g="3"]');
    await p.locator('.opts,.tiles,#ans').waitFor(); if (await p.locator('.opts').count()) { for (let i = 0; i < 1; i++) await p.locator('.opts button').first().click(); } else await p.click('[data-act=giveup]');
    await p.locator('.rates').waitFor(); if (way !== 'pick' && way !== 'mix') assert.ok(await p.locator('.rates .r1.hint').count()); if (way === 'spell') await snap(p, 'm-r-back'); await p.keyboard.press('1');
    await p.click('[data-act=undo]'); await p.locator('.opts,.tiles,#ans').waitFor(); await p.waitForTimeout(150); assert.equal(await logs(), was + 1); await p.click('[data-act=endstudy]');
  }
  console.log('cách ôn đạt');
  // Sao lưu, xóa, khôi phục
  await p.goto(url + '#cai-dat'); await snap(p, 'm-set'); await noWide('cài đặt'); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act=export]')]); const file = await dl.path();
  await p.goto(url + '#so-tu'); await p.locator('.list button', { hasText: 'bank' }).click(); await snap(p, 'm-edit'); await p.click('[data-act=delete]'); await p.getByText('Đã xóa').waitFor();
  await p.goto(url + '#cai-dat'); await p.setInputFiles('#file', file); await p.getByText('1 từ mới').waitFor(); await p.click('[data-act=apply]'); await p.goto(url + '#so-tu'); assert.equal(await p.locator('.list li').count(), 7);
  // Mất mạng
  await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await p.waitForTimeout(500); await ctx.setOffline(true); srv.closeAllConnections(); await p.reload(); await p.goto(url + '#so-tu'); assert.equal(await p.locator('.list li').count(), 7); await ctx.setOffline(false);
  // claude.ai: db giả lập, hai thiết bị, lỗi ghi tạm thời
  const c2 = await b.newContext({ viewport: { width: 1180, height: 760 }, serviceWorkers: 'block' }); await c2.route(/wikimedia|googleapis|gstatic/, (r) => r.abort());
  await c2.addInitScript(() => {
    const K = 'fakedb', rd = () => JSON.parse(localStorage[K] || '{}'), subs = []; let fail = 2;
    const wr = (f) => { const d = rd(); f(d); localStorage[K] = JSON.stringify(d); subs.forEach((s) => s()); };
    addEventListener('storage', () => subs.forEach((s) => s()));
    const meta = { fromCache: false }, doc = (k) => ({ set: async (v) => { if (fail-- > 0) throw { code: 'unavailable' }; wr((d) => { d[k] = v; }); }, delete: async () => wr((d) => { delete d[k]; }), onSnapshot: (n) => { const f = () => n({ exists: k in rd(), data: () => rd()[k], metadata: meta }); subs.push(f); setTimeout(f, 20); } });
    const db = { doc, collection: (c) => ({ doc: (i) => doc(c + '/' + i), onSnapshot: (n) => { const f = () => n({ docs: Object.entries(rd()).filter(([k]) => k.startsWith(c + '/')).map(([k, v]) => ({ id: k.slice(c.length + 1), data: () => v })), metadata: meta }); subs.push(f); setTimeout(f, 20); } }) };
    self.claude = { use: async (n) => ({ db, user: { id: async () => 'u1' } })[n] ?? null };
  });
  const d1 = await c2.newPage(), d2 = await c2.newPage(); watch(d1); watch(d2); await d1.goto(url); await d2.goto(url); await d2.getByText('Trang đầu').waitFor();
  await snap(d1, 'd-empty'); await d1.click('[data-act=look][data-w=resilient]'); await d1.fill('#pic-q', 'tree'); await d1.locator('.pics img[alt=tree]').first().click(); await d1.click('[data-act=save]');
  await d2.locator('.big', { hasText: '1' }).waitFor({ timeout: 8000 }); await snap(d2, 'd-home');
  await d2.click('[data-act=study]'); await d2.click('[data-act=show]'); await d2.locator('img.pic[src^="data:image/svg"]').waitFor(); await d2.waitForTimeout(200); await snap(d2, 'd-back'); await d2.click('[data-g="4"]');
  await d1.goto(url + '#so-tu'); await d1.getByText(/Sau \d+ ngày/).waitFor();
  assert.ok(await d1.evaluate(() => Object.keys(JSON.parse(localStorage.fakedb)).some((k) => k === 'data/users/u1/lists/cards/resilient')));
  await d1.emulateMedia({ colorScheme: 'dark' }); await d1.goto(url + '#them-tu'); await d1.fill('#q', 'decide'); await d1.press('#q', 'Enter'); await d1.locator('.word').waitFor(); await snap(d1, 'd-dark');
  assert.deepEqual(errs.filter((e) => !/none\.test/.test(e)), []); /* lỗi CORS giả lập là cố ý */ await b.close(); srv.close(); console.log('E2E đạt');
})().catch((e) => { console.error(e.message.slice(0, 1500), e.stack.match(/e2e.cjs:\d+/g), errs); process.exit(1); });
