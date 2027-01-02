"""Dựng dữ liệu cụm từ: cụm động từ, thành ngữ, cụm cố định (có trong từ điển) và kết hợp từ (collocation).

    python3 tools/build_phrases.py <eve.jsonl.gz> app/dict tools/colloc_vi.tsv

Chạy sau build_dict.py. Nguồn: trường "collocations" của EVE (thống kê từ FineWiki CC BY-SA 4.0 và FineWeb-Edu ODC-By).
Kết quả: app/dict/phrases/p##.json, mỗi dòng [từ, {p, i, c}]; index.json là ranh giới mảnh.
  p, i, n: [cụm, nghĩa Việt] cho cụm động từ, thành ngữ và cụm từ nhiều chữ, cụm cố định
  c: [[nhãn mẫu, [[cụm, nghĩa Việt, câu Anh, câu Việt], …]], …]
"""
import bisect, collections, gzip, json, pathlib, re, sys

SRC, DICT, VI = sys.argv[1], pathlib.Path(sys.argv[2]), pathlib.Path(sys.argv[3])
# Ranh giới mảnh cố định: trình duyệt giữ file cũ rất lâu, đổi ranh giới thì file cũ và mới không khớp nhau
BOUNDS = ["aa", "divert", "luck", "sexual"]
R = {r["w"].lower(): r for f in sorted(DICT.glob("d*.json")) for r in json.loads(f.read_text())}
E = {k: r for k, r in R.items() if "s" in r}
LEM = {k: r["of"].lower() for k, r in R.items() if "of" in r}
PART = set("up down in on off out away back over through around round along by about after at for to into with from of across against apart aside forward together without upon onto ahead behind under".split())
STOP = PART | set("a an the and or but not no be is are was were been do does did have has had as if than that this it its my your his her our their me you him them us i we he she they someone something somebody one one's all so too very much more most what who how when where why which there here can will would may must 's s".split())
RUDE = re.compile(r"\b(fuck\w*|shit\w*|cunt|cock|dick|bitch|ass|arse|piss\w*|whore|slut|rape\w*|nigg\w*|tits|blow ?job|wank\w*|bugger|anal)\b|thô tục|tục tĩu|xúc phạm", re.I)
SPECIAL = re.compile(r"^\((Tech|Econ|động vật|thực vật|hoá|toán|hàng hải|giải phẫu|vật lý|quân sự|y học|kỹ thuật|kiến trúc|sử học|tôn giáo|cổ|như|hàng không|ngôn ngữ)")
toks = lambda t: re.findall(r"[a-z']+", t.lower())
lemmas = lambda w: {w, LEM.get(w, w)}

# ---------- Cụm có sẵn trong từ điển, gắn vào từng từ tạo nên nó ----------
phrases = collections.defaultdict(lambda: {"p": [], "i": [], "n": []})
for k, r in E.items():
    ws = r["w"].split()
    if len(ws) < 2 or ws[0][0].isupper() or ws[-1][0].isupper(): continue
    s = next((s for s in r["s"] if s.get("v")), None)
    if not s or s["p"] in ("proper noun", "prefix") or SPECIAL.match(s["v"]) or RUDE.search(r["w"] + " " + s["v"]): continue
    if re.match(r"xem ", s["v"]) and re.split(r"[;,(]", s["v"][4:])[0].strip().lower() in E and len(s["v"]) > 9 or s["v"].startswith("xem hot flush"): continue  # chỉ là chỉ dẫn "xem mục khác"
    z = r.get("z", 0)
    kind = "p" if s["p"] == "verb" and len(ws) <= 3 and set(ws[1:]) <= PART and ws[0] not in STOP else "i" if len(ws) >= 3 or s["p"] in ("phrase", "idiom") or (s["p"] == "verb" and ws[0] in E) else "n"
    if z < {"p": 2.2, "i": 1.8, "n": 2.8}[kind]: continue
    v = re.split(r";\s*", re.sub(r"^\((?:Nghĩa đen|Mỹ|thông tục|nghĩa bóng|thành ngữ tính)[^)]*\)\s*", "", s["v"])); v = "; ".join(v[:2])
    for w in dict.fromkeys(ws if kind != "p" else ws[:1]):
        for b in lemmas(w.lower()):
            if b in E and b not in STOP and len(b) > 1: phrases[b][kind].append((z, r["w"], v[:90]))
CAP = {"p": 14, "i": 8, "n": 8}

# ---------- Kho câu song ngữ để lấy câu minh họa và mạo từ ----------
sent = {}
for r in E.values():
    for a in [r.get("x", [])] + [s.get("x", []) for s in r["s"]]:
        for e, v in a:
            if v: sent.setdefault(e, v)
where = collections.defaultdict(lambda: collections.defaultdict(list)); words_of = {}
for e in sent:
    words_of[e] = toks(e)
    for i, w in enumerate(words_of[e]):
        for b in lemmas(w): where[b][e].append(i)
