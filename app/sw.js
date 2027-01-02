// Chạy khi mất mạng: mã app ưu tiên bản mới trên mạng, từ điển và phông chữ ưu tiên bản đã lưu.
// Đổi DICT khi dựng lại từ điển.
const APP = 'oly-app-10', DICT = 'oly-dict-1';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'lib.js', 'dict.js', 'store.js', 'pics.js', 'photos.js', 'sync.js', 'graph.js', 'vendor/ts-fsrs-5.4.2.umd.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(APP).then((c) => c.addAll(SHELL)).then(() => skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('oly-') && k !== APP && k !== DICT).map((k) => caches.delete(k)))).then(() => clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  const font = /^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if (u.origin !== location.origin && !font) return;
  const keep = font || /\/(dict|pics)\//.test(u.pathname);
  e.respondWith((async () => {
    const c = await caches.open(keep ? DICT : APP);
    if (keep) { const hit = await c.match(e.request); if (hit) return hit; }
    try { // no-cache: luôn hỏi lại máy chủ, tránh trình duyệt dùng mã cũ hoặc trộn file cũ với file mới
      const r = await (keep ? fetch(e.request) : fetch(u.href, { cache: 'no-cache' })); if (r.ok) e.waitUntil(c.put(e.request, r.clone())); return r; } catch (x) { const hit = await c.match(e.request, { ignoreSearch: true }); if (hit) return hit; throw x; }
  })());
});
