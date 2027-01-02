// Ảnh cho từ: Bing trước, Wikimedia Commons sau. Cả hai gọi thẳng từ trình duyệt, không cần khóa hay máy chủ. Chỉ dùng ở bản web riêng (claude.ai chặn tải từ trang khác).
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
// Bing cho lấy thẳng một ảnh thu nhỏ theo từ khóa, không cần khóa. Mỗi cụm từ chỉ ra một ảnh, nên hỏi nhiều cụm cùng lúc.
const EXTRA = { n: ['photo', 'example', 'illustration', 'real life', 'close up', 'cartoon', 'drawing', 'clipart', 'scene', 'picture', 'art', 'vector'], o: ['person', 'people', 'photo', 'illustration', 'cartoon', 'situation', 'concept', 'example', 'scene', 'drawing', 'clipart', 'picture'] };
export const phrases = (q, hints = [], noun = true) => [...new Set([q, ...hints.map((h) => q + ' ' + h), ...EXTRA[noun ? 'n' : 'o'].map((x) => q + ' ' + x)])];
const bingUrl = (q, i) => `https://tse${i % 4 + 1}.mm.bing.net/th?` + new URLSearchParams({ q, w: 320, h: 240, c: 7, rs: 1, mkt: 'en-US', cc: 'US', setlang: 'en' });
const bingBy = (x) => ['Ảnh tìm trên Bing', x, 'https://www.bing.com/images/search?' + new URLSearchParams({ q: x })];
const SIZE = 9;
async function bing(q, page, hints, noun) {
  if (RUDE.test(q)) return [];
  const qs = phrases(q, hints, noun).slice(page * SIZE, (page + 1) * SIZE), seen = new Set(); let down = 0;
  const got = await Promise.all(qs.map(async (x, i) => { try { const r = await fetch(bingUrl(x, i), { signal: AbortSignal.timeout(10000), referrerPolicy: 'no-referrer' }); if (r.status === 404) return null; if (!r.ok) throw new Error('HTTP ' + r.status); const b = await r.blob(); return b.type.startsWith('image/') ? { x, b, id: b.size + '|' + new Uint8Array(await b.slice(-64).arrayBuffer()).join() } : null; } catch { down++; return null; } }));
  if (qs.length && down === qs.length) throw new Error('bing');
  return got.filter((g) => g && !seen.has(g.id) && seen.add(g.id)).map(({ x, b }) => ({ blob: b, thumb: URL.createObjectURL(b), title: x, by: bingBy(x) }));
}
// Một ảnh cho bài học bằng hình: thử cụm sát nghĩa trước
export async function one(q, hints = []) {
  if (RUDE.test(q)) return null;
  for (const x of [...hints.slice(0, 1).map((h) => q + ' ' + h), q]) { const r = await fetch(bingUrl(x, 0), { signal: AbortSignal.timeout(8000), referrerPolicy: 'no-referrer' }).catch(() => null); if (r?.ok) { const b = await r.blob(); if (b.type.startsWith('image/')) return { blob: b, by: bingBy(x) }; } }
  return null;
}
// Hai trang đầu lấy từ Bing, sau đó là Wikimedia. Bing không trả lời thì dùng Wikimedia ngay.
const from = new Map();
export async function search(q, page = 0, hints = [], noun = true) {
  const key = [q.toLowerCase().trim(), noun, ...hints].join('|'), at = 'bing|' + key + '|' + page;
  if (!page || (from.get(key) === 'bing' && page < 2)) {
    try { const list = memo.get(at) ?? await bing(q, page, hints, noun); if (list.length) { memo.set(at, list); from.set(key, 'bing'); return list; } } catch { /* dùng Wikimedia */ }
    if (!page) from.delete(key);
  }
  return commons(q, from.get(key) === 'bing' ? Math.max(0, page - 2) : page);
}
function commons(q, page) {
  const key = q.toLowerCase().trim() + '|' + page;
  if (!memo.has(key)) {
    const u = new URL(API); u.search = new URLSearchParams({ action: 'query', format: 'json', formatversion: 2, origin: '*', generator: 'search', gsrnamespace: 6, gsrsearch: q + ' filetype:bitmap filew:>300', gsrlimit: 12, gsroffset: page * 12, prop: 'imageinfo', iiprop: 'url|mime|extmetadata', iiurlwidth: 320, iiextmetadatafilter: 'Artist|LicenseShortName' });
    memo.set(key, fetch(u).then((r) => { if (r.status === 429 || r.status >= 500) throw Object.assign(new Error('busy'), { busy: true }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then((d) => parse(d)).catch((e) => { memo.delete(key); throw e; }));
  }
  return memo.get(key);
}
export const blob = async (p) => { if (p.blob) return p.blob; const r = await fetch(p.thumb); if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); };
