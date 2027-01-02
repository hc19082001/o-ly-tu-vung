// node test/look.cjs : chọn giao diện sáng/tối, nhớ sau khi tải lại, theo máy
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict');
const root = path.join(__dirname, '../app'), shots = process.env.SHOTS, mime = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml' };
const srv = http.createServer((q, s) => { const u = q.url.split('?')[0], f = path.join(root, u === '/' ? 'index.html' : u); fs.readFile(f, (e, d) => { s.writeHead(e ? 404 : 200, { 'content-type': mime[f.split('.').pop()] || 'text/plain' }); s.end(d); }); });
(async () => {
  await new Promise((r) => srv.listen(0, r)); const url = `http://localhost:${srv.address().port}/`, b = await chromium.launch(), errs = [];
  const c = await b.newContext({ viewport: { width: 390, height: 780 }, colorScheme: 'light' }); c.setDefaultTimeout(8000); await c.route(/wikimedia|googleapis|gstatic|bing\.net/, (r) => r.abort());
  const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  const is = async (dark, why) => { const s = await p.evaluate(() => [getComputedStyle(document.querySelector('.plain')).backgroundColor, document.querySelector('meta[name=theme-color]').content]); assert.deepEqual(s, dark ? ['rgb(38, 25, 69)', '#170d2b'] : ['rgb(255, 255, 255)', '#43277f'], why); };
  await p.goto(url + '#cai-dat'); await p.locator('#s-look').waitFor(); assert.equal(await p.inputValue('#s-look'), 'auto'); await is(false, 'theo máy sáng'); if (shots) await p.screenshot({ path: shots + '/l1.png' });
  await p.selectOption('#s-look', 'dark'); await is(true, 'chọn tối'); if (shots) await p.screenshot({ path: shots + '/l2.png' });
  await p.reload({ waitUntil: 'commit' }); await p.locator('#s-look').waitFor(); assert.equal(await p.inputValue('#s-look'), 'dark'); await is(true, 'tối sau khi tải lại');
  if (shots) { await p.goto(url + '#them-tu'); await p.fill('#q', 'bank'); await p.press('#q', 'Enter'); await p.locator('.word').waitFor(); await p.screenshot({ path: shots + '/l3.png' }); await p.goto(url + '#cai-dat'); }
  await p.emulateMedia({ colorScheme: 'dark' }); await p.selectOption('#s-look', 'light'); await is(false, 'chọn sáng khi máy tối'); await p.selectOption('#s-look', 'auto'); await is(true, 'theo máy tối'); await p.emulateMedia({ colorScheme: 'light' }); await p.waitForTimeout(100); await is(false, 'máy đổi sang sáng');
  assert.deepEqual(errs, []); console.log('Giao diện đạt'); await b.close(); srv.closeAllConnections(); srv.close();
})().catch((e) => { console.log(e.message.slice(0, 500), e.stack.match(/look\.cjs:\d+/g)?.[0]); process.exit(1); });
