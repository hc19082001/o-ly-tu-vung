"""Dựng từ điển đóng gói cho app từ eve.jsonl.gz.

    python3 tools/build_dict.py <eve.jsonl.gz> app/dict

Nguồn: https://github.com/quangnd159/eve-dictionary/releases (GPL-2.0 + CC BY-SA 4.0, xem NGUON-DU-LIEU.md)
Kết quả: các mảnh d###.json (mỗi dòng một mục), index.json (ranh giới mảnh), words.json (gợi ý chính tả).
"""
import gzip, json, re, sys, pathlib

SRC, OUT = sys.argv[1], pathlib.Path(sys.argv[2])
SHARD = 900_000  # byte mỗi mảnh: tra một từ chỉ tải một mảnh
OK = re.compile(r"^[A-Za-z][A-Za-z' .-]*$")
SUFFIX = re.compile(r"^(s|es|e|i|y)?(er|or|ion|ation|ition|ment|ness|ity|ty|ance|ence|ancy|ency|al|ial|ful|less|ous|ious|ive|ative|able|ible|ly|ally|ily|ic|ical|ish|ism|ist|ize|ise|en|hood|ship|dom|th|y|ing|ed)+$")
AUDIO = "https://upload.wikimedia.org/wikipedia/commons/"
OLD = {"obsolete", "archaic", "historical", "dated", "rare"}


def audio(urls):
    """Chọn một file giọng Mỹ và một file giọng Anh."""
    us = uk = any_ = ""
    for u in urls:
        if not u.startswith(AUDIO) or not u.endswith(".mp3"):
            continue
        n, low = u[len(AUDIO):], u.lower()
        if "en-us" in low: us = us or n
        elif "en-uk" in low or "en-gb" in low: uk = uk or n
        else: any_ = any_ or n
    return us or ("" if uk else any_), uk


def examples(*groups, cap=3):
    out, seen = [], set()
    for g in groups:
        for en, vi in g:
            en = (en or "").strip()
            if 8 <= len(en) <= 170 and en not in seen:
                seen.add(en); out.append([en, (vi or "").strip()])
    out.sort(key=lambda e: not e[1])  # câu có bản dịch đứng trước
    return out[:cap]


def senses(d):
    out = []
    for s in d.get("learner", []):
        ex = s.get("ex") or {}
        out.append(dict(p=s.get("pos", ""), v=s["vi"], d=s["def"], g=" ".join(x for x in (s.get("grammar"), s.get("label")) if x),
                        x=examples([(ex.get("en"), ex.get("vi"))]), ai=1))
    if out:
        return out[:10]
    for p in d["pos"]:
        hit = False
        for s in p.get("senses", []):
            if s.get("vi") and not OLD & set(s.get("tags", [])):
                hit = True
                out.append(dict(p=p["pos"], v="; ".join(s["vi"][:4]), d=s["gloss"], g="",
                                x=examples([(e["en"], e["vi"]) for e in s.get("vi_examples", [])],
                                           [(e["text"], e.get("translation")) for e in s.get("examples", [])], cap=2)))
        if not hit:
            glosses = [s["gloss"] for s in p.get("senses", []) if not OLD & set(s.get("tags", []))]
            ms = [m for g in p.get("vi", []) for m in g["meanings"]][:4]
            for m in ms:
                # Chỉ ghép định nghĩa Anh với nghĩa Việt khi mỗi bên có đúng một nghĩa
                out.append(dict(p=p["pos"], v=m["vi"], d=glosses[0] if len(glosses) == len(ms) == 1 else "", g="",
                                x=examples([(e["en"], e["vi"]) for e in m.get("examples", [])], cap=2)))
    return out[:10]


raw = {}
for line in gzip.open(SRC, "rt", encoding="utf-8"):
    d = json.loads(line)
    w = d.get("headword")
    if w and d.get("tier", 3) <= 2 and not d.get("variant_of") and len(w) <= 40 and OK.match(w):
        raw[w] = d

