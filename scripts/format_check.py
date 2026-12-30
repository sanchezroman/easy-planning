"""
Independent format check on the exported DOCX. Section 9 requires a format check on the
exported file: table count, row and column labels in order and worded exactly as Section 5,
column widths, shading, fonts.

This reads the file back with python-docx, so it does not trust the exporter's own view of what
it wrote. Run after scripts/export-docx.ts.

Usage: python scripts/format_check.py out/LP_G10_Science_20261125.docx
"""
import sys
import json
from docx import Document
from docx.oxml.ns import qn

PATH = sys.argv[1]
doc = Document(PATH)

results = []


def check(cid, label, ok, detail):
    results.append({"id": cid, "label": label, "ok": bool(ok), "detail": detail})


def shd(cell):
    tcPr = cell._tc.tcPr
    if tcPr is None:
        return None
    s = tcPr.find(qn("w:shd"))
    return None if s is None else s.get(qn("w:fill"))


def widths_in(table):
    tg = table._tbl.find(qn("w:tblGrid"))
    if tg is None:
        return []
    return [round(int(g.get(qn("w:w"))) / 1440, 3) for g in tg.findall(qn("w:gridCol"))]


def tbl_jc(table):
    pr = table._tbl.tblPr
    if pr is None:
        return None
    j = pr.find(qn("w:jc"))
    return None if j is None else j.get(qn("w:val"))


def run_sizes(paragraph):
    out = set()
    for r in paragraph.runs:
        if r._element.rPr is None:
            continue
        s = r._element.rPr.find(qn("w:sz"))
        if s is not None:
            out.add(int(s.get(qn("w:val"))) / 2)
    return out


def run_colors(paragraph):
    out = set()
    for r in paragraph.runs:
        if r._element.rPr is None:
            continue
        c = r._element.rPr.find(qn("w:color"))
        if c is not None:
            out.add(c.get(qn("w:val")))
    return out


# 1. Page setup
s = doc.sections[0]
check(
    "page",
    "A4 portrait with 0.8 / 1.0 / 1.0 / 1.0 margins",
    abs(s.page_width.inches - 8.268) < 0.01 and abs(s.page_height.inches - 11.693) < 0.01
    and abs(s.top_margin.inches - 0.8) < 0.01 and abs(s.bottom_margin.inches - 1.0) < 0.01
    and abs(s.left_margin.inches - 1.0) < 0.01 and abs(s.right_margin.inches - 1.0) < 0.01,
    f"{s.page_width.inches:.3f}x{s.page_height.inches:.3f} in, margins {s.top_margin.inches:.2f}/{s.bottom_margin.inches:.2f}/{s.left_margin.inches:.2f}/{s.right_margin.inches:.2f}",
)

# 2. Top-level tables. The Part I and Part II tables live at body level, and so do the activity
# sheets' stimulus tables in the appendix. Identify the two contract tables by their first cell
# instead of by position or count.
top = doc.tables
part1 = next((t for t in top if t.rows[0].cells[0].text.strip() == "Date"), None)
part2 = next((t for t in top if t.rows[0].cells[0].text.strip() == "Part II" and len(t.columns) == 4), None)
check(
    "tables.count",
    "Part I and Part II tables both present at body level",
    part1 is not None and part2 is not None,
    f"{len(top)} body-level tables; Part I {'found' if part1 is not None else 'MISSING'}, Part II {'found' if part2 is not None else 'MISSING'}",
)
if part1 is None or part2 is None:
    print(json.dumps(results, indent=1))
    sys.exit(1)

# 3. Part I grid
w1 = widths_in(part1)
expected1 = [1.567, 0.556, 0.292, 0.262, 0.507, 0.566, 1.252, 1.124, 1.124]
check(
    "partI.grid",
    "Part I has the 9 measured columns",
    len(w1) == 9 and all(abs(a - b) < 0.02 for a, b in zip(w1, expected1)),
    f"{w1}",
)
check("partI.center", "Part I table is centred", tbl_jc(part1) == "center", f"jc={tbl_jc(part1)}")

# 4. Part I labels, in order
label_cells = []
for row in part1.rows:
    c = row.cells[0]
    label_cells.append(c.text.strip())
expected_labels = ["Date", "Part I", "Grade Level", "Content Standard", "Learning Competency",
                   "Learning Objectives", "Learning Materials", "Learning Resources"]
check(
    "partI.labels",
    "Part I labels are in the sample's order and wording",
    label_cells == expected_labels,
    f"{label_cells}",
)

# 5. Quarter label keeps its colon
strip = [c.text.strip() for c in part1.rows[0].cells]
check("partI.quarter", 'The label is exactly "Quarter:"', "Quarter:" in strip, f"row 0 = {strip}")

# 6. Label shading
shaded = [shd(part1.rows[3].cells[0]), shd(part1.rows[4].cells[0])]
check("partI.shading", "Label cells are shaded E7E6E6", all(x == "E7E6E6" for x in shaded), f"{shaded}")