used = collections.Counter()


DET = {"a", "an", "the", "my", "your", "his", "her", "its", "our", "their", "this", "that", "no"}


def find(a, b, gap, verb=False):
    """verb: a là động từ nên không đứng ngay sau mạo từ (an appeal against the decision). Câu song ngữ có a đứng trước b, cách nhau tối đa gap chữ; ưu tiên gần, rồi ngắn vừa."""
    A, B, out = where.get(a, {}), where.get(b, {}), []
    for e in (A.keys() & B.keys()):
        t = words_of[e]
        d = min((j - i for i in A[e] for j in B[e] if 0 < j - i <= gap and not (verb and i and t[i - 1] in DET) and not {"to", "and", "or", "that"} & set(t[i + 1:j])), default=0)
        if d: out.append((d, abs(len(e) - 55), e))
    return sorted(out)


def article(a, n, hits, texts):
    """Dạng danh từ sau động từ: a/an, the, số nhiều hay để trơn, theo câu thật rồi mới theo nhãn đếm được."""
    vote = collections.Counter()
    for t in texts + [words_of[h[2]] for h in hits[:12]]:
        for i, w in enumerate(t):
            if a not in lemmas(w): continue
            for j in range(i + 1, min(i + 5, len(t))):
                if n in lemmas(t[j]):
                    mid = t[i + 1:j]; pl = t[j] != n
                    vote["pl" if pl else "a" if {"a", "an"} & set(mid) else "the" if mid and mid[0] in ("the", "its", "his", "her", "their", "my", "your", "our") else "" if not mid else "?"] += 1
                    break
    s = next((s for s in E.get(n, {}).get("s", []) if s["p"] == "noun"), None); g = (s or {}).get("g", "")
    count, mass = re.search(r"\[[^]]*\bC\b", g), re.search(r"\[[^]]*\bU\b", g)
    best = max((k for k in vote if k != "?"), key=lambda k: vote[k], default=None)
    if "[plural]" in g or (best == "pl" and not vote["a"] and not vote["the"]): return plural(n)
    if vote["a"] and vote["a"] >= vote[""]: return an(n)
    if vote[""]: return n
    if best == "the": return "the " + n
    return n if mass or not count else an(n)


PL = {}
for f, l in LEM.items():
    if f in (l + "s", l + "es", l[:-1] + "ies", l[:-1] + "ves", l[:-2] + "ves"): PL.setdefault(l, f)
PL.update(child="children", man="men", woman="women", foot="feet", tooth="teeth", person="people", criterion="criteria", phenomenon="phenomena")
plural = lambda n: n if n.endswith("s") and not n.endswith("ss") else PL.get(n, n + "s")
an = lambda n: ("an " if re.match(r"(?!uni|use|usu|euro|one\b|ut)[aeiou]|hour|hono|heir", n) else "a ") + n
third = lambda v: third(v.split()[0]) + " " + v.split(" ", 1)[1] if " " in v else {"be": "is", "have": "has", "go": "goes", "do": "does"}.get(v, v[:-1] + "ies" if re.search(r"[^aeiou]y$", v) else v + "es" if re.search(r"(s|x|z|ch|sh|o)$", v) else v + "s")
LABEL = {("noun", "verb + {w}"): "v_", ("noun", "adj + {w}"): "a_", ("noun", "{w} + verb"): "_v", ("noun", "{w} + prep"): "_p", ("verb", "{w} + noun"): "_n", ("verb", "{w} + adverb"): "_r",
         ("verb", "{w} + prep"): "_p", ("adjective", "{w} + noun"): "_n", ("adjective", "adverb + {w}"): "r_", ("adjective", "{w} + prep"): "_p", ("adverb", "verb + {w}"): "v_", ("adverb", "{w} + adj"): "_a"}
# Nghĩa soạn tay: dạng máy dựng \t nghĩa Việt [\t dạng đúng để hiển thị]
vi = {l.split("\t")[0]: l.split("\t")[1:] for l in VI.read_text(encoding="utf-8").splitlines() if "\t" in l}
WEAK = {"set up", "found", "line", "note", "see", "include", "say", "be", "such", "other", "several", "same", "many", "numerous", "various", "own", "like", "attribute", "detail", "begin", "start", "continue", "try", "want", "need", "become", "remain"}
OPEN = {"v_": 3, "a_": 4, "_n": 4, "_r": 3, "_v": 2, "_p": 3, "r_": 3, "_a": 3}
col, todo, memo = {}, [], {}


