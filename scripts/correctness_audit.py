"""
Correctness audit. Pulls every quantitative statement out of a generated plan and, where the
arithmetic is unambiguous, checks it. Anything the script cannot settle is printed for review.

This is deliberately independent of the competency and of the subject: the question is only whether
a stated number, change, distance or answer is true.

Usage: python scripts/correctness_audit.py [id ...]
"""
import json
import re
import sys
from pathlib import Path

CASES = Path('out/cases')

PESO = r'(?:PHP|P|\u20b1)\s?([0-9][0-9,]*(?:\.[0-9]+)?)'
SIGNED = r'([+-]\s?[0-9][0-9,]*(?:\.[0-9]+)?)'


def texts_of(plan):
    """Every piece of prose a learner or teacher would read, labelled by where it lives."""
    out = []

    def walk(blocks, where):
        for b in blocks:
            k = b.get('kind')
            if k == 'para':
                out.append((where, ''.join(r['text'] for r in b.get('runs', []))))
            elif k == 'groupTask':
                out.append((where + ' / task', b.get('heading', '') + '. ' + b.get('task', '')))
                for q in b.get('guideQuestions', []):
                    out.append((where + ' / guide', q))
                walk(b.get('blocks', []), where)
            elif k == 'table':
                for row in b.get('rows', []):
                    out.append((where + ' / table', ' | '.join(str(c) for c in row)))

    for row in plan['partII']:
        walk(row['teacherActivity'], f"{row['part']} teacher")
        walk(row['studentActivity'], f"{row['part']} learner")
    for i, it in enumerate(plan['evaluate']['items'], 1):
        stim = (it.get('stimulus') or {}).get('text') or (it.get('stimulus') or {}).get('stimulusText') or ''
        line = f"{it.get('stem', '')} {stim}".strip()
        out.append((f'item {i} stem', line))
        for j, o in enumerate(it.get('options', [])):
            out.append((f'item {i} option {"ABCD"[j]}', o.get('text', str(o))))
        out.append((f'item {i} KEY', f"answer index {it.get('answerId')}"))
    for s in plan['elk']['lessonProper']:
        for p in s.get('paragraphs', []):
            out.append(('ELK ' + s.get('heading', '')[:28], p))
    for i, s in enumerate(plan['elk']['guidedActivity'].get('steps', []), 1):
        out.append((f'ELK guided {i}', s))
    for i, it in enumerate(plan['elk']['assessment'], 1):
        out.append((f'ELK assessment {i}', it.get('stem', '')))
    return out


def num(s):
    return float(s.replace(',', ''))


def audit(plan, cid):
    findings = []
    checked = 0

    for where, text in texts_of(plan):
        if not text.strip():
            continue
        low = text.lower()

        # A stated signed change between two amounts: "from P13 to P17 ... +4"
        pairs = re.findall(PESO, text)
        if len(pairs) >= 2:
            signs = re.findall(SIGNED, text)
            if signs:
                a, b = num(pairs[0]), num(pairs[1])
                delta = b - a
                for s in signs:
                    claimed = num(s.replace(' ', ''))
                    checked += 1
                    if abs(claimed - delta) > 1e-6 and abs(abs(claimed) - abs(delta)) > 1e-6:
                        findings.append((where, f'change {a}->{b} is {delta:+.0f}, text says {claimed:+.0f}', text[:150]))

        # "absolute value of -4 is 4"
        m = re.search(r'absolute value of\s*(-?[0-9,.]+)\s*(?:is|=)\s*(-?[0-9,.]+)', low)
        if m:
            x, y = num(m.group(1)), num(m.group(2))
            checked += 1
            if abs(x) != abs(y) or y < 0:
                findings.append((where, f'|{x:g}| stated as {y:g}', text[:150]))

        # "N units from zero" where N is claimed for a stated integer
        m = re.search(r'(-?[0-9]+)\s*(?:is|are)\s*([0-9]+)\s*units?\s*(?:from|away from)\s*zero', low)
        if m:
            x, d = num(m.group(1)), num(m.group(2))
            checked += 1
            if abs(x) != d:
                findings.append((where, f'{x:g} is {abs(x):g} units from zero, text says {d:g}', text[:150]))

        # A comparison question about place value: "more thousands" etc. Flag for review always.
        if re.search(r'which .{0,60}(more|greater|bigger|less|smaller|higher|lower)', low) and pairs:
            findings.append((where, 'REVIEW comparison question', text[:180]))

    # Every numeric assessment item, with its keyed answer, for judgement.
    for i, it in enumerate(plan['evaluate']['items'], 1):
        opts = [o.get('text', str(o)) for o in it.get('options', [])]
        if not any(re.search(r'[0-9]', o) for o in opts):
            continue
        key = next((o.get('text') for o in it.get('options', []) if o.get('id') == it.get('answerId')), '?')
        findings.append((f'item {i} numeric', f'KEY = {key!r}',
                         (it.get('stem', '') + ' || ' + ' / '.join(opts))[:220])) 
    return checked, findings


def main():
    only = sys.argv[1:]
    total_checked = 0
    total_findings = 0
    for case_dir in sorted(p for p in CASES.iterdir() if p.is_dir()):
        cid = case_dir.name
        if only and cid not in only:
            continue
        pf = case_dir / 'plan.json'
        if not pf.exists():
            print(f'{cid}: no plan')
            continue
        plan = json.loads(pf.read_text(encoding='utf-8'))
        checked, findings = audit(plan, cid)
        total_checked += checked
        total_findings += len(findings)
        print(f'\n=== {cid}: {checked} arithmetic claim(s) checked, {len(findings)} flagged')
        for w, why, t in findings:
            print(f'  [{w}] {why}')
            print(f'      "{t}"')
    print(f'\nTOTAL: {total_checked} claims checked, {total_findings} flagged')


if __name__ == '__main__':
    main()
