"""
Build the Gate D (voice) brief for a new run from a generated plan, reusing the same sample text
the previous run was judged against so the comparison is like for like.

Usage: python scripts/voice_brief.py .tmp/g7-voice-plan.json RUN10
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
    plan_path, run = sys.argv[1], sys.argv[2]
    plan = json.loads(Path(plan_path).read_text(encoding='utf-8'))
    prev = Path('docs/gates/GATE_D_BRIEF_RUN9.md').read_text(encoding='utf-8')
    sample = prev.split('## THE SAMPLE', 1)[1].split('## THE GENERATED PLAN', 1)[0]
    # The split leaves the rest of the "## THE SAMPLE (real teacher...)" heading behind.
    if sample.lstrip().startswith('(real teacher'):
        sample = sample.lstrip().split('\n', 1)[1]

    L = [f'# GATE D ({run}) - VOICE REVIEW AFTER THE RUN 9 STRUCTURAL FIXES\n']
    L.append('DepEd Master Teacher, Region VI. Same reviewer, same sample, same question as run 9.\n')
    L.append('## Question\n')
    L.append('**Does the GENERATED text read like a Filipino DepEd teacher wrote it, or like AI? Quote the\n'
             'lines that give it away.** State PASS or FAIL for a real classroom observation.\n')
    L.append('If FAIL, classify each finding as STRUCTURAL (ordering, duplication, mother tongue, beat\n'
             'shape) or PROSE TEXTURE (word choice, rhythm, register). Be strict about the classification:\n'
             'structural means the document is wrong, texture means it is stiff.\n')
    L.append('The run 9 structural findings were: S9-1 Explore ordering (tasks before groups were formed),\n'
             'S9-2 a dangling fragment in the synthesis question, S9-3 an orphan learner line answering\n'
             'nothing. All three were fixed and were verified by direct inspection of the assembled plan.\n'
             'Six prose-texture findings were accepted by the owner under a stopping rule: "Take turns,\n'
             'Class." as the hook, a thesis-statement closer, "thoughtful choices" as NGO diction, a\n'
             'comma-spliced definition, uniformly grammatical learner lines, and mechanically even\n'
             'mother-tongue placement. Say whether they are still present, and whether anything NEW and\n'
             'structural appeared.\n')
    L.append('## THE SAMPLE (real teacher, the standard)')
    L.append(sample.strip())
    L.append('\n## THE GENERATED PLAN (this run)\n')

    meta = plan['meta']
    part1 = plan['partI']
    L.append(f"Grade {meta['gradeLevel']}, {meta['learningArea']}, section {meta.get('section') or 'n/a'}.")
    L.append(f"Topic: {part1['topic']}")
    L.append(f"Competency: {part1['learningCompetency']}\n")

    for part in ('Engage', 'Explore', 'Explain', 'Elaborate'):
        row = next((r for r in plan['partII'] if r['part'] == part), None)
        if not row:
            continue
        L.append(f'### Generated {part}, Teacher\n```\n{blocks_text(row["teacherActivity"])}\n```\n')
        L.append(f'### Generated {part}, Student\n```\n{blocks_text(row["studentActivity"])}\n```\n')

    elk = plan['elk']
    L.append('### Generated ELK, What I Need to Know')
    for p in elk['whatINeedToKnow']:
        L.append('- ' + p)
    L.append('')
    L.append('### Generated ELK, Guided Activity')
    L.append(f"**{elk['guidedActivity']['title']}**")
    for i, s in enumerate(elk['guidedActivity']['steps'], 1):
        L.append(f'{i}. {s}')
    L.append('')
    L.append('### Generated ELK, Lesson Proper headings')
    for s in elk['lessonProper']:
        L.append('- ' + s['heading'])
    L.append('')
    L.append('---\n\nReply with specific findings and concise next steps. Do not rewrite whole files.\n')

    out = Path(f'docs/gates/GATE_D_BRIEF_{run}.md')
    out.write_text('\n'.join(L), encoding='utf-8')
    print(f'wrote {out} ({len(chr(10).join(L))} chars)')


if __name__ == '__main__':
    main()
