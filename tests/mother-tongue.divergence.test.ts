import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { generatePlan } from '../src/lib/generate';
import { validatePlan } from '../src/lib/validators';
import { CASES } from '../scripts/cases.data.mjs';

process.env.LLM_API_KEY = process.env.LLM_API_KEY ?? 'test-key';

/**
 * Built from the real refused draft, not a synthetic fixture. Five hand-built attempts missed this:
 * the line appeared as a substring of a longer sentence ("kon sin-o ka, ano ang..."), which the loose
 * presence test accepted, so the assembler never injected it and the plan shipped without a line the
 * teacher had approved.
 *
 * NOTE the draft's block shape: rows carry flat { kind, text } blocks and group tasks are
 * { name, task, minutes, guideQuestions }. The plan's blocks are different (runs/task/heading), so a
 * test that invents plan-shaped blocks into the draft fails schema parsing and never assembles.
 */
const rawDraft = readFileSync(join(process.cwd(), 'fixtures/mt-engage-divergence.json'), 'utf8');
const c = (CASES as { id: string; inputs: Record<string, string>; decisions: unknown }[]).find(
  (x) => x.id === 'g1-mt',
)!;
const input = { ...c.inputs, decisions: c.decisions } as never;

const flat = (blocks: { runs?: { text: string }[]; task?: string; heading?: string }[]) =>
  blocks.map((b) => (b.runs ?? []).map((r) => r.text).join('') || b.task || b.heading || '').join(' | ');

const freshDraft = () => JSON.parse(rawDraft);
const rowOf = (plan: unknown, part: string) =>
  (plan as { partII: { part: string; teacherActivity: unknown[]; studentActivity: unknown[] }[] }).partII.find(
    (r) => r.part === part,
  )!;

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

const placementOf = (plan: unknown) =>
  validatePlan(plan as never).results.find((r) => r.id === 'language.motherTonguePlacement')!;

describe('mother-tongue presence', () => {
  it('injects a line that only appears inside a longer sentence', async () => {
    const res = await build(freshDraft());
    const report = validatePlan(res.plan);
    const engage = report.results.find((r) => r.id === 'language.motherTongue')!;

    expect(placementOf(res.plan).status).toBe('pass');
    expect(engage.status).not.toBe('fail');
    expect(String(engage.detail)).not.toMatch(/not present/i);
    expect(flat(rowOf(res.plan, 'Engage').teacherActivity as never)).toContain('Sin-o ka?');
  }, 60000);

  it('rewrites a block that is the line in looser dress, rather than adding a second copy', async () => {
    const draft = freshDraft();
    const row = draft.rows.find((r: { part: string }) => r.part === 'Engage')!;
    const block = row.teacher.find((b: { text: string }) => /sin-o/i.test(b.text))!;
    expect(block).toBeDefined();
    // Whole-block variant: the line minus its question mark, and nothing else.
    block.text = 'Sin-o ka';

    const res = await build(draft);
    const teacher = flat(rowOf(res.plan, 'Engage').teacherActivity as never);

    expect(teacher).toContain('Sin-o ka?');
    // Exactly once. Without the early exit both the variant and any second copy would be rewritten.
    expect(teacher.split('Sin-o ka').length - 1).toBe(1);
    expect(placementOf(res.plan).status).toBe('pass');
  }, 60000);

  it('finds the variant in a group task task field, not only in runs', async () => {
    const draft = freshDraft();
    expect(Array.isArray(draft.groupTasks)).toBe(true);
    // The assembler turns each draft group task into a plan block with heading = name, task = task.
    draft.groupTasks[0].task = 'Pila ka tuig ka na';

    const res = await build(draft);
    const explore = rowOf(res.plan, 'Explore');
    const tasks = (explore.teacherActivity as { kind: string; task?: string }[]).filter(
      (b) => b.kind === 'groupTask',
    );
    expect(tasks.length).toBeGreaterThan(0);
    expect(tasks.some((t) => t.task === '"Pila ka tuig ka na?"')).toBe(true);
    expect(placementOf(res.plan).status).toBe('pass');
  }, 60000);

  it('agrees with the validator when the row omits the terminal mark', async () => {
    const draft = freshDraft();
    const row = draft.rows.find((r: { part: string }) => r.part === 'Engage')!;
    const block = row.teacher.find((b: { text: string }) => /sin-o/i.test(b.text))!;
    expect(block).toBeDefined();
    // Present, but without the question mark. The old normaliser split made the assembler see this
    // as placed while `checkMotherTonguePlacement` saw the recorded line as missing, so generation
    // retried three times and then reported "Recorded but not present in any row".
    block.text = 'Sin-o ka';

    const res = await build(draft);
    const teacher = flat(rowOf(res.plan, 'Engage').teacherActivity as never);

    expect(placementOf(res.plan).status).toBe('pass');
    // And it is one copy, not the variant plus an injected duplicate.
    expect(teacher.toLowerCase().split('sin-o ka').length - 1).toBe(1);
  }, 60000);
});
