// node test/sync.cjs : hai máy đồng bộ qua một GitHub giả lập (git data API trong bộ nhớ)
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict');
const root = path.join(__dirname, '../app'), shots = process.env.SHOTS, mime = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json' };
const srv = http.createServer((q, s) => { const u = q.url.split('?')[0], f = path.join(root, u === '/' ? 'index.html' : u); fs.readFile(f, (e, d) => { s.writeHead(e ? 404 : 200, { 'content-type': mime[f.split('.').pop()] || 'text/plain' }); s.end(d); }); });
const KEY = 'github_pat_' + 'A1'.repeat(20), git = { priv: false, head: null, commits: {}, trees: {}, n: 0, log: [], race: 0 };
const put = (parent, files) => { const t = 't' + ++git.n, c = 'c' + git.n; git.trees[t] = files; git.commits[c] = { tree: t, parent }; return c; };
const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,PATCH,PUT' };
function api(r) {
  const q = r.request(), m = q.method(), u = new URL(q.url()), p = decodeURIComponent(u.pathname), j = (o, status = 200) => r.fulfill({ status, headers: H, json: o }); if (m === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
  if (q.headers().authorization !== 'Bearer ' + KEY) return j({}, 401); git.log.push(m + ' ' + p); const b = q.postDataJSON?.() ?? {}, R = '/repos/me/o-ly-data';
  if (p === '/user') return j({ login: 'me' }); if (p === R) return j({ private: git.priv, default_branch: 'main' });
  if (p === R + '/contents/README.md' && m === 'PUT') { git.head = put(null, { 'README.md': Buffer.from(b.content, 'base64').toString() }); return j({}, 201); }
  if (p === R + '/git/ref/heads/main') return git.head ? j({ object: { sha: git.head } }) : j({}, 409);
  if (p.startsWith(R + '/contents/')) { const t = git.trees[git.commits[u.searchParams.get('ref') ?? git.head].tree][p.slice(R.length + 10)]; return t === undefined ? j({}, 404) : r.fulfill({ headers: H, body: t, contentType: 'text/plain' }); }
  if (p.startsWith(R + '/git/commits/')) return j({ tree: { sha: git.commits[p.split('/').pop()].tree } });
  if (p === R + '/git/trees') { const t = 't' + ++git.n; git.trees[t] = { ...git.trees[b.base_tree], ...Object.fromEntries(b.tree.map((x) => [x.path, x.content])) }; return j({ sha: t }, 201); }
  if (p === R + '/git/commits') { const c = 'c' + ++git.n; git.commits[c] = { tree: b.tree, parent: b.parents[0] }; return j({ sha: c }, 201); }
  if (p === R + '/git/refs/heads/main') { if (git.race) { git.race--; git.head = put(git.head, git.trees[git.commits[git.head].tree]); } if (git.commits[b.sha].parent !== git.head) return j({}, 422); git.head = b.sha; return j({}); }
  return j({}, 404);
}
const book = () => JSON.parse(git.trees[git.commits[git.head].tree]['o-ly.json']);
(async () => {
  await new Promise((r) => srv.listen(0, r)); const url = `http://localhost:${srv.address().port}/`, b = await chromium.launch(), errs = [];
  const dev = async (o) => { const c = await b.newContext(o); c.setDefaultTimeout(8000); await c.route(/wikimedia|googleapis|gstatic|bing\.net/, (r) => r.abort()); await c.route('https://api.github.com/**', api); const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await p.goto(url); return [c, p]; };
  const add = async (p, w) => { await p.goto(url + '#them-tu'); await p.fill('#q', w); await p.press('#q', 'Enter'); await p.locator('.word', { hasText: w }).waitFor(); await p.click('[data-act=save]'); await p.getByText(`Đã thêm “${w}”`).waitFor(); };
  const words = (p) => p.evaluate(() => new Promise((ok) => { const r = indexedDB.open('o-ly', 1); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').getAll(); g.onsuccess = () => { r.result.close(); ok(g.result.filter((x) => x?.w)); }; }; }));
  const sync = async (p) => { await p.goto(url + '#cai-dat'); await p.click('[data-act=syncnow]'); await p.waitForTimeout(150); await p.getByText('Đồng bộ lần cuối: vừa xong').waitFor({ timeout: 15000 }); await p.waitForTimeout(250); };
  const join = async (p, k) => { await p.goto(url + '#cai-dat'); await p.fill('#sync-key', k); await p.click('#sync .main'); };
  const [, A] = await dev({ viewport: { width: 1000, height: 800 } }), [cb, B] = await dev({ viewport: { width: 390, height: 780 }, hasTouch: true });
  for (const w of ['decide', 'river', 'bank']) await add(A, w);
  await A.goto(url + '#so-tu'); await A.locator('.list button', { hasText: 'river' }).click(); await A.setInputFiles('#pic-file', path.join(root, 'icon-512.png')); await A.getByText('Đã gắn ảnh').waitFor(); await A.click('dialog .main'); await A.getByText('Đã lưu thẻ').waitFor();
  // Mã sai, kho công khai, rồi kết nối được
  await join(A, 'abc'); await A.getByText('Đây không phải mã kết nối').waitFor(); await join(A, 'github_pat_' + 'B'.repeat(40)); await A.getByText('Mã kết nối sai hoặc đã hết hạn').waitFor(); await join(A, KEY); await A.getByText('đang công khai').waitFor(); assert.equal(git.head, null);
  if (shots) await A.locator('#sync').screenshot({ path: shots + '/s1.png' });
  git.priv = true; await join(A, KEY); await A.getByText('Đồng bộ lần cuối').waitFor(); await A.waitForTimeout(300); assert.deepEqual(Object.keys(book().cards).sort(), ['bank', 'decide', 'river']); assert.match(book().cards.river.pic, /^#[0-9a-f]{24}$/); assert.ok(!JSON.stringify(book()).includes(KEY));
  // Máy hai nhận đủ, kể cả ảnh
  await add(B, 'tree'); await join(B, `oly:me/o-ly-data:${KEY}`); await B.getByText('Đồng bộ lần cuối').waitFor(); await B.waitForTimeout(400); if (shots) await B.locator('#sync').screenshot({ path: shots + '/s2.png' });
  { const w = await words(B), a = await words(A); assert.deepEqual(w.map((x) => x.w).sort(), ['bank', 'decide', 'river', 'tree']); assert.equal(w.find((x) => x.w === 'river').pic, a.find((x) => x.w === 'river').pic); assert.ok(w.find((x) => x.w === 'river').pic.startsWith('data:')); }
  // B ôn một từ, A thêm một từ và xóa một từ; lúc ghi có máy khác chen vào
  await B.goto(url + '#on-tap'); await B.click('[data-act=study]'); await B.click('[data-act=show]'); await B.click('[data-g="3"]'); await B.waitForTimeout(200); const done = (await words(B)).find((x) => x.srs.ev).w; git.race = 2; await sync(B); assert.equal(git.race, 0); assert.ok(book().cards[done].srs.ev);
  const gone = ['bank', 'decide', 'river'].find((w) => w !== done); await add(A, 'house'); await A.goto(url + '#so-tu'); await A.locator('.list button', { hasText: gone }).click(); await A.click('[data-act=delete]'); await sync(A); await sync(B);
  const want = ['bank', 'decide', 'house', 'river', 'tree'].filter((w) => w !== gone); for (const p of [A, B]) { const w = await words(p); assert.deepEqual(w.map((x) => x.w).sort(), want); assert.ok(w.find((x) => x.w === done).srs.ev); }
  // Không có gì đổi thì không ghi; tự đồng bộ sau khi đổi; mất mạng thì báo và không mất từ
  const h = git.head; await sync(A); await sync(B); assert.equal(git.head, h); await add(A, 'stone'); for (let i = 0; i < 40 && git.head === h; i++) await A.waitForTimeout(500); assert.ok(book().cards.stone);
  await cb.route('https://api.github.com/**', (r) => r.abort()); await add(B, 'cloud'); await B.goto(url + '#cai-dat'); await B.click('[data-act=syncnow]'); await B.getByText('vì mất mạng').waitFor(); await cb.unroute('https://api.github.com/**'); await cb.route('https://api.github.com/**', api); await B.reload(); await B.getByText('Đồng bộ lần cuối: vừa xong').waitFor(); await B.waitForTimeout(300); assert.ok(book().cards.cloud); assert.ok((await words(B)).some((x) => x.w === 'stone'));
  // File sao lưu không chứa mã; ngắt kết nối giữ nguyên sổ từ
  await B.click('[data-act=syncoff]'); await B.locator('#sync-key').waitFor(); await B.reload(); await B.locator('#sync-key').waitFor(); assert.equal((await words(B)).length, want.length + 2);
  assert.deepEqual(errs, []); console.log('Đồng bộ đạt,', git.log.length, 'lượt gọi'); await b.close(); srv.closeAllConnections(); srv.close();
})().catch((e) => { console.log(e.message.slice(0, 600), e.stack.match(/sync\.cjs:\d+/g)?.[0]); process.exit(1); });
