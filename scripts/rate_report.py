"""
Rate report for the seven-case harness.

Reads out/rate/run-<n>/<case>/checks.json produced by the repeated cases.mjs runs and reports two
different things, because they answer different questions:

  BREADTH  how many of the seven CASES a check fires on, in any run. n=7. A check that fires on six
           of seven cases is miscalibrated no matter how rarely it fires within a case; the lesson is
           about the rule, not about any one lesson.

  DEPTH    for each check on each case, how many of the five RUNS it fired on. n=5. This is where
           sampling noise lives: at five passes only 1/5 and 4/5 are readable, because 2/5 and 3/5
           are the same number to a coin.

Breadth first, then depth. A broad check gets the stray-vs-systemic split; a narrow check firing on
one case repeatedly is telling you about that case, not the rule.

Usage: python scripts/rate_report.py [runs]
"""
import json
import os
import re
import sys
from collections import defaultdict

REQUESTED = int(sys.argv[1]) if len(sys.argv) > 1 else 5
RATE = sys.argv[2] if len(sys.argv) > 2 else 'out/rate'
CASES = ['g10-science', 'g9-ict', 'g1-mt', 'g3-math', 'g8-eng', 'g10-ap', 'g11-core']

# Only passes that produced all seven cases count. Dividing by the number of passes asked for would
# report a denominator of five for runs that never happened, and a check that fired in both real
# passes would print as 2/5 -- indistinguishable from a check that quietly stopped firing.
available = []
for n in range(1, REQUESTED + 1):
    root = os.path.join(RATE, f'run-{n}')
    if all(os.path.exists(os.path.join(root, c, 'checks.json')) for c in CASES):
        available.append(n)

RUNS = len(available)

fired = defaultdict(lambda: defaultdict(list))  # check -> case -> [run numbers]
seen_case = set()

for run in available:
    for case in CASES:
        path = os.path.join(RATE, f'run-{run}', case, 'checks.json')
        if not os.path.exists(path):
            continue
        seen_case.add(case)
        data = json.load(open(path, encoding='utf-8'))
        for result in data.get('results', []):
            if result.get('status') == 'fail':
                fired[result['id']][case].append(run)

if not fired:
    print(f'No usable rate data yet. Complete passes found: {RUNS} of {REQUESTED} requested.')
    print('A pass counts only when all 7 cases have checks.json.')
    raise SystemExit(0)

print(f'Rate report: {RUNS} complete pass(es) of {REQUESTED} requested (runs {", ".join(str(r) for r in available)})')
if RUNS < REQUESTED:
    print(f'PARTIAL SWEEP -- denominators are /{RUNS}, not /{REQUESTED}.')
print(f'{len(seen_case)} of 7 cases produced a plan\n')

print('BREADTH -- cases a check fires on, in any run (n=7)')
print(f'{"check":34}{"cases":>7}  {"runs":>4}   detail')
rows = sorted(fired.items(), key=lambda kv: (-len(kv[1]), kv[0]))
for check, per_case in rows:
    cases_fired = len(per_case)
    total = sum(len(v) for v in per_case.values())
    where = ', '.join(f'{c} {len(v)}/{RUNS}' for c, v in sorted(per_case.items()))
    # No BROAD label. Sorted by breadth, the number is the finding; a threshold here would become a
    # judgement dressed as a measurement, and it would be read cold later as one.
    print(f'{check:34}{cases_fired:>7}  {total:>4}   {where}')

print(f'\nDEPTH -- only checks that fired on more than one case (n={RUNS} per cell)')
print(f'{"check":30}' + ''.join(f'{c[:9]:>11}' for c in CASES))
for check, per_case in rows:
    if len(per_case) < 2:
        continue
    cells = ''.join(f'{str(len(per_case.get(c, []))) + "/" + str(RUNS):>11}' for c in CASES)
    print(f'{check:30}{cells}')

# ---------------------------------------------------------------------------------------------
# VOID FAILURES. Deliberately outside the breadth and depth grids and deliberately NOT subject to
# the completeness rule. A pass is excluded from those grids exactly when a void-grade check fired,
# which means the exclusion would remove from the denominator the very checks most worth measuring.
# These are read from run-N.log because a void failure throws before any checks.json is written.

print('\nVOID / NO-PLAN FAILURES -- every pass, including excluded ones')
print(f'{"case":16}{"passes without a plan":>22}   refused by')
any_void = False
for case in CASES:
    runs_out = []
    ids = []
    for n in range(1, REQUESTED + 1):
        log = os.path.join(RATE, f'run-{n}.log')
        if not os.path.exists(log):
            continue
        block, in_failed = None, False
        for line in open(log, encoding='utf-8', errors='replace'):
            m = re.match(r'^(\S+) generate \.\.\.', line)
            if m:
                block, in_failed = m.group(1), 'FAILED' in line
                if block == case and in_failed:
                    runs_out.append(n)
                    ids += re.findall(r'\b[a-z]+\.[a-zA-Z]+\b', line)
                continue
            if in_failed and block == case:
                ids += re.findall(r'\b[a-z]+\.[a-zA-Z]+\b', line)
    if runs_out:
        any_void = True
        uniq = ', '.join(sorted(set(ids))) or '(no check id in log)'
        print(f'{case:16}{", ".join("run-" + str(r) for r in runs_out):>22}   {uniq}')

if not any_void:
    print('  none -- every case produced a plan in every pass that ran')
