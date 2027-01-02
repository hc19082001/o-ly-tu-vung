// Đồng bộ sổ từ qua một kho GitHub riêng tư của người dùng. Trình duyệt gọi thẳng api.github.com, không qua máy chủ nào khác.
// Kho chứa o-ly.json (thẻ, cài đặt) và pics/<mã>.txt (ảnh người dùng chọn, mỗi ảnh ghi một lần).
import * as S from './store.js';
import { cleanItem, mergeBooks } from './lib.js';
const API = 'https://api.github.com', FILE = 'o-ly.json', REPO = 'o-ly-data', CHUNK = 4e6;
export const state = { on: false, busy: false, error: '', last: 0, repo: '' };
let cfg = null, tell = () => {}, timer, again = false; // cfg: { token, repo, branch, head, base: {mã từ: mốc sửa}, last }

async function call(path, o = {}, cf = cfg) {
  let r; try { r = await fetch(API + path, { method: o.method ?? 'GET', cache: 'no-store', signal: AbortSignal.timeout(60000), headers: { Authorization: 'Bearer ' + cf.token, Accept: o.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', ...(o.body ? { 'Content-Type': 'application/json' } : {}) }, body: o.body && JSON.stringify(o.body) }); } catch { throw Object.assign(new Error('Không có mạng'), { net: true }); }
  if (r.ok) return o.raw ? r.text() : r.json();
  throw Object.assign(new Error('GitHub ' + r.status), { code: r.status });
}
const why = (e) => e.net ? 'Chưa đồng bộ được vì mất mạng. App sẽ tự thử lại.' : e.code === 401 ? 'Mã kết nối sai hoặc đã hết hạn. Hãy ngắt kết nối rồi dán mã mới.' : e.code === 403 || e.code === 429 ? 'GitHub từ chối: mã kết nối thiếu quyền ghi “Contents”, hoặc đang tạm giới hạn lượt gọi.' : e.code === 404 ? 'Không mở được kho dữ liệu. Kiểm tra lại tên kho và quyền của mã kết nối.' : e.say ? e.message : 'Chưa đồng bộ được. App sẽ tự thử lại.';

// Ảnh trên thẻ được thay bằng mã "#<hash>" trong o-ly.json
const isData = (p) => typeof p === 'string' && p.startsWith('data:'), packs = new WeakMap(), store = new Map();
async function hash(text) { const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))); return [...b.slice(0, 12)].map((x) => x.toString(16).padStart(2, '0')).join(''); }
async function pack(it) {
  if (packs.has(it)) return packs.get(it);
  const ref = async (p) => { if (!isData(p)) return p; const h = await hash(p); store.set(h, p); return '#' + h; };
  const out = { ...it, pic: await ref(it.pic), s: await Promise.all(it.s.map(async (s) => s.pic ? { ...s, pic: await ref(s.pic) } : s)) };
  packs.set(it, out); return out;
}
const refs = (it) => [it.pic, ...(it.s ?? []).map((s) => s.pic)].filter((p) => typeof p === 'string' && /^#[0-9a-f]{24}$/.test(p)).map((p) => p.slice(1));
async function unpack(it) {
  await Promise.all(refs(it).map(async (h) => { if (store.has(h)) return; const t = await call(`/repos/${cfg.repo}/contents/pics/${h}.txt`, { raw: true }).catch((e) => { if (e.code === 404) return ''; throw e; }); store.set(h, t); }));
  const back = (p) => typeof p === 'string' && p[0] === '#' ? store.get(p.slice(1)) ?? '' : p;
  return cleanItem({ ...it, pic: back(it.pic), s: it.s.map((s) => s.pic ? { ...s, pic: back(s.pic) } : s) });
}

async function commit(head, tree, files) {
  let base = tree, part = [], size = 0;
  const send = async () => { base = (await call(`/repos/${cfg.repo}/git/trees`, { method: 'POST', body: { base_tree: base, tree: part } })).sha; part = []; size = 0; };
  for (const [path, content] of files) { if (size && size + content.length > CHUNK) await send(); part.push({ path, mode: '100644', type: 'blob', content }); size += content.length; }
  await send();
  const c = await call(`/repos/${cfg.repo}/git/commits`, { method: 'POST', body: { message: 'Đồng bộ sổ từ', tree: base, parents: [head] } });
  await call(`/repos/${cfg.repo}/git/refs/heads/${cfg.branch}`, { method: 'PATCH', body: { sha: c.sha, force: false } });
  return c.sha;
}
const localDirty = () => S.settings.at > (cfg.setAt ?? 0) || S.items.size !== Object.keys(cfg.base).length || [...S.items.values()].some((i) => cfg.base[i.id] !== i.up);
async function once() {
  const mine = cfg, { object: { sha: head } } = await call(`/repos/${cfg.repo}/git/ref/heads/${cfg.branch}`);
  if (head === cfg.head && !localDirty()) return;
  const text = await call(`/repos/${cfg.repo}/contents/${FILE}?ref=${head}`, { raw: true }).catch((e) => { if (e.code === 404) return ''; throw e; });
  let remote = { cards: {}, del: {}, settings: null };
  if (text) { try { remote = JSON.parse(text); } catch { throw Object.assign(new Error('File đồng bộ trong kho bị hỏng. Hãy khôi phục bản cũ của o-ly.json trên GitHub.'), { say: true }); } if (remote?.app !== 'o-ly' || !remote.cards) throw Object.assign(new Error('Kho này chứa dữ liệu khác. Hãy dùng một kho trống.'), { say: true }); }
  const seen = new Map(S.items), set = S.settings, local = Object.fromEntries(await Promise.all([...seen].map(async ([id, it]) => [id, await pack(it)])));
  const m = mergeBooks({ cards: local, settings: set }, remote, cfg.base, Date.now());
  const pulled = []; for (let i = 0; i < m.pull.length; i += 8) pulled.push(...(await Promise.all(m.pull.slice(i, i + 8).map((id) => unpack(m.cards[id])))).filter(Boolean));
  let now = head;
  if (m.push) {
    const there = new Set(Object.values(remote.cards).flatMap(refs)), files = [...new Set(Object.values(m.cards).flatMap(refs))].filter((h) => !there.has(h) && store.get(h)).map((h) => [`pics/${h}.txt`, store.get(h)]);
    const { tree } = await call(`/repos/${cfg.repo}/git/commits/${head}`);
    now = await commit(head, tree.sha, [...files, [FILE, JSON.stringify({ app: 'o-ly', v: 1, settings: m.settings, del: m.del, cards: m.cards }, null, 0)]]);
  }
  if (cfg !== mine) return; // người dùng vừa ngắt kết nối
  const base = Object.fromEntries(Object.values(m.cards).map((i) => [i.id, i.up])), same = (id) => S.items.get(id) === seen.get(id);
  // Thẻ vừa bị sửa trong lúc đang đồng bộ thì để lại cho lượt sau
  for (const it of pulled) if (same(it.id)) S.save(it);
  for (const id of m.drop) if (same(id)) S.remove(id); else delete base[id];
  const setAt = m.settings.at ?? 0; if (S.settings === set) { if (JSON.stringify(m.settings) !== JSON.stringify(set)) S.adopt(m.settings); }
  cfg = { ...cfg, head: now, base, setAt, last: Date.now() }; store.clear(); S.keep('sync', cfg);
  if (pulled.length || m.drop.length) tell('data');
}
export async function run() {
  if (!cfg || S.state.mode !== 'local') return; if (state.busy) { again = true; return; }
  clearTimeout(timer); state.busy = true; state.error = ''; tell('status');
  try {
    for (let n = 0; ; n++) try { await once(); break; } catch (e) { if (n < 4 && (e.code === 409 || e.code === 422)) { await new Promise((r) => setTimeout(r, 400 * (n + 1) + Math.random() * 600)); continue; } throw e; } // máy khác vừa ghi trước
    state.last = cfg?.last ?? 0;
  } catch (e) { state.error = why(e); if (cfg) timer = setTimeout(run, 120000); }
  state.busy = false; tell('status');
  if (again) { again = false; soon(3000); }
}
export const soon = (ms = 12000) => { if (!cfg) return; clearTimeout(timer); timer = setTimeout(run, ms); };
const show = () => { state.on = !!cfg; state.repo = cfg?.repo ?? ''; state.last = cfg?.last ?? 0; };

// Nhận mã GitHub (github_pat_…) hoặc mã kết nối sao chép từ máy khác (oly:chủ/kho:mã)
export async function connect(text) {
  text = text.trim(); const m = text.match(/^oly:([\w.-]+\/[\w.-]+):(\S+)$/), token = m ? m[2] : text;
  if (!/^(github_pat_|ghp_)\w{20,}$/.test(token)) throw new Error('Đây không phải mã kết nối. Mã của GitHub bắt đầu bằng github_pat_.');
  const cf = { token, base: {}, head: '' };
  try {
    cf.repo = m ? m[1] : (await call('/user', {}, cf)).login + '/' + REPO;
    const r = await call('/repos/' + cf.repo, {}, cf); if (!r.private) throw Object.assign(new Error(`Kho ${cf.repo} đang công khai. Hãy chuyển kho sang riêng tư rồi thử lại.`), { say: true });
    cf.branch = r.default_branch || 'main';
    try { await call(`/repos/${cf.repo}/git/ref/heads/${cf.branch}`, {}, cf); } catch (e) { // kho còn trống: tạo lần ghi đầu tiên
      if (e.code !== 404 && e.code !== 409) throw e;
      await call(`/repos/${cf.repo}/contents/README.md`, { method: 'PUT', body: { message: 'Tạo kho sổ từ', branch: cf.branch, content: btoa('O Ly: du lieu dong bo so tu. Khong sua tay.\n') } }, cf);
    }
  } catch (e) { throw new Error(e.code === 404 ? (cf.repo ? `Không thấy kho ${cf.repo}, hoặc mã kết nối chưa được cấp quyền cho kho này.` : why(e)) : why(e)); }
  cfg = cf; S.keep('sync', cfg); show(); await run();
}
export const code = () => cfg ? `oly:${cfg.repo}:${cfg.token}` : '';
export function disconnect() { cfg = null; clearTimeout(timer); S.keep('sync', null); state.error = ''; show(); tell('status'); }
export function start(listener) {
  tell = listener; if (self.claude || S.state.mode !== 'local') return;
  const c = S.kept.sync; if (c?.token && c.repo) cfg = { ...c, base: c.base ?? {} }; show();
  S.watch(() => soon());
  const wake = () => { if (!document.hidden) run(); }; run();
  addEventListener('online', wake); document.addEventListener('visibilitychange', () => { if (document.hidden) { if (cfg && localDirty()) run(); } else if (Date.now() - state.last > 20000) run(); }); setInterval(wake, 300000);
}
