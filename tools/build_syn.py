"""Từ đồng nghĩa có hình tương ứng, để gợi ý hình cho từ trừu tượng: python3 tools/build_syn.py <eve.jsonl.gz> app/pics"""
import gzip, json, sys
idx = json.load(open(sys.argv[2] + "/index.json"))
have = {r[2].lower() for r in idx} | {t for r in idx for t in r[3].split(",") if t}
rows = []
for line in gzip.open(sys.argv[1], "rt", encoding="utf-8"):
    if '"learner"' not in line: continue
    d = json.loads(line)
    if not d.get("learner"): continue
    w, out = d["headword"].lower(), []
    for p in d["pos"]:
        for s in p.get("synonyms", []) + [x for g in p.get("senses", [])[:4] for x in g.get("synonyms", [])[:5]]:
            s = s.lower()
            if s in have and s != w and s not in out: out.append(s)
    if out: rows.append(json.dumps([w, *out[:6]], ensure_ascii=False))
open(sys.argv[2] + "/syn.json", "w").write("[\n" + ",\n".join(rows) + "\n]\n")
print(len(rows), "từ có đồng nghĩa kèm hình")