def build(h, pos, lab, x):
    w = x["w"].lower(); key = (h, pos, lab, w)
    first, last = (h, w) if lab[0] == "_" else (w, h)
    vo = lab == "v_" and pos == "noun" or lab == "_n" and pos == "verb"
    hits = find(first.split()[-1], last, 4 if vo else 2 if lab in ("_r", "v_") else 1, vo)
    swap = lab == "_r" and not hits and bool(find(w, h, 1))  # trạng từ hay đứng trước động từ
    if swap: hits, first, last = find(w, h, 1), w, h
    ex = (x.get("ex") or {}).get("text", "")
    if vo:
        show = first + " " + article(first.split()[0], last, hits, [toks(ex)] if ex else [])
    elif lab == "_v":
        s = next((s for s in E[h]["s"] if s["p"] == "noun"), {}); show = (plural(h) + " " + last) if "[plural]" in s.get("g", "") or h in ("people", "police") else h + " " + third(last)
    elif lab in ("a_", "_n") and "[plural]" in next((s for s in E.get(last, {}).get("s", []) if s["p"] == "noun"), {}).get("g", ""): show = first + " " + plural(last)
    else: show = first + " " + last
    e = E.get(show) or E.get(first + " " + last); m = next((s["v"] for s in e["s"] if s.get("v")), "") if e else ""
    m = "; ".join(re.split(r";\s*", m)[:2])
    if m in ("xem degree", "xem hot flush"): m = ""
    if show in vi: m, show = vi[show][0], vi[show][-1] if len(vi[show]) > 1 else show
    return show, m, hits, ex


for l in gzip.open(SRC, "rt", encoding="utf-8"):
    if '"collocations"' not in l: continue
    d = json.loads(l); h = d["headword"].lower()
    if d.get("tier", 3) > 2 or h not in E or h in col or E[h]["w"] != d["headword"] or " " in h: continue
    rows = []
    for pos, g in (d.get("collocations") or {}).items():
        for pat, a in g.items():
            lab, got = LABEL[pos, pat], []
            for x in sorted(a, key=lambda x: -x["ld"]):
                if x["w"] in WEAK or x["ld"] < 6.3 or RUDE.search(x["w"] + " " + h) or x["w"].lower() == h: continue
                show, m, hits, ex = build(h, pos, lab, x)
                got.append((x["ld"] + (2 if m else 1.2 if hits else 0), show, m, hits, ex, x["ld"]))
            got.sort(key=lambda g: -g[0]); got = got[:OPEN[lab]]
            if got: rows.append((lab, got))
    if not rows: continue
    col[h] = []
    for lab, got in rows:
        out = []
        for _, show, m, hits, ex, ld in got:
            if hits: e = min(hits[:4], key=lambda t: (used[t[2]], t))[2]; used[e] += 1; pair = [e, sent[e]]
            else: pair = [ex, ""] if 20 <= len(ex) <= 110 else ["", ""]
            if m or pair[1]: out.append([show, m, *(pair if pair[1] else ["", ""])])
            else: todo.append((E[h].get("l", "") or "Z", -E[h].get("z", 0), ld, show, h))
        if out: col[h].append([lab, out])

rows = []
for w in sorted(set(col) | set(phrases)):
    o = {}
    for k in "pin":
        a = sorted(phrases[w][k], reverse=True) if w in phrases else []
        if a: o[k] = [[p, v] for _, p, v in dict.fromkeys(a)][:CAP[k]]
    have = {p for k in "pin" for p, _ in o.get(k, [])}
    c = [[lab, [x for x in xs if x[0] not in have]] for lab, xs in col.get(w, [])]
    c = [x for x in c if x[1]]
    if c: o["c"] = c
    if o: rows.append([w, o])
OUT = DICT / "phrases"; OUT.mkdir(exist_ok=True)
for f in OUT.glob("*.json"): f.unlink()
parts = [[] for _ in BOUNDS]
for i, (w, o) in enumerate(rows):
    for g in o.get("c", []):
        for x in g[1]:
            while x and not x[-1]: x.pop()
    parts[max(0, bisect.bisect_right(BOUNDS, w) - 1)].append(json.dumps([w, o], ensure_ascii=False, separators=(",", ":")))
for i, p in enumerate(parts): (OUT / f"p{i:02}.json").write_text("[\n" + ",\n".join(p) + "\n]\n", encoding="utf-8")
(OUT / "index.json").write_text(json.dumps(BOUNDS, ensure_ascii=False))
allc = [x for _, o in rows for g in o.get("c", []) for x in g[1]]
lv = collections.Counter(); hv = collections.Counter()
for k, r in E.items(): lv[r.get("l", "-")] += 1
for w, _ in rows: hv[E[w].get("l", "-")] += 1
print({k: f"{hv[k]}/{lv[k]}" for k in lv})
print(len(rows), "từ,", len(BOUNDS), "mảnh; collocation", len(allc), "có nghĩa", sum(len(x) > 1 and bool(x[1]) for x in allc), "có câu dịch", sum(len(x) > 3 for x in allc), "; cụm động từ", sum(len(o.get("p", [])) for _, o in rows))
todo.sort(key=lambda t: (t[0], t[1]))
pathlib.Path(sys.argv[sys.argv.index("--todo") + 1]).write_text(json.dumps(todo)) if "--todo" in sys.argv else None
