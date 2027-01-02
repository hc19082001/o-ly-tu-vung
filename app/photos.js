// Ảnh chụp từ Wikimedia Commons (miễn phí, không cần khóa), hoặc từ Bing qua máy tìm ảnh chạy trên máy của bạn (thư mục may-tim-anh). Chỉ dùng ở bản web riêng (claude.ai chặn tải từ trang khác).
const API = 'https://commons.wikimedia.org/w/api.php', memo = new Map();
const RUDE = /\b(nud\w*|naked|sex\w*|porn\w*|penis|vagina|vulva|erotic\w*|breasts?|nipples?|genital\w*|masturbat\w*|corpse|autopsy)\b/i;
const text = (html) => new DOMParser().parseFromString(html ?? '', 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
export function parse(d, plain = text) {
  if (d?.error) throw Object.assign(new Error(d.error.code), { busy: true });
  return (d?.query?.pages ?? []).sort((a, b) => a.index - b.index).flatMap((p) => {
    const i = p.imageinfo?.[0], m = i?.extmetadata ?? {}, title = (p.title ?? '').replace(/^File:/, '').replace(/\.\w+$/, '').replace(/_/g, ' ');
    if (!/^https:\/\/upload\.wikimedia\.org\//.test(i?.thumburl ?? '') || !/^https:\/\/commons\.wikimedia\.org\//.test(i.descriptionurl ?? '') || !/^image\/(jpeg|png|webp)$/.test(i.mime) || RUDE.test(title)) return [];
    return [{ thumb: i.thumburl, title, by: [plain(m.Artist?.value).slice(0, 100) || 'Không rõ tác giả', plain(m.LicenseShortName?.value).slice(0, 40), i.descriptionurl] }];
  });
}
const NEAR = 'http://127.0.0.1:8777', KEY = 'oly-bing', from = new Map();
export const bingOn = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
export const setBing = (on) => on ? localStorage.setItem(KEY, '1') : localStorage.removeItem(KEY);
const near = async (path, ms = 20000) => { const r = await fetch(NEAR + path, { signal: AbortSignal.timeout(ms) }); if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { up: true }); return r; };
export const ping = () => near('/ping', 60000).then(() => true, () => false); // chờ lâu vì trình duyệt có thể hỏi quyền
export const parseNear = (d) => (d?.results ?? []).flatMap((p) => /^https:\/\/tse?\d+\.mm\.bing\.net\//.test(p.thumb) && /^https:\/\//.test(p.url) && !RUDE.test(p.title) ? [{ thumb: p.thumb, title: p.title, by: [String(p.site || 'Không rõ nguồn').slice(0, 100), 'qua Bing', p.url], near: true }] : []);
// Trả về { list, note }: có Bing thì dùng Bing, không có thì lùi về Wikimedia và nói rõ lý do
export async function search(q, page = 0) {
  const k = q.toLowerCase().trim(); let note = '';
  if (bingOn() && (!page || from.get(k) === 'bing')) {
    const key = 'bing|' + k + '|' + page;
    try { const list = memo.get(key) ?? parseNear(await (await near('/search?' + new URLSearchParams({ q, page }))).json()); if (list.length || page) { memo.set(key, list); from.set(k, 'bing'); return { list, note }; } note = 'none'; }
    catch (e) { if (page) throw e; note = e.up ? 'fail' : 'off'; }
  }
  if (!page) from.set(k, 'commons');
  try { return { list: await commons(q, page), note }; } catch (e) { e.note = note; throw e; }
}
function commons(q, page) {
  const key = q.toLowerCase().trim() + '|' + page;
  if (!memo.has(key)) {
    const u = new URL(API); u.search = new URLSearchParams({ action: 'query', format: 'json', formatversion: 2, origin: '*', generator: 'search', gsrnamespace: 6, gsrsearch: q + ' filetype:bitmap filew:>300', gsrlimit: 12, gsroffset: page * 12, prop: 'imageinfo', iiprop: 'url|mime|extmetadata', iiurlwidth: 320, iiextmetadatafilter: 'Artist|LicenseShortName' });
    memo.set(key, fetch(u).then((r) => { if (r.status === 429 || r.status >= 500) throw Object.assign(new Error('busy'), { busy: true }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then((d) => parse(d)).catch((e) => { memo.delete(key); throw e; }));
  }
  return memo.get(key);
}
export const blob = async (p) => { const r = p.near ? await near('/img?' + new URLSearchParams({ u: p.thumb })) : await fetch(p.thumb); if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); };
