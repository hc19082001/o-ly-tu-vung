// node test/pwa.cjs : cài đặt được, chạy khi mất mạng, hướng dẫn đúng theo máy
const { chromium, devices } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict');
const root = path.join(__dirname, '../app'), shots = process.env.SHOTS, mime = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json' };
const srv = http.createServer((q, s) => { const u = q.url.split('?')[0], f = path.join(root, u === '/' ? 'index.html' : u); fs.readFile(f, (e, d) => { s.writeHead(e ? 404 : 200, { etag: 'a', 'content-type': mime[f.split('.').pop()] || 'text/plain' }); s.end(d); }); });
(async () => {
  await new Promise((r) => srv.listen(0, r)); const url = `http://localhost:${srv.address().port}/`, b = await chromium.launch(), errs = [];
  const open = async (o) => { const c = await b.newContext({ ...o }); c.setDefaultTimeout(8000); await c.route(/wikimedia|googleapis|gstatic|bing\.net/, (r) => r.abort()); const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); return [c, p]; };
  const [c, p] = await open({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  await p.goto(url); await p.evaluate(() => navigator.serviceWorker.ready);
  const cdp = await c.newCDPSession(p), m = await cdp.send('Page.getAppManifest'); assert.deepEqual(m.errors, []); const why = await cdp.send('Page.getInstallabilityErrors'); console.log('lỗi cài đặt:', why.installabilityErrors.map((x) => x.errorId).filter((x) => x !== 'in-incognito')); assert.deepEqual(why.installabilityErrors.filter((x) => x.errorId !== 'in-incognito'), []);
  for (const i of JSON.parse(m.data).icons) assert.ok(fs.existsSync(path.join(root, i.src)));
  await p.goto(url + '#cai-dat'); await p.locator('#install .steps').waitFor(); assert.match(await p.locator('#install').innerText(), /Chrome/);
  await p.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => { self.asked = 1; }; e.userChoice = Promise.resolve({ outcome: 'accepted' }); dispatchEvent(e); }); await p.locator('#install [data-act=install]').waitFor(); await p.locator('#install').scrollIntoViewIfNeeded(); if (shots) await p.screenshot({ path: shots + '/p1.png' }); await p.click('[data-act=install]'); assert.equal(await p.evaluate(() => self.asked), 1);
  // Mất mạng: mở lại app, tra từ đã tải, ôn được
  await p.reload(); await p.goto(url + '#them-tu'); await p.fill('#q', 'decide'); await p.press('#q', 'Enter'); await p.click('[data-act=save]'); await p.getByText('Đã thêm').waitFor(); await p.waitForTimeout(500);
  await c.setOffline(true); srv.closeAllConnections(); await new Promise((r) => srv.close(r)); await p.goto(url + '#on-tap'); await p.reload(); await p.click('[data-act=study]'); await p.click('[data-act=show]'); assert.match(await p.locator('.card').innerText(), /quyết định/);
  await p.goto(url + '#them-tu'); await p.fill('#q', 'decide'); await p.press('#q', 'Enter'); await p.getByText('Từ này đã có trong sổ').waitFor();
  await new Promise((r) => srv.listen(+new URL(url).port, r));
  const { defaultBrowserType, ...ip } = devices['iPhone 13'], [, q] = await open(ip); await q.goto(url + '#cai-dat'); await q.locator('#install').scrollIntoViewIfNeeded(); assert.match(await q.locator('#install').innerText(), /Safari[\s\S]*Thêm vào MH chính/); if (shots) await q.screenshot({ path: shots + '/p2.png', scale: 'css' });
  assert.deepEqual(errs, []); console.log('PWA đạt'); await b.close(); srv.closeAllConnections(); srv.close();
})().catch((e) => { console.log(e.message, e.stack.match(/pwa\.cjs:\d+/)?.[0]); process.exit(1); });
