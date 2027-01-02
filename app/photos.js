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
// Câu ví dụ và nghĩa tiếng Việt hay ra ảnh toàn chữ, từ đồng nghĩa hay lạc nghĩa, nên chỉ ghép từ cần học với các cụm dưới đây.
const REAL = { n: ['close up', 'real life', 'photo', 'outdoors', 'isolated white background', 'person', 'scene', 'people', 'in nature', 'at work', 'everyday life', 'stock photo', 'family', 'student', 'team'], o: ['person', 'stock photo', 'people', 'close up', 'outdoors', 'scene', 'at work', 'student', 'family', 'real life', 'team', 'everyday life', 'in nature', 'situation', 'emotion'] };
const DRAWN = ['illustration', 'cartoon', 'clipart', 'drawing', 'icon', 'vector', 'concept', 'silhouette', 'painting', 'emoji', 'sketch', 'art'];
export const STYLES = { all: 'Tất cả', real: 'Ảnh thật', drawn: 'Hình vẽ' };
export const phrases = (q, hints = [], noun = true, style = 'all') => {
  const a = REAL[noun ? 'n' : 'o'], more = style === 'real' ? a : style === 'drawn' ? DRAWN : a.flatMap((x, i) => DRAWN[i] ? [x, DRAWN[i]] : [x]);
  return [...new Set([...(style === 'drawn' ? [] : [q, ...hints.map((h) => q + ' ' + h)]), ...more.map((x) => q + ' ' + x), ...(style === 'drawn' ? hints.map((h) => `${q} ${h} illustration`) : [])])];
};
const bingUrl = (q, i) => `https://tse${i % 4 + 1}.mm.bing.net/th?` + new URLSearchParams({ q, w: 320, h: 240, c: 7, rs: 1, mkt: 'en-US', cc: 'US', setlang: 'en', adlt: 'strict' });
// Bản lớn, giữ đủ khung hình, để lưu vào thẻ
const bingBig = async (q) => { const r = await fetch(`https://tse1.mm.bing.net/th?` + new URLSearchParams({ q, w: 640, mkt: 'en-US', cc: 'US', setlang: 'en', adlt: 'strict' }), { signal: AbortSignal.timeout(8000), referrerPolicy: 'no-referrer' }).catch(() => null), b = r?.ok ? await r.blob() : null; return b?.type.startsWith('image/') ? b : null; };
const bingBy = (x) => ['Ảnh tìm trên Bing', x, 'https://www.bing.com/images/search?' + new URLSearchParams({ q: x })];
const SIZE = 12;
async function bing(q, page, hints, noun, style) {
  if (RUDE.test(q)) return [];
  const qs = phrases(q, hints, noun, style).slice(page * SIZE, (page + 1) * SIZE), seen = new Set(); let down = 0;
  const got = await Promise.all(qs.map(async (x, i) => { try { const r = await fetch(bingUrl(x, i), { signal: AbortSignal.timeout(10000), referrerPolicy: 'no-referrer' }); if (r.status === 404) return null; if (!r.ok) throw new Error('HTTP ' + r.status); const b = await r.blob(); return b.type.startsWith('image/') ? { x, b, id: b.size + '|' + new Uint8Array(await b.slice(-64).arrayBuffer()).join() } : null; } catch { down++; return null; } }));
  if (qs.length && down === qs.length) throw new Error('bing');
  return got.filter((g) => g && !seen.has(g.id) && seen.add(g.id)).map(({ x, b }) => ({ blob: b, big: () => bingBig(x), thumb: URL.createObjectURL(b), title: x, by: bingBy(x) }));
}
// Một ảnh cho bài học bằng hình: thử cụm sát nghĩa trước
export async function one(q, hints = []) {
  if (RUDE.test(q)) return null;
  for (const x of [...hints.slice(0, 1).map((h) => q + ' ' + h), q]) { const r = await fetch(bingUrl(x, 0), { signal: AbortSignal.timeout(8000), referrerPolicy: 'no-referrer' }).catch(() => null); if (r?.ok) { const b = await r.blob(); if (b.type.startsWith('image/')) return { blob: await bingBig(x) ?? b, by: bingBy(x) }; } }
  return null;
}
// Lấy hết các cụm từ trên Bing, sau đó là Wikimedia. Bing không trả lời thì dùng Wikimedia ngay.
const from = new Map();
export async function search(q, page = 0, hints = [], noun = true, style = 'all') {
  const key = [q.toLowerCase().trim(), noun, style, ...hints].join('|'), at = 'bing|' + key + '|' + page, pages = Math.ceil(phrases(q, hints, noun, style).length / SIZE);
  if (!page || (from.get(key) === 'bing' && page < pages)) {
    try { const list = memo.get(at) ?? await bing(q, page, hints, noun, style); if (list.length) { memo.set(at, list); from.set(key, 'bing'); return list; } } catch { /* dùng Wikimedia */ }
    if (!page) from.delete(key);
  }
  return commons(style === 'drawn' ? q + ' drawing' : q, from.get(key) === 'bing' ? Math.max(0, page - pages) : page);
}
function commons(q, page) {
  const key = q.toLowerCase().trim() + '|' + page;
  if (!memo.has(key)) {
    const u = new URL(API); u.search = new URLSearchParams({ action: 'query', format: 'json', formatversion: 2, origin: '*', generator: 'search', gsrnamespace: 6, gsrsearch: q + ' filetype:bitmap filew:>300', gsrlimit: 12, gsroffset: page * 12, prop: 'imageinfo', iiprop: 'url|mime|extmetadata', iiurlwidth: 500, iiextmetadatafilter: 'Artist|LicenseShortName' });
    memo.set(key, fetch(u).then((r) => { if (r.status === 429 || r.status >= 500) throw Object.assign(new Error('busy'), { busy: true }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then((d) => parse(d)).catch((e) => { memo.delete(key); throw e; }));
  }
  return memo.get(key);
}
export const blob = async (p) => { if (p.blob) return await p.big?.() ?? p.blob; const r = await fetch(p.thumb); if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); };
