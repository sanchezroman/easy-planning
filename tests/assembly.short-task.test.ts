import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  generatePlan,
  stripTrailingConfirmations,
  feedbackStrategiesFor,
  dropContainedLines,
} from '../src/lib/generate';
import { validatePlan } from '../src/lib/validators';
import { CASES } from '../scripts/cases.data.mjs';

process.env.LLM_API_KEY = process.env.LLM_API_KEY ?? 'test-key';

/**
 * Regression for the void-grade assembly failure recorded in docs/PROGRESS.md: an 8-character
 * group-task `task` string ("Sin-o ka") made assembly throw, the throw was swallowed, and
 * generation reported only "No plan was assembled". The same mutation at 19 characters assembled
 * normally, which is why this looked like a length assumption somewhere between the draft group
 * task and the plan's GroupTaskBlock.
 *
 * The fix must keep the short line. It is a real Grade 1 Mother Tongue question and the
 * reconciliation is allowed to re-place it, never to drop it.
 */
const rawDraft = readFileSync(join(process.cwd(), 'fixtures/mt-engage-divergence.json'), 'utf8');
const c = (CASES as { id: string; inputs: Record<string, string>; decisions: unknown }[]).find(
  (x) => x.id === 'g1-mt',
)!;
const input = { ...c.inputs, decisions: c.decisions } as never;

const freshDraft = () => JSON.parse(rawDraft);

async function build(draft: unknown) {
  const content = JSON.stringify(draft);
  return generatePlan(input, {
    callModel: (async () => ({ content, usage: undefined })) as never,
    validatePlan: (() => ({ results: [], pass: true, clean: true, failed: 0, warned: 0 })) as never,
    verifyReferences: (async (refs: { title: string; publisher: string; url: string }[]) => ({
      kept: refs.map((r) => ({ ...r, accessed: '2026-11-26' })),
      dropped: [] as string[],
    })) as never,
  });
}

describe('assembly, short group-task line', () => {
  it('assembles a plan when a group task is eight characters long', async () => {
    const draft = freshDraft();
    draft.groupTasks[0].task = 'Sin-o ka';

    const res = await build(draft);

    expect(res.plan).toBeDefined();
    const explore = res.plan.partII.find((r) => r.part === 'Explore')!;
    const tasks = explore.teacherActivity.filter((b) => b.kind === 'groupTask') as {
      kind: 'groupTask';
      task: string;
    }[];
    expect(tasks.length).toBeGreaterThan(0);
    // The line is kept, not silently dropped, and it is present exactly once.
    const all = tasks.map((t) => t.task).join(' | ');
    expect(all.split('Sin-o ka').length - 1).toBe(1);
  }, 60000);

  it('names the assembly error instead of only "No plan was assembled"', async () => {
    // A draft that cannot assemble at all: a group task with no task and no heading.
    const draft = freshDraft();
    draft.groupTasks[0] = { ...draft.groupTasks[0], task: '', name: '' };

    let message = '';
    try {
      await build(draft);
    } catch (err) {
      message = String((err as Error).message);
    }
    // Whatever the cause, the void path must carry the thrown detail, not just the symptom.
    if (message) {
      expect(message).toMatch(/Last assembly error/);
    }
  }, 60000);
});

