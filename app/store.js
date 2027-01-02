// Lưu trữ. Trên claude.ai: cơ sở dữ liệu riêng của người xem, đồng bộ mọi thiết bị.
// Khi tự đặt trên máy chủ khác: IndexedDB trong trình duyệt này.
import { DEFAULTS, cleanItem } from './lib.js';
export const items = new Map();
export let settings = { ...DEFAULTS };
export const state = { mode: 'loading', saving: false, error: '' };
const NOSTORE = 'Trình duyệt này không cho lưu dữ liệu: từ bạn thêm sẽ mất khi đóng trang.';
let on = () => {}, cloud = null, idb = null;
const dirty = new Map(); let running = false;

const open = () => new Promise((ok, no) => {
  const r = indexedDB.open('o-ly', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const tx = (mode, f) => new Promise((ok, no) => { const t = idb.transaction('kv', mode), r = f(t.objectStore('kv')); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); });
const timeout = (p, ms) => Promise.race([p, new Promise((ok) => setTimeout(() => ok(null), ms))]);

async function readLocal() {
  const m = new Map();
  const [k, v] = await Promise.all([tx('readonly', (s) => s.getAllKeys()), tx('readonly', (s) => s.getAll())]);
  k.forEach((key, i) => m.set(key, v[i])); return m;
}
const write = (key, val) => {
  if (cloud) { const d = key === 'settings' ? cloud.set : cloud.cards.doc(key.slice(2)); return val ? d.set(val) : d.delete(); }
  if (!idb) return Promise.resolve(); // chế độ không lưu được, đã báo trên màn hình
  return tx('readwrite', (s) => val ? s.put(val, key) : s.delete(key));
};
async function flush() {
  if (running) return; running = true; let wait = 500;
  while (dirty.size) {
    const [key, val] = dirty.entries().next().value;
    state.saving = true; on('status');
    try {
      await write(key, val); wait = 500; if (state.error.startsWith('Chưa lưu') || state.error.startsWith('Bộ nhớ')) state.error = '';
      if (dirty.get(key) === val) dirty.delete(key);
    } catch (e) {
      state.error = e?.code === 'quota_exceeded' ? 'Bộ nhớ đã đầy, thay đổi mới chưa được lưu. Hãy xóa bớt từ.' : 'Chưa lưu được thay đổi, đang thử lại. Đừng đóng trang.'; on('status');
      await new Promise((r) => setTimeout(r, wait)); wait = Math.min(wait * 2, 30000);
    }
  }
  running = false; state.saving = false; if (state.mode === 'none') state.error = NOSTORE; on('status');
}
const put = (key, val) => { dirty.delete(key); dirty.set(key, val && JSON.parse(JSON.stringify(val))); flush(); };
let changed = () => {}; export const watch = (f) => { changed = f; }; // báo cho phần đồng bộ
export const save = (it) => { items.set(it.id, it); put('c:' + it.id, it); changed(); };
export const remove = (id) => { items.delete(id); put('c:' + id, null); changed(); };
export const adopt = (s) => { settings = { ...DEFAULTS, ...s }; put('settings', settings); };
export const configure = (patch) => { adopt({ ...settings, ...patch, at: Date.now() }); changed(); };
// Dữ liệu chỉ thuộc về máy này, không nằm trong file sao lưu
export const kept = {};
export const keep = (key, val) => { kept[key] = val; put(key, val); };
export const pending = () => dirty.size > 0;

export async function start(listener) {
  on = listener;
  idb = await open().catch(() => null);
  const local = idb ? await readLocal().catch(() => new Map()) : new Map();
  const db = self.claude?.use ? await timeout(Promise.all([claude.use('db'), claude.use('user')]).then(async ([d, u]) => { const id = await u?.id(); return d && id ? { d, id } : null; }).catch(() => null), 15000) : null;
  if (db) {
    const cards = db.d.collection(`data/users/${db.id}/lists/cards`), set = db.d.doc(`data/users/${db.id}/settings`);
    cloud = { cards, set };
    let first = true;
    const slow = setTimeout(() => { state.error = 'Kết nối chậm, dữ liệu có thể chưa mới nhất.'; on('status'); }, 10000);
    const dead = () => { clearTimeout(slow); state.mode = 'lost'; state.error = 'Mất kết nối với nơi lưu trữ. Hãy tải lại trang.'; on('data'); };
    set.onSnapshot((s) => { if (s.exists && !dirty.has('settings')) { settings = { ...DEFAULTS, ...s.data() }; on('data'); } }, () => {});
    cards.onSnapshot((s) => {
      if (s.metadata.fromCache && first) return; // chờ bản đã xác nhận, tránh ghi đè tiến độ của thiết bị khác
      const keep = new Set();
      for (const d of s.docs) { keep.add(d.id); if (!dirty.has('c:' + d.id)) { const i = cleanItem(d.data()); if (i) items.set(d.id, { ...i, id: d.id }); } }
      if (!s.metadata.fromCache) for (const id of [...items.keys()]) if (!keep.has(id) && !dirty.has('c:' + id)) items.delete(id);
      if (first) {
        first = false; clearTimeout(slow); state.error = ''; state.mode = 'cloud';
        // Từ đã thêm khi không có kết nối: đưa lên rồi xóa bản tạm
        let moved = 0;
        for (const [k, v] of local) if (k.startsWith('c:')) { const old = items.get(v.id); if (!old || v.up > old.up) { save(v); moved++; } }
        if (moved) { const t = setInterval(() => { if (!pending()) { clearInterval(t); tx('readwrite', (s) => s.clear()).catch(() => {}); } }, 1000); }
      }
      on('data');
    }, dead);
    return;
  }
  if (!idb) { state.mode = 'none'; state.error = NOSTORE; }
  else {
    for (const [k, v] of local) if (k === 'settings') settings = { ...DEFAULTS, ...v }; else if (!k.startsWith('c:')) kept[k] = v; else { const i = cleanItem(v); if (i) items.set(i.id, i); }
    state.mode = 'local'; if (self.claude?.use) state.error = 'Không kết nối được nơi lưu trữ đồng bộ. Từ bạn thêm đang nằm trên thiết bị này và sẽ được đưa lên khi bạn tải lại trang lúc có mạng.';
    navigator.storage?.persist?.().catch(() => {});
  }
  on('data');
}
