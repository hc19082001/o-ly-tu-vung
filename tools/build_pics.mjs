// Dựng kho hình: node tools/build_pics.mjs <mulberry-symbols> <openmoji> <emojilib> app/pics
// Cần svgo@3 (npm i svgo@3, rồi đặt SVGO=đường dẫn tới thư mục node_modules/svgo).
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const { optimize } = createRequire(import.meta.url)(process.env.SVGO || 'svgo');
const [, , MUL, OM, EL, OUT] = process.argv, SHARD = 260_000, pics = [];
const squeeze = (raw) => { for (const plugins of [['preset-default'], [{ name: 'preset-default', params: { overrides: { convertPathData: false, mergePaths: false } } }]]) { try { const r = optimize(raw, { floatPrecision: 1, plugins: [...plugins, 'removeDimensions', 'removeScriptElement'] }).data; if (/viewBox/.test(r)) return r; } catch {} } return null; };
for (const f of fs.readdirSync(path.join(MUL, 'EN')).sort()) {
  const n = f.replace(/\.svg$/, '');
  if (!f.endsWith('.svg') || /^(flag|country|football_kit)_|^[A-Z0-9]$/.test(n)) continue;
  const verb = /,_to$/.test(n), label = n.replace(/_?,_to$/, '').replace(/_\d+[a-z]?$/, '').replace(/[_,]+/g, ' ').trim();
  const svg = squeeze(fs.readFileSync(path.join(MUL, 'EN', f), 'utf8'));
  if (svg && svg.length < 60000) pics.push({ id: 'm-' + n.replace(/[^A-Za-z0-9]+/g, '-'), label, tags: '', verb, svg });
}
const lib = JSON.parse(fs.readFileSync(path.join(EL, 'dist/emoji-en-US.json')));
for (const e of JSON.parse(fs.readFileSync(path.join(OM, 'data/openmoji.json')))) {
  if (e.skintone || e.subgroups === 'brand' || /^(extras-unicode|component)$/.test(e.group) || /legacy computing|regional|alphabet/.test(e.openmoji_tags + e.annotation)) continue;
  const svg = squeeze(fs.readFileSync(path.join(OM, 'color/svg', e.hexcode + '.svg'), 'utf8')); if (!svg || svg.length > 60000) continue;
  const tags = new Set([e.tags, e.openmoji_tags].join(',').split(',').concat(lib[e.emoji] ?? []).map((t) => t.replace(/_/g, ' ').trim().toLowerCase()).filter((t) => /^[a-z][a-z' -]+$/.test(t)));
  tags.delete(e.annotation.toLowerCase());
  pics.push({ id: 'o-' + e.hexcode, label: e.annotation.replace(/^flag: /, ''), tags: [...tags].slice(0, 24).join(','), verb: false, svg });
}
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
let buf = [], size = 0, n = 0; const index = [], ids = new Set();
const flush = () => { if (buf.length) fs.writeFileSync(path.join(OUT, `p${String(n++).padStart(3, '0')}.json`), '[\n' + buf.join(',\n') + '\n]\n'); buf = []; size = 0; };
for (const p of pics) { if (ids.has(p.id)) continue; ids.add(p.id); const s = JSON.stringify([p.id, p.svg]); buf.push(s); size += s.length; index.push(JSON.stringify([p.id, n, p.label, p.tags, p.verb ? 1 : 0])); if (size > SHARD) flush(); }
flush(); fs.writeFileSync(path.join(OUT, 'index.json'), '[\n' + index.join(',\n') + '\n]\n');
console.log(index.length, 'hình,', n, 'mảnh');