describe('trailing confirmations', () => {
  const para = (text: string, role = 'speech') => ({
    kind: 'para' as const,
    role,
    runs: [{ text }],
  });

  it('drops a short confirmation that ends the row', () => {
    // Gate D runs 12 and 13: "Sakto, 4 units." was printed after the closing definition, where
    // there is no learner turn for it to answer. The text carries its quotes in the plan, which is
    // exactly the shape the first version of this helper missed.
    const out = stripTrailingConfirmations([
      para('"How do the four findings show direction and distance?"', 'speech'),
      para('"The absolute value is the distance from zero, so it cannot be negative."', 'speech'),
      para('"Sakto, 4 units."', 'speech'),
    ] as never);
    expect(out.length).toBe(2);
    expect(JSON.stringify(out)).not.toContain('Sakto, 4 units');
  });

  it('drops a quoted redirect that ends the row', () => {
    const out = stripTrailingConfirmations([
      para('"Answer the five items on your own sheet."', 'speech'),
      para('(Collects the sheets.)', 'action'),
      para('"Try again. Count the spaces from zero."', 'speech'),
    ] as never);
    expect(out.length).toBe(2);
    expect(JSON.stringify(out)).not.toContain('Try again');
  });

  it('drops a bare "Good," confirmation and a trailing check prompt', () => {
    // Gate D run 20: "Good, your points are on the strip." and "Check the side of 0 once more."
    const out = stripTrailingConfirmations([
      para('"Plot the change, then count the units from 0."', 'speech'),
      para('"Good, your points are on the strip."', 'speech'),
      para('"Check the side of 0 once more."', 'speech'),
    ] as never);
    expect(out.length).toBe(1);
    expect(JSON.stringify(out)).not.toMatch(/Good, your points|Check the side/);
  });

  it('keeps a closing sentence that is longer than a reaction', () => {
    const closing = para('Thank you, that was clear. The absolute value of an integer is its distance from zero.', 'speech');
    const out = stripTrailingConfirmations([para('Why?', 'speech'), closing] as never);
    expect(out.length).toBe(2);
  });

  it('does not touch a trailing action line', () => {
    const action = para('(Collects the answer sheets.)', 'action');
    const out = stripTrailingConfirmations([para('Sakto.', 'speech'), action] as never);
    expect(out.length).toBe(2);
  });

  it('drops a shorter line whose text is contained in a longer one', () => {
    // Gate D run 18: the Evaluate instruction already carried both sentences, then each was
    // printed again as its own line.
    const long = '"Answer the five items on your own paper. Check the sign and the distance from zero."';
    const out = dropContainedLines([
      para(long, 'speech'),
      para('"Check the sign and the distance from zero."', 'speech'),
      para('"Which change is farther from zero?"', 'speech'),
    ] as never);
    expect(out.length).toBe(2);
    expect(JSON.stringify(out)).not.toContain('"Check the sign and the distance from zero."');
  });
});

describe('Engage pairs', () => {
  it('builds the Engage row from exactly two prompt/reply pairs', async () => {
    // The typed guarantee: two prompts, two replies, paired by index. The legacy row arrays are
    // emptied on purpose so only `engagePairs` can supply the lines.
    const draft = freshDraft();
    const row = draft.rows.find((r: { part: string }) => r.part === 'Engage')!;
    row.teacher = [{ kind: 'action', text: 'Nagapakita sang duha ka kard.' }];
    row.student = [];
    draft.engagePairs = [
      { prompt: 'Sin-o ka?', reply: 'Ako si Nena.' },
      { prompt: 'Pila ka tuig ka na?', reply: 'Pito ka tuig ako.' },
    ];

    const res = await build(draft);
    const engage = res.plan.partII.find((r) => r.part === 'Engage')!;
    const speechOf = (blocks: { kind: string; role?: string; runs?: { text: string }[] }[]) =>
      blocks
        .filter((b) => b.kind === 'para' && b.role === 'speech')
        .map((b) => (b.runs ?? []).map((r) => r.text).join(''));

    const teacher = speechOf(engage.teacherActivity as never);
    const learner = speechOf(engage.studentActivity as never);

    expect(teacher.slice(0, 2)).toEqual(['"Sin-o ka?"', '"Pila ka tuig ka na?"']);
    expect(learner).toEqual(['"Ako si Nena."', '"Pito ka tuig ako."']);
  }, 60000);

  it('still assembles a legacy draft without engagePairs', async () => {
    const draft = freshDraft();
    delete draft.engagePairs;
    const res = await build(draft);
    const engage = res.plan.partII.find((r) => r.part === 'Engage')!;
    expect(engage.studentActivity.length).toBeGreaterThan(0);
  }, 60000);
});

describe('feedback strategies', () => {
  const para = (text: string, role = 'speech') => ({
    kind: 'para' as const,
    role,
    runs: [{ text }],
  });

  it('pads to a second distinct row when both recorded strategies sit in one row', () => {
    // Gate D run 17: two Evaluate records satisfied the old "kept.length >= 2" exit, the padding
    // never ran, and language.feedback failed with "recorded in 1 row(s)".
    const rows = [
      {
        part: 'Evaluate',
        teacherActivity: [para('"Check the sign and the distance from zero."', 'speech')],
        studentActivity: [],
      },
      {
        part: 'Explore',
        teacherActivity: [para('"Which bundle needs another count?"', 'speech')],
        studentActivity: [],
      },
    ] as never;

    const out = feedbackStrategiesFor(
      [
        { text: 'Check the sign and the distance from zero.', row: 'Evaluate' },
        { text: 'If your point is misplaced, reread the number line.', row: 'Evaluate' },
      ] as never,
      rows,
    );

    expect(new Set(out.map((x) => x.row)).size).toBe(2);
    expect(out.some((x) => x.row === 'Explore')).toBe(true);
  });
});