# 7. Part II grid and headers
w2 = widths_in(part2)
expected2 = [0.983, 3.326, 1.812, 1.602]
check(
    "partII.grid",
    "Part II has the 4 measured columns",
    len(w2) == 4 and all(abs(a - b) < 0.02 for a, b in zip(w2, expected2)),
    f"{w2}",
)
check("partII.center", "Part II table is centred", tbl_jc(part2) == "center", f"jc={tbl_jc(part2)}")

headers = [c.text.strip() for c in part2.rows[1].cells]
expected_headers = ["Parts", "Teacher\u2019s activity", "Student\u2019s activity", "Annotation"]
check(
    "partII.headers",
    "Column headers worded exactly, with curly apostrophes",
    headers == expected_headers,
    f"{headers}",
)

# 8. Header row repeats. Word and LibreOffice only repeat a header block that begins at the
# table's FIRST row, so both row 0 (the banner) and row 1 (the column labels) must carry
# tblHeader. Gate C caught that marking row 1 alone repeats nothing.
def has_header_flag(row):
    trPr = row._tr.trPr
    return trPr is not None and trPr.find(qn("w:tblHeader")) is not None

flags = [has_header_flag(part2.rows[0]), has_header_flag(part2.rows[1])]
check(
    "partII.repeat",
    "Part II header block repeats across pages (banner and column labels both flagged)",
    all(flags),
    f"row0 tblHeader={flags[0]}, row1 tblHeader={flags[1]}",
)

# 9. Part labels in order
parts = [r.cells[0].text.strip().split("\n")[0] for r in part2.rows[2:]]
expected_parts = ["Preliminary Activities", "Elicit", "Engage", "Explore", "Explain",
                  "Elaborate", "Evaluate", "Extend"]
check("partII.parts", "The eight Parts appear in the sample's order", parts == expected_parts, f"{parts}")

# 10. Annotation headings are canonical, red, 10 pt
bad_headings = []
bad_style = []
for r in part2.rows[2:]:
    ann = r.cells[3]
    for p in ann.paragraphs:
        t = p.text.strip()
        if not t:
            continue
        if t.startswith("Indicator"):
            import re
            if not re.match(r"^Indicator \d+ \(PPST \d+\.\d+\.\d\) .+:$", t):
                bad_headings.append(t)
            if "EE0000" not in run_colors(p):
                bad_style.append(f"colour {run_colors(p)}: {t[:40]}")
            if not any(sz == 10.0 for sz in run_sizes(p)):
                bad_style.append(f"size {run_sizes(p)}: {t[:40]}")
check("ann.format", "Every annotation heading matches the canonical form", not bad_headings, f"{bad_headings[:3]}")
check("ann.style", "Every annotation heading is red EE0000 at 10 pt", not bad_style, f"{bad_style[:3]}")

# 11. Nested rubric with FFF2CC header
nested = []
for r in part2.rows:
    for c in r.cells:
        for nt in c.tables:
            hdr_fill = shd(nt.rows[0].cells[0])
            nested.append((len(nt.columns), hdr_fill, nt.rows[0].cells[0].text.strip()))
check(
    "rubric.real",
    "A real nested rubric table exists with a FFF2CC header row",
    any(n >= 5 and f == "FFF2CC" and t == "Criteria" for n, f, t in nested),
    f"nested tables: {nested}",
)

# 12. Declaration and signatures
all_text = "\n".join(p.text for p in doc.paragraphs)
check("ai.declaration", 'The "Declaration of AI Use" paragraph is present', "Declaration of AI Use" in all_text, "found" if "Declaration of AI Use" in all_text else "MISSING")
check("sig.prepared", '"Prepared by:" present', "Prepared by:" in all_text, "")
check("sig.reviewed", '"Reviewed by:" present', "Reviewed by:" in all_text, "")
check("sig.observed", '"Observed by:" present', "Observed by:" in all_text, "")

# 13. Appendix
check("appendix", "Activity Sheets appendix exists", "Activity Sheets" in all_text, "found" if "Activity Sheets" in all_text else "MISSING")
n_sheets = sum(1 for p in doc.paragraphs if p.text.strip().startswith("Activity Sheet "))
check("appendix.count", "One activity sheet per Explore group task", n_sheets == 4, f"{n_sheets} sheets")

# 14. No em dashes anywhere
emdash = []
for p in doc.paragraphs:
    if "\u2014" in p.text:
        emdash.append(p.text[:60])
for t in doc.tables:
    for r in t.rows:
        for c in r.cells:
            if "\u2014" in c.text:
                emdash.append(c.text[:60])
check("text.emdash", "No em dashes in the document", not emdash, f"{emdash[:3]}")

# 15. Fonts are Arial
fonts = set()
for p in doc.paragraphs:
    for r in p.runs:
        if r._element.rPr is not None:
            f = r._element.rPr.find(qn("w:rFonts"))
            if f is not None:
                fonts.add(f.get(qn("w:ascii")))
check("font", "Every explicit run font is Arial", fonts <= {"Arial"}, f"{fonts}")

# Report
print(json.dumps(results, indent=1))
failed = [r for r in results if not r["ok"]]
print()
print(f"{len(results) - len(failed)}/{len(results)} format checks passed")
for f in failed:
    print(f"  FAIL {f['id']}: {f['detail']}")
sys.exit(1 if failed else 0)
