"""Extract ELK_G9 sample structure -> JSON + digest."""
import json
from docx import Document
from docx.oxml.ns import qn

PATH = r"C:\Users\nicol\Downloads\ELK G9 112426.docx"
OUT = r"C:\Users\nicol\easy-planning\docs\elk_extraction.json"


def emu_to_in(v):
    return None if v is None else round(int(v) / 914400, 3)


def shd(el):
    tcPr = el
    if tcPr is None:
        return None
    s = tcPr.find(qn('w:shd'))
    return None if s is None else s.get(qn('w:fill'))


doc = Document(PATH)
secs = []
for s in doc.sections:
    secs.append({'w': emu_to_in(s.page_width), 'h': emu_to_in(s.page_height),
                 'top': emu_to_in(s.top_margin), 'bottom': emu_to_in(s.bottom_margin),
                 'left': emu_to_in(s.left_margin), 'right': emu_to_in(s.right_margin),
                 'header_dist': emu_to_in(s.header_distance),
                 'footer_dist': emu_to_in(s.footer_distance),
                 'orient': str(s.orientation)})

hf = []
for s in doc.sections:
    hf.append({'header': [p.text for p in s.header.paragraphs],
               'footer': [p.text for p in s.footer.paragraphs],
               'linked_h': s.header.is_linked_to_previous,
               'linked_f': s.footer.is_linked_to_previous})

# paragraph outline with heading levels
outline = []
for p in doc.paragraphs:
    t = p.text.strip()
    if not t:
        continue
    runs = []
    for r in p.runs:
        if not r.text.strip():
            continue
        rPr = r._element.rPr
        sz = None; col = None; bold = None; font = None
        if rPr is not None:
            s_ = rPr.find(qn('w:sz'))
            if s_ is not None:
                sz = int(s_.get(qn('w:val'))) / 2
            c = rPr.find(qn('w:color'))
            if c is not None:
                col = c.get(qn('w:val'))
            b = rPr.find(qn('w:b'))
            if b is not None:
                bold = b.get(qn('w:val')) not in ('0', 'false')
            f = rPr.find(qn('w:rFonts'))
            if f is not None:
                font = f.get(qn('w:ascii'))
        runs.append({'t': r.text, 'sz': sz, 'c': col, 'b': bold, 'f': font})
        if len(runs) >= 3:
            break
    outline.append({'style': p.style.name, 'text': t, 'runs': runs,
                    'align': str(p.paragraph_format.alignment) if p.paragraph_format.alignment else None})

pages = []
for i, t in enumerate(doc.tables):
    grid = []
    tg = t._tbl.find(qn('w:tblGrid'))
    if tg is not None:
        grid = [emu_to_in(int(g.get(qn('w:w'))) * 635) for g in tg.findall(qn('w:gridCol'))]
    rows = []
    for row in t.rows:
        seen = set(); cells = []
        for c in row.cells:
            if id(c._tc) in seen:
                continue
            seen.add(id(c._tc))
            cells.append({'text': c.text[:160], 'shd': shd(c._tc.tcPr), 'w': emu_to_in(c.width)})
        rows.append(cells)
    pages.append({'i': i, 'grid': grid, 'n_rows': len(rows), 'rows': rows})

data = {'sections': secs, 'headers_footers': hf, 'outline': outline, 'tables': pages,
        'n_tables': len(doc.tables), 'n_paras': len(doc.paragraphs)}
json.dump(data, open(OUT, 'w', encoding='utf-8'), indent=1, ensure_ascii=False)

print('SECTIONS:', json.dumps(secs, indent=1))
print('HF:', json.dumps(hf, ensure_ascii=False)[:600])
print('tables:', len(doc.tables), 'paras:', len(doc.paragraphs))
print('--- OUTLINE ---')
for o in outline:
    r = o['runs'][0] if o['runs'] else {}
    print(f"[{o['style']:<18}] sz={r.get('sz')} b={r.get('b')} c={r.get('c')} f={r.get('f')} al={o['align']} :: {o['text'][:95]}")
