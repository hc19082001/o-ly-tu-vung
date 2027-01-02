// node test/phrases.cjs : cụm từ khi thêm từ, khi ôn, khi sửa thẻ, khi mất mạng
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict');
const root = path.join(__dirname, '../app'), shots = process.env.SHOTS, mime = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml' };
const srv = http.createServer((q, s) => { const u = q.url.split('?')[0], f = path.join(root, u === '/' ? 'index.html' : u); fs.readFile(f, (e, d) => { s.writeHead(e ? 404 : 200, { 'content-type': mime[f.split('.').pop()] || 'text/plain' }); s.end(d); }); });
(async () => {
  await new Promise((r) => srv.listen(0, r)); const url = `http://localhost:${srv.address().port}/`, b = await chromium.launch(), errs = [];
  const c = await b.newContext({ viewport: { width: 390, height: 780 }, serviceWorkers: 'block' }); c.setDefaultTimeout(8000); await c.route(/wikimedia|googleapis|gstatic|bing\.net/, (r) => r.abort());
  const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  const find = async (w) => { await p.goto(url + '#them-tu'); await p.fill('#q', w); await p.press('#q', 'Enter'); await p.locator('.word', { hasText: w }).waitFor(); };
  const card = (w) => p.evaluate((w) => new Promise((ok) => { const r = indexedDB.open('o-ly', 1); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').getAll(); g.onsuccess = () => { r.result.close(); ok(g.result.find((x) => x?.w === w)); }; }; }), w);
  const box = (v) => p.locator(`#phr input[value="${v}"]`);
  await find('look'); await p.getByText('Cụm động từ (phrasal verb)').waitFor(); assert.ok(await box('look at').isChecked()); const n0 = await p.locator('#phr :checked').count(); assert.ok(n0 >= 3);
  assert.equal(await box('look after').count(), 0); await p.click('#phr [data-act=phrall]'); await box('look after').check(); await box('look at').uncheck(); await p.locator('#phr').scrollIntoViewIfNeeded();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); if (shots) await p.locator('#phr').screenshot({ path: shots + '/f1.png' });
  await p.click('[data-act=save]'); await p.getByText('Đã thêm “look”').waitFor(); await p.waitForTimeout(200); { const k = (await card('look')).c.map((x) => x[0]); assert.ok(k.includes('look after') && !k.includes('look at') && k.length === n0); }
  // Ôn: hiện sau khi lật thẻ, không lộ trước
  await p.goto(url + '#on-tap'); await p.click('[data-act=study]'); await p.locator('.card').waitFor(); assert.ok(!(await p.locator('.card').innerText()).includes('look after')); await p.click('[data-act=show]'); await p.locator('.phr', { hasText: 'look after' }).waitFor(); if (shots) await p.screenshot({ path: shots + '/f2.png', fullPage: true });
  // Sửa thẻ: bỏ một cụm, thêm gợi ý, tự nhập
  await p.click('.card ~ .row [data-act=edit]'); await p.locator('#t-c .tip').first().waitFor(); const was = await p.locator('#e-c [data-row=c]').count(); await p.locator('#e-c [data-act=delrow]').first().click(); await p.locator('#t-c [data-act=tipc]').first().click(); await p.click('[data-act=addc]'); { const r = p.locator('#e-c [data-row=c]').last(); await r.locator('textarea').first().fill('look sharp'); await r.locator('textarea').last().fill('nhanh lên'); } if (shots) await p.locator('#e-c').screenshot({ path: shots + '/f3.png' });
  await p.click('dialog .main'); await p.getByText('Đã lưu thẻ').waitFor(); await p.waitForTimeout(200); { const k = (await card('look')).c; assert.equal(k.length, was + 1); assert.deepEqual(k.at(-1), ['look sharp', 'nhanh lên', '', '']); assert.ok(k.some((x) => x[3])); }
  // Thẻ cũ chưa có cụm: tự hiện; mở sửa rồi lưu thì giữ đúng các cụm đó
  await find('rain'); await box('heavy rain').waitFor(); await p.click('[data-act=save]'); await p.getByText('Đã thêm “rain”').waitFor(); await p.waitForTimeout(200);
  await p.evaluate(() => new Promise((ok) => { const r = indexedDB.open('o-ly', 1); r.onsuccess = () => { const s = r.result.transaction('kv', 'readwrite').objectStore('kv'), g = s.get('c:rain'); g.onsuccess = () => { delete g.result.c; s.put(g.result, 'c:rain').onsuccess = () => { r.result.close(); ok(); }; }; }; }));
  await p.goto(url + '#so-tu'); await p.reload(); assert.ok(!('c' in await card('rain'))); await p.goto(url + '#on-tap'); await p.click('[data-act=study]'); for (let i = 0; i < 3 && !(await p.locator('.card .word').innerText()).includes('rain'); i++) { await p.click('[data-act=show]'); await p.click('[data-g="3"]'); } await p.click('[data-act=show]'); await p.locator('.phr', { hasText: 'rain' }).first().waitFor(); const auto = await p.locator('.phr').count();
  await p.click('.card ~ .row [data-act=edit]'); await p.locator('#e-c [data-row=c]').first().waitFor(); await p.click('dialog .main'); await p.getByText('Đã lưu thẻ').waitFor(); await p.waitForTimeout(200); assert.equal((await card('rain')).c.length, auto);
  // Lỗi mạng: báo và thử lại được, vẫn lưu được từ. Từ không có cụm: không hiện mục
  await p.reload(); await p.route('**/dict/phrases/**', (r) => r.abort()); await find('decide'); await p.click('[data-act=phretry]'); await p.getByText('Chưa tải được cụm từ').waitFor(); await p.unroute('**/dict/phrases/**'); await p.click('[data-act=phretry]'); await p.locator('#phr input').first().waitFor();
  await find('buttonhook'); await p.waitForTimeout(300); assert.equal(await p.locator('#phr').isVisible(), false);
  assert.deepEqual(errs, []); console.log('Cụm từ đạt'); await b.close(); srv.closeAllConnections(); srv.close();
})().catch((e) => { console.log(e.message.slice(0, 600), e.stack.match(/phrases\.cjs:\d+/g)?.[0]); process.exit(1); });
