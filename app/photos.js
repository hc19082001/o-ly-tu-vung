// Ảnh chụp từ Wikimedia Commons: miễn phí, không cần khóa. Chỉ dùng ở bản web riêng (claude.ai chặn tải từ trang khác).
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
export function search(q, page = 0) {
  const key = q.toLowerCase().trim() + '|' + page;
  if (!memo.has(key)) {
    const u = new URL(API); u.search = new URLSearchParams({ action: 'query', format: 'json', formatversion: 2, origin: '*', generator: 'search', gsrnamespace: 6, gsrsearch: q + ' filetype:bitmap filew:>300', gsrlimit: 12, gsroffset: page * 12, prop: 'imageinfo', iiprop: 'url|mime|extmetadata', iiurlwidth: 320, iiextmetadatafilter: 'Artist|LicenseShortName' });
    memo.set(key, fetch(u).then((r) => { if (r.status === 429 || r.status >= 500) throw Object.assign(new Error('busy'), { busy: true }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then((d) => parse(d)).catch((e) => { memo.delete(key); throw e; }));
  }
  return memo.get(key);
}
export const blob = (thumb) => fetch(thumb).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); });
