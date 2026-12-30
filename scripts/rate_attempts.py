import json
from pathlib import Path
from collections import Counter, defaultdict

rows = []
for run in sorted(Path('out/rate').glob('run-*')):
    for f in sorted(run.glob('*/checks.json')):
        try:
            d = json.loads(f.read_text(encoding='utf-8'))
        except Exception:
            continue
        rows.append((run.name, f.parent.name, d))

# attemptLog holds ONLY failed attempts. The true denominator is the result's own `attempts`, which
# counts every attempt including the one that succeeded.
total_attempts = sum(int(d.get('attempts') or 0) for _, _, d in rows)
failed_attempts = sum(len(d.get('attemptLog') or []) for _, _, d in rows)

per_check = Counter()
cases_of = defaultdict(set)
for _, case, d in rows:
    for a in d.get('attemptLog') or []:
        for c in a.get('refusedBy') or []:
            per_check[c] += 1
            cases_of[c].add(case)

first_try = sum(1 for _, _, d in rows if not (d.get('attemptLog') or []))
print(f'passes          : {len(set(r for r, _, _ in rows))}')
print(f'case-runs       : {len(rows)}')
print(f'attempts made   : {total_attempts}   (failed {failed_attempts}, first-try passes {first_try})')
print()
print(f'{"check":34}{"fired":>7}{"of attempts":>13}{"cases":>8}')
for c, n in per_check.most_common():
    print(f'{c:34}{n:>7}{n*100/max(total_attempts,1):>12.0f}%{len(cases_of[c]):>8}')
print()
print('per case-run: attempts made, and which checks fired on each attempt')
for run, case, d in rows:
    log = d.get('attemptLog') or []
    chain = ' -> '.join(f"{a.get('attempt')}:{'+'.join(a.get('refusedBy') or [])}" for a in log) or 'clean first try'
    print(f'{run:6} {case:12} n={d.get("attempts")}  {chain}')
