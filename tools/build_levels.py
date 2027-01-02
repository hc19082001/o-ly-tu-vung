"""Dựng app/dict/levels.json từ các mảnh từ điển: từ theo trình độ A1–C2, từ hay gặp đứng trước.
Chạy sau build_dict.py: python3 tools/build_levels.py
"""
import json
import re
from pathlib import Path

OUT = Path(__file__).parent.parent / "app/dict"
KEEP = {"noun", "verb", "adjective", "adverb", "phrasal verb"}
rows = {}
for f in sorted(OUT.glob("d*.json")):
    for r in json.loads(f.read_text()):
        if r.get("of") or not r.get("l") or not re.fullmatch(r"[a-z][a-z' -]{2,}", r["w"]):
            continue
        if r["s"][0]["p"] in KEEP and r["s"][0].get("v"):
            rows.setdefault(r["l"], []).append((-r.get("z", 0), r["w"]))
(OUT / "levels.json").write_text(json.dumps({l: [w for _, w in sorted(rows[l])] for l in sorted(rows)}, separators=(",", ":")) + "\n")
print({l: len(v) for l, v in rows.items()}, (OUT / "levels.json").stat().st_size)
