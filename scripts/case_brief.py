"""
Build a grade-appropriateness brief for one generated case, for escalation to Claude.
Usage: python scripts/case_brief.py g1-mt
"""
import json
import sys
from pathlib import Path


def blocks_text(blocks):
    out = []
    for b in blocks:
        k = b.get('kind')
        if k == 'para':
            out.append(''.join(r['text'] for r in b.get('runs', [])))
        elif k == 'groupTask':
            out.append(f"[TASK] {b['heading']}")
            out.append('Task: ' + b['task'])
            for i, q in enumerate(b.get('guideQuestions', []), 1):
                out.append(f'{i}. {q}')
        elif k == 'table':
            out.append('[TABLE] ' + ' | '.join(b.get('headers', [])))
            for r in b.get('rows', []):
                out.append('  ' + ' | '.join(str(c) for c in r))
        elif k == 'rubric':
            out.append('[RUBRIC] ' + b.get('heading', ''))
    return '\n'.join(out)


def main():
    cid = sys.argv[1]
    plan = json.loads(Path(f'out/cases/{cid}/plan.json').read_text(encoding='utf-8'))
    meta, part1, elk = plan['meta'], plan['partI'], plan['elk']

    L = [f'# GRADE APPROPRIATENESS GATE - {cid}\n']
    L.append('You are a DepEd Master Teacher and a reading and language specialist in Region VI. You\n'
             'have taught this grade level. A lesson plan and a home learning kit were generated for the\n'
             'class below. Your job is to judge whether the LANGUAGE and the DEMANDS are right for this\n'
             'grade, not whether the format is right and not whether the mathematics is correct.\n')
    L.append('## The question\n')
    L.append('**Is this written for the grade it says it is for? Quote the specific lines that are too\n'
             'hard, too easy, or pitched at the wrong age, and say what a teacher of this grade would\n'
             'have written instead.**\n')
    L.append('Be exacting. Flag: sentence length and syntax, vocabulary, abstractness, reading load,\n'
             'the number of things a learner must hold in mind at once, whether the mother tongue is used\n'
             'the way this grade actually uses it, and whether an assessment item can be answered by a\n'
             'learner at this level without help.\n')
    L.append(f"## The class\n\nGrade {meta['gradeLevel']}, {meta['learningArea']}, section {meta.get('section') or 'n/a'}.\n"
             f"Learner level on record: {plan['inputs'].get('learnerLevel') or 'not stated'}. Class size {plan['inputs'].get('classSize') or 'n/a'}.\n"
             f"Mother tongue: {meta.get('motherTongue')}.\n")
    L.append(f"Topic: {part1['topic']}\n")
    L.append(f"Competency: {part1['learningCompetency']}\n")
    L.append('Objectives as written:\n')
    for o in part1['objectives']:
        L.append(f"- {o['domain']}: {o['text']}")
    L.append('')

    for part in ('Engage', 'Explore', 'Explain', 'Evaluate'):
        row = next((r for r in plan['partII'] if r['part'] == part), None)
        if not row:
            continue
        L.append(f'## The plan, {part}: teacher column\n```\n{blocks_text(row["teacherActivity"])}\n```\n')
        L.append(f'## The plan, {part}: learner column\n```\n{blocks_text(row["studentActivity"])}\n```\n')

    L.append('## The home kit, Lesson Proper\n')
    for s in elk['lessonProper']:
        L.append(f"### {s['heading']}\n")
        for p in s.get('paragraphs', []):
            L.append(p + '\n')
    L.append('## The home kit, Guided Activity\n')
    L.append(f"**{elk['guidedActivity']['title']}**\n")
    for i, s in enumerate(elk['guidedActivity']['steps'], 1):
        L.append(f'{i}. {s}')
    L.append('')
    L.append('## The home kit, Assessment\n')
    for i, it in enumerate(elk['assessment'], 1):
        L.append(f"**{i}. {it.get('stem', '')}**\n")
        if it.get('stimulusText'):
            L.append('   Data: ' + it['stimulusText'])
        for j, o in enumerate(it.get('options', [])):
            L.append(f"   {'ABCD'[j]}. {o.get('text', o)}")
        L.append('')

    L.append('---\n\nReply with specific findings and concise next steps. Do not rewrite whole files.\n')
    out = Path(f'docs/gates/GATE_CASE_{cid}.md')
    out.write_text('\n'.join(L), encoding='utf-8')
    print(f'wrote {out} ({len(chr(10).join(L))} chars)')


if __name__ == '__main__':
    main()
