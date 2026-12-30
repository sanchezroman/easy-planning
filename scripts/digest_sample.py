"""Print a compact structural + styling digest of the sample extraction."""
import json

D = json.load(open(r"C:\Users\nicol\easy-planning\docs\sample_extraction.json", encoding="utf-8"))

def fmt_runs(paras, limit=3):
    out = []
    seen = set()
    for p in paras:
        for r in p["runs"]:
            if not r["text"].strip():
                continue
            key = (r["size"], r["bold"], r["italic"], r["color"], r["font"])
            if key in seen:
                continue
            seen.add(key)
            out.append(f"sz={r['size']} b={r['bold']} i={r['italic']} c={r['color']} f={r['font']}")
            if len(out) >= limit:
                return out
    return out

for t in D["tables"]:
    print("=" * 78)
    print(f"{t['name']}  rows={t['n_rows']} width={t['width_in']}in jc={t['jc']} layout={t['layout']}")
    print("grid:", t["grid_in"])
    if t["borders"]:
        print("borders:", json.dumps(t["borders"]))
    for row in t["rows"]:
        print(f"\n  ROW {row['index']}  h={row['height_in']} tblHeader={row['tblHeader']} cells={len(row['cells'])}")
        for ci, c in enumerate(row["cells"]):
            txt = c["text"].replace("\n", " | ")
            if len(txt) > 400:
                txt = txt[:400] + f" ...[+{len(c['text'])-400}]"
            print(f"    C{ci} span={c['gridSpan']} vM={c['vMerge']} shd={c['shading']} va={c['valign']} w={c['width_in']} img={c['images']} nested={c['tables_nested']}")
            for f in fmt_runs(c["paras"]):
                print(f"        style: {f}")
            print(f"        TXT: {txt!r}")

print("=" * 78)
print("TOP PARAGRAPHS")
for p in D["paragraphs_top"]:
    print(f"  [{p['style']}] align={p['align']} {p['text']!r}")
    for f in fmt_runs([p]):
        print(f"      {f}")
print("=" * 78)
print("HEADERS/FOOTERS:", json.dumps(D["headers_footers"]))
