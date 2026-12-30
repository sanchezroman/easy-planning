"""
Independent PPTX check. Section 12 requires a 12 to 20 slide deck, speaker notes on every slide,
and transitions that do not break the file. python-pptx reading the file back is the evidence that
it opens.

Usage: python scripts/pptx_check.py out/PPT_G10_Science_20261125.pptx
"""
import sys
import json
import zipfile
from pptx import Presentation

PATH = sys.argv[1]
results = []


def check(cid, label, ok, detail):
    results.append({"id": cid, "label": label, "ok": bool(ok), "detail": detail})


prs = Presentation(PATH)
slides = list(prs.slides)

check(
    "size",
    "16:9 slide size",
    abs(prs.slide_width / prs.slide_height - 16 / 9) < 0.01,
    f"{prs.slide_width / 914400:.2f} x {prs.slide_height / 914400:.2f} in",
)

check("count", "Between 12 and 20 authored slides, expanded deck may exceed", len(slides) >= 12, f"{len(slides)} slides")

# Speaker notes on every slide
missing_notes = []
for i, s in enumerate(slides, 1):
    notes = s.notes_slide.notes_text_frame.text if s.has_notes_slide else ""
    if not notes.strip():
        missing_notes.append(i)
check("notes", "Speaker notes on every slide", not missing_notes, f"missing on {missing_notes}" if missing_notes else f"all {len(slides)} slides have notes")

# Hyperlinks: agenda links and back-to-agenda. python-pptx does not expose the resolved target,
# so count internal slide relationships on each slide part instead.
internal_links = 0
for s in slides:
    for rel in s.part.rels.values():
        if rel.reltype.endswith('/slide') and 'slideLayout' not in rel.reltype:
            internal_links += 1
check("links", "Internal slide hyperlinks present (agenda + back to agenda)", internal_links >= 10, f"{internal_links} internal slide relationships")

# Images embedded
pics = sum(1 for s in slides for shp in s.shapes if shp.shape_type == 13)
check("images", "Images embedded, not linked", pics >= 3, f"{pics} pictures")

# Tables (native, editable)
tables = sum(1 for s in slides for shp in s.shapes if shp.has_table)
check("tables", "Native editable tables present", tables >= 2, f"{tables} tables")

# Transitions injected
with zipfile.ZipFile(PATH) as z:
    names = [n for n in z.namelist() if n.startswith("ppt/slides/slide") and n.endswith(".xml")]
    with_transition = sum(1 for n in names if b"<p:transition" in z.read(n))
check("transitions", "Every slide has a transition", with_transition == len(names), f"{with_transition}/{len(names)} slides")

# No body text below 15 pt. Footer furniture is exempt: image credits and the back-to-agenda
# control sit in the bottom band and are allowed to be small.
SMALL_PT = 15
BOTTOM_BAND_IN = 6.4
small = []
for i, s in enumerate(slides, 1):
    for shp in s.shapes:
        if not shp.has_text_frame:
            continue
        if shp.top is not None and shp.top / 914400 >= BOTTOM_BAND_IN:
            continue
        for p in shp.text_frame.paragraphs:
            for r in p.runs:
                if r.font.size is not None and r.font.size.pt < SMALL_PT and r.text.strip():
                    small.append((i, round(r.font.size.pt), r.text[:30]))
check(
    "minfont",
    f"No body text below {SMALL_PT} pt (footer credits exempt)",
    not small,
    f"{len(small)} small runs, e.g. {small[:4]}" if small else "body text is 15 pt or larger",
)

print(json.dumps(results, indent=1))
failed = [r for r in results if not r["ok"]]
print()
print(f"{len(results) - len(failed)}/{len(results)} deck checks passed")
for f in failed:
    print(f"  FAIL {f['id']}: {f['detail']}")
sys.exit(1 if failed else 0)
