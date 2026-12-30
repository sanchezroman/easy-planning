"""Forensic extraction of Sample_Lesson_Plan.docx -> structured JSON."""
import json
import sys
from docx import Document
from docx.shared import Emu, Twips
from docx.oxml.ns import qn

PATH = r"C:\Users\nicol\Downloads\Sample_Lesson_Plan.docx"
OUT = r"C:\Users\nicol\easy-planning\docs\sample_extraction.json"


def emu_to_in(v):
    return None if v is None else round(int(v) / 914400, 3)


def cell_shading(cell):
    tcPr = cell._tc.tcPr
    if tcPr is None:
        return None
    shd = tcPr.find(qn('w:shd'))
    if shd is None:
        return None
    return shd.get(qn('w:fill'))


def cell_valign(cell):
    tcPr = cell._tc.tcPr
    if tcPr is None:
        return None
    v = tcPr.find(qn('w:vAlign'))
    return None if v is None else v.get(qn('w:val'))


def cell_borders(cell):
    tcPr = cell._tc.tcPr
    if tcPr is None:
        return None
    b = tcPr.find(qn('w:tcBorders'))
    if b is None:
        return None
    out = {}
    for edge in ('top', 'left', 'bottom', 'right'):
        e = b.find(qn('w:' + edge))
        if e is not None:
            out[edge] = {'val': e.get(qn('w:val')), 'sz': e.get(qn('w:sz')),
                         'color': e.get(qn('w:color'))}
    return out


def run_info(r):
    rPr = r._element.rPr
    size = None
    bold = None
    color = None
    font = None
    italic = None
    if rPr is not None:
        sz = rPr.find(qn('w:sz'))
        if sz is not None:
            size = int(sz.get(qn('w:val'))) / 2
        b = rPr.find(qn('w:b'))
        if b is not None:
            bold = b.get(qn('w:val')) not in ('0', 'false')
        i = rPr.find(qn('w:i'))
        if i is not None:
            italic = i.get(qn('w:val')) not in ('0', 'false')
        c = rPr.find(qn('w:color'))
        if c is not None:
            color = c.get(qn('w:val'))
        rFonts = rPr.find(qn('w:rFonts'))
        if rFonts is not None:
            font = rFonts.get(qn('w:ascii'))
    return {'text': r.text, 'size': size, 'bold': bold, 'italic': italic,
            'color': color, 'font': font}


def para_info(p):
    pf = p.paragraph_format
    runs = [run_info(r) for r in p.runs]
    return {
        'style': p.style.name,
        'align': str(pf.alignment) if pf.alignment is not None else None,
        'text': p.text,
        'runs': runs,
        'numPr': p._element.pPr is not None and p._element.pPr.find(qn('w:numPr')) is not None,
    }


def dump_table(t, name):
    tbl = t._tbl
    tblPr = tbl.tblPr
    grid = []
    tblGrid = tbl.find(qn('w:tblGrid'))
    if tblGrid is not None:
        for gc in tblGrid.findall(qn('w:gridCol')):
            grid.append(emu_to_in(int(gc.get(qn('w:w'))) * 635))  # twips->emu
    width = None
    layout = None
    jc = None
    if tblPr is not None:
        w = tblPr.find(qn('w:tblW'))
        if w is not None and w.get(qn('w:w')):
            width = emu_to_in(int(w.get(qn('w:w'))) * 635)
        l = tblPr.find(qn('w:tblLayout'))
        if l is not None:
            layout = l.get(qn('w:type'))
        j = tblPr.find(qn('w:jc'))
        if j is not None:
            jc = j.get(qn('w:val'))
    borders = None
    if tblPr is not None:
        b = tblPr.find(qn('w:tblBorders'))
        if b is not None:
            borders = {e.tag.split('}')[1]: {'val': e.get(qn('w:val')),
                                             'sz': e.get(qn('w:sz')),
                                             'color': e.get(qn('w:color'))}
                       for e in b}
    rows = []
    for ri, row in enumerate(t.rows):
        cells = []
        seen = set()
        for c in row.cells:
            if id(c._tc) in seen:
                continue
            seen.add(id(c._tc))
            tcPr = c._tc.tcPr
            span = None
            if tcPr is not None:
                gs = tcPr.find(qn('w:gridSpan'))
                if gs is not None:
                    span = int(gs.get(qn('w:val')))
            vm = None
            if tcPr is not None:
                v = tcPr.find(qn('w:vMerge'))
                if v is not None:
                    vm = v.get(qn('w:val')) or 'continue'
            cells.append({
                'text': c.text,
                'gridSpan': span,
                'vMerge': vm,
                'shading': cell_shading(c),
                'valign': cell_valign(c),
                'borders': cell_borders(c),
                'width_in': emu_to_in(c.width),
                'paras': [para_info(p) for p in c.paragraphs],
                'tables_nested': len(c.tables),
                'images': len(c._tc.findall('.//' + qn('a:blip'))),
            })
        trPr = row._tr.trPr
        h = None
        hdr = None
        if trPr is not None:
            hh = trPr.find(qn('w:trHeight'))
            if hh is not None:
                h = emu_to_in(int(hh.get(qn('w:val'))) * 635)
            hd = trPr.find(qn('w:tblHeader'))
            hdr = hd is not None
        rows.append({'index': ri, 'height_in': h, 'tblHeader': hdr, 'cells': cells})
    return {'name': name, 'width_in': width, 'layout': layout, 'jc': jc,
            'grid_in': grid, 'borders': borders, 'n_rows': len(rows), 'rows': rows}