recs, forms = {}, {}
for w, d in raw.items():
    ss = senses(d)
    lemma = next((f["lemma"] for f in d.get("form_of", []) if f["lemma"] in raw and f["lemma"] != w), None)
    if lemma and not d.get("learner"):
        forms[w.lower()] = lemma
        continue
    if not ss:
        continue
    us, uk = audio(d.get("audio", []))
    ipa = d.get("ipa", {})
    ipa = {k: v.replace("ɹ", "r") for k, v in ipa.items()}
    # Một chữ nhiều cách đọc (lead, present): ghi phiên âm theo từ loại, bỏ file âm vì không rõ thuộc nghĩa nào
    by = {}
    for p in d["pos"]:
        if p.get("ipa"):
            i = p["ipa"].get("us") or p["ipa"].get("uk")
            i = i and i.replace("ɹ", "r")
            if i and i not in by.setdefault(p["pos"], []): by[p["pos"]].append(i)
    if len({i for v in by.values() for i in v}) > 1:
        us = uk = ""
        ipa = {"us": " hoặc ".join(dict.fromkeys(i for v in by.values() for i in v))}
        for s in ss:
            if len(by.get(s["p"], [])) == 1: s["i"] = by[s["p"]][0]
    r = dict(w=w, us=ipa.get("us", ""), uk=ipa.get("uk", ""), au=us, ak=uk, l=d.get("cefr", {}).get("level", ""),
             z=d.get("frequency", {}).get("zipf") or 0, s=ss,
             x=examples([(e["en"], e["vi"]) for p in d["pos"] for e in p.get("examples_vi", [])], cap=4),
             f=[[f["word"], f["pos"]] for f in d.get("family", [])][:10])
    recs[w.lower()] = r if w.lower() not in recs or r["z"] > recs[w.lower()]["z"] else recs[w.lower()]

extra = 0
for k, r in recs.items():
    d = raw[r["w"]]
    for f in d.get("lookup_forms", []):
        if f.lower() not in recs and f not in d.get("claimed_forms", []) and OK.match(f):
            forms.setdefault(f.lower(), r["w"])
    if not r["f"] and len(k) > 3 and " " not in k:  # WordNet không có: lấy từ phái sinh bằng hậu tố trong Wiktionary
        stem = k[:-1] if k[-1] in "ey" else k
        for p in d["pos"]:
            for x in p.get("derived", []):
                o = recs.get(x.lower())
                if o and x.lower().startswith(stem) and SUFFIX.match(x.lower()[len(stem):]) and [x, o["s"][0]["p"]] not in r["f"]:
                    r["f"].append([x, o["s"][0]["p"]])
        r["f"] = r["f"][:8]
        extra += bool(r["f"])
# Họ từ chỉ giữ từ tra được, không lặp chính nó
for k, r in recs.items():
    r["f"] = [f for f in r["f"] if f[0].lower() in recs and f[0].lower() != k]

rows = [(k, {a: b for a, b in r.items() if b}) for k, r in recs.items()]
rows += [(k, {"w": k, "of": v}) for k, v in forms.items() if k not in recs and v.lower() in recs]
rows.sort()
OUT.mkdir(parents=True, exist_ok=True)
for f in OUT.glob("*.json"): f.unlink()
bounds, buf, size = [], [], 0


def flush():
    global buf, size
    if buf:
        (OUT / f"d{len(bounds):03}.json").write_text("[\n" + ",\n".join(b for _, b in buf) + "\n]\n", encoding="utf-8")
        bounds.append(buf[0][0]); buf, size = [], 0


for k, r in rows:
    s = json.dumps(r, ensure_ascii=False, separators=(",", ":"))
    buf.append((k, s)); size += len(s.encode())
    if size > SHARD: flush()
flush()
(OUT / "index.json").write_text(json.dumps(bounds, ensure_ascii=False, indent=0))
words = sorted((r for r in recs.values() if r["z"] >= 1.5), key=lambda r: -r["z"])
(OUT / "words.json").write_text("[\n" + ",\n".join(json.dumps(r["w"]) for r in words) + "\n]\n")
n = len(recs)
print(f"{n} mục, {len(rows)-n} dạng biến đổi, {len(bounds)} mảnh, {len(words)} từ gợi ý, họ từ bổ sung {extra}")
for a in ("us", "au", "f", "x", "l"): print(a, sum(bool(r[a]) for r in recs.values()))
