"""
Section 16 page check. Converts every generated file to PDF, renders every page, and measures each
page for text that runs past the margins or off the sheet. Vision comes after; this is the net that
catches the pages I would otherwise have to look at by hand.

Usage: python scripts/cases_check.py [id ...]
"""
import json
import subprocess
import sys
from pathlib import Path

import pymupdf

ROOT = Path('.')
CASES = ROOT / 'out' / 'cases'
SOFFICE = r'C:\Program Files\LibreOffice\program\soffice.exe'

# A4 portrait with the plan's margins, and 13.333in widescreen for slides. 1 inch = 72 pt.
MARGIN_PT = 56          # 0.78 in, the plan's left margin
TOL = 6                 # rounding slack


def convert(files, outdir):
    if not files:
        return
    subprocess.run(
        [SOFFICE, '--headless', '--convert-to', 'pdf', '--outdir', str(outdir.resolve())]
        + [str(f.resolve()) for f in files],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        check=False,
    )


def check_pdf(pdf_path, png_dir, prefix):
    doc = pymupdf.open(pdf_path)
    pages = []
    png_dir.mkdir(parents=True, exist_ok=True)
    for i, page in enumerate(doc, 1):
        w, h = page.rect.width, page.rect.height
        blocks = page.get_text('blocks')
        over_right = []
        over_bottom = []
        under_left = []
        for b in blocks:
            x0, y0, x1, y1, text = b[0], b[1], b[2], b[3], b[4]
            if not text.strip():
                continue
            if x1 > w - MARGIN_PT + TOL:
                over_right.append(round(x1 - (w - MARGIN_PT), 1))
            if y1 > h - MARGIN_PT / 2:
                over_bottom.append(round(y1 - (h - MARGIN_PT / 2), 1))
            if x0 < MARGIN_PT - TOL:
                under_left.append(round(MARGIN_PT - x0, 1))
        page.get_pixmap(dpi=100).save(png_dir / f'{prefix}_p{i:02d}.png')
        pages.append({
            'page': i,
            'size': f'{w:.0f}x{h:.0f}',
            'blocks': len(blocks),
            'over_right': len(over_right),
            'over_bottom': len(over_bottom),
            'under_left': len(under_left),
            'worst_right_pt': max(over_right) if over_right else 0,
            'worst_left_pt': max(under_left) if under_left else 0,
        })
    return {'pages': len(pages), 'detail': pages}


def main():
    only = sys.argv[1:]
    report = {}
    for case_dir in sorted(p for p in CASES.iterdir() if p.is_dir()):
        cid = case_dir.name
        if only and cid not in only:
            continue
        docs = [f for f in case_dir.iterdir() if f.suffix in ('.docx', '.pptx')]
        convert(docs, case_dir)
        entry = {}
        for f in sorted(case_dir.iterdir()):
            if f.suffix != '.pdf':
                continue
            stem = f.stem
            if stem.startswith('LP'):
                prefix = 'lp'
            elif stem.startswith('PPT'):
                prefix = 'ppt'
            else:
                prefix = 'elk'
            entry[prefix] = check_pdf(f, case_dir / 'png', prefix)
        report[cid] = entry

    (CASES / 'pages.json').write_text(json.dumps(report, indent=1))
    print(f'{"case":<14}{"file":<6}{"pp":>4}{"right":>7}{"left":>7}{"bottom":>8}  worst')
    bad = 0
    for cid, entry in report.items():
        for prefix, data in entry.items():
            r = sum(p['over_right'] for p in data['detail'])
            lb = sum(p['under_left'] for p in data['detail'])
            bt = sum(p['over_bottom'] for p in data['detail'])
            worst = max((p['worst_right_pt'] for p in data['detail']), default=0)
            flag = '  <-- CHECK' if (r or lb or worst > 20) else ''
            if flag:
                bad += 1
            print(f'{cid:<14}{prefix:<6}{data["pages"]:>4}{r:>7}{lb:>7}{bt:>8}  {worst:>5.1f}pt{flag}')
    print(f'\n{len(report)} cases, {sum(len(v) for v in report.values())} files, {bad} file(s) flagged')


if __name__ == '__main__':
    main()