doc = Document(PATH)
secs = []
for s in doc.sections:
    secs.append({
        'page_w_in': emu_to_in(s.page_width), 'page_h_in': emu_to_in(s.page_height),
        'top': emu_to_in(s.top_margin), 'bottom': emu_to_in(s.bottom_margin),
        'left': emu_to_in(s.left_margin), 'right': emu_to_in(s.right_margin),
        'header_dist': emu_to_in(s.header_distance), 'footer_dist': emu_to_in(s.footer_distance),
        'orientation': str(s.orientation),
    })

all_tables = []
# python-docx doc.tables only returns top-level tables; walk body in order
body = doc.element.body
top_tables = doc.tables
for i, t in enumerate(top_tables):
    all_tables.append(dump_table(t, f'top_table_{i}'))

styles = {}
for st in doc.styles:
    try:
        f = st.font
        styles[st.name] = {'type': str(st.type), 'size': f.size.pt if f.size else None,
                           'bold': f.bold, 'name': f.name}
    except Exception:
        pass

styles_used = {}
for p in doc.paragraphs:
    styles_used[p.style.name] = styles_used.get(p.style.name, 0) + 1
for t in top_tables:
    for row in t.rows:
        for c in row.cells:
            for p in c.paragraphs:
                styles_used[p.style.name] = styles_used.get(p.style.name, 0) + 1

imgs = []
for rel in doc.part.rels.values():
    if 'image' in rel.reltype:
        imgs.append({'target': rel.target_ref, 'size': len(rel.target_part.blob) if hasattr(rel, 'target_part') else None})

hdr_txt = []
for s in doc.sections:
    hdr_txt.append({'header': [p.text for p in s.header.paragraphs],
                    'footer': [p.text for p in s.footer.paragraphs],
                    'linked': s.header.is_linked_to_previous})

data = {
    'sections': secs,
    'n_top_tables': len(top_tables),
    'tables': all_tables,
    'paragraphs_top': [para_info(p) for p in doc.paragraphs if p.text.strip()],
    'n_images': len(imgs),
    'images': imgs,
    'headers_footers': hdr_txt,
    'styles_used': styles_used,
}
with open(OUT, 'w', encoding='utf-8') as f:
    json.dump(data, f, indent=1, ensure_ascii=False)

print('sections:', json.dumps(secs, indent=1))
print('top-level tables:', len(top_tables))
for t in all_tables:
    print(f"  {t['name']}: rows={t['n_rows']} grid={t['grid_in']} width={t['width_in']} jc={t['jc']} layout={t['layout']}")
print('images:', len(imgs))
print('headers/footers:', hdr_txt)
print('styles used:', styles_used)
print('top paragraphs:', len(data['paragraphs_top']))
for p in data['paragraphs_top'][:20]:
    print('  P:', repr(p['text'])[:100], p['style'])
print('written', OUT)
