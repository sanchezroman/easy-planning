import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { generatePlan, repairKeyTerms } from '../src/lib/generate';
import { CASES } from '../scripts/cases.data.mjs';

process.env.LLM_API_KEY = process.env.LLM_API_KEY ?? 'test-key';

const rawDraft = readFileSync(join(process.cwd(), 'fixtures/mt-engage-divergence.json'), 'utf8');
const freshDraft = () => JSON.parse(rawDraft);
const c = (CASES as { id: string; inputs: Record<string, string>; decisions: unknown }[]).find(
  (x) => x.id === 'g1-mt',
)!;
const input = { ...c.inputs, decisions: c.decisions } as never;

const fakeRefs = async (refs: { title: string; publisher: string; url: string }[]) => ({
  kept: refs.map((r) => ({ ...r, accessed: '2026-11-26' })),
  dropped: [] as string[],
});

const fixJson = (rowText: string, elkText: string) =>
  JSON.stringify({
    fixes: [
      { term: 'photosynthesis', row: { part: 'Explain', lineIndex: 1, text: rowText } },
      { term: 'photosynthesis', elk: { index: 0, text: elkText } },
    ],
  });

describe('targeted key-term repair', () => {
  it('rewrites the named row line and the named ELK entry', async () => {
    const draft = freshDraft();
    const beforeRow = draft.rows.find((r: { part: string }) => r.part === 'Explain')!.teacher[1].text;

    const res = await repairKeyTerms(
      draft,
      ['photosynthesis'],
      ['photosynthesis'],
      'k',
      'b',
      'm',
      (async () => ({
        content: fixJson(
          'Class, photosynthesis is how the plant makes its food.',
          'Photosynthesis turns sunlight into food for the plant.',
        ),
      })) as never,
    );

    expect(res.repairs.length).toBe(2);
    expect(res.repairs.every((r) => r.applied)).toBe(true);
    const row = res.draft.rows.find((r: { part: string }) => r.part === 'Explain')!;
    expect(row.teacher[1].text!.toLowerCase()).toContain('photosynthesis');
    expect(row.teacher[1].text).not.toBe(beforeRow);
    expect(res.draft.elk.whatINeedToKnow[0]!.toLowerCase()).toContain('photosynthesis');
  });

  it('rejects a rewrite that does not use the term by name, and leaves the draft alone', async () => {
    const draft = freshDraft();
    const beforeRow = draft.rows.find((r: { part: string }) => r.part === 'Explain')!.teacher[1].text;
    const beforeElk = draft.elk.whatINeedToKnow[0];

    const res = await repairKeyTerms(
      draft,
      ['photosynthesis'],
      ['photosynthesis'],
      'k',
      'b',
      'm',
      (async () => ({ content: fixJson('Class, the plant makes its own food.', 'Plants make food from light.') })) as never,
    );

    expect(res.repairs.every((r) => r.applied)).toBe(false);
    expect(res.repairs.map((r) => r.reason)).toEqual([
      'the rewritten line does not use the term by name',
      'the rewritten entry does not use the term by name',
    ]);
    expect(res.draft.rows.find((r: { part: string }) => r.part === 'Explain')!.teacher[1].text).toBe(beforeRow);
    expect(res.draft.elk.whatINeedToKnow[0]).toBe(beforeElk);
  });

  it('logs a failed repair call instead of swallowing it', async () => {
    const draft = freshDraft();
    const res = await repairKeyTerms(
      draft,
      ['photosynthesis'],
      ['photosynthesis'],
      'k',
      'b',
      'm',
      (async () => {
        throw new Error('model down');
      }) as never,
    );

    expect(res.repairs.length).toBe(2);
    expect(res.repairs.every((r) => r.applied === false)).toBe(true);
    expect(res.repairs[0].reason).toMatch(/repair call failed/);
  });

  it('repairs drift inside the generation loop instead of spending a retry', async () => {
    const draft = freshDraft();
    const generation = JSON.stringify(draft);
    const term = 'photosynthesis';

    const ask = async (system: string) =>
      system.includes('exactly one existing line')
        ? { content: fixJson('Class, photosynthesis is how the plant makes food.', 'Photosynthesis turns light into food.') }
        : { content: generation };

    // Fails drift until both the rows and the ELK carry the term, then passes.
    const validate = ((plan: { partII: unknown; elk: unknown }) => {
      const inRows = JSON.stringify(plan.partII).toLowerCase().includes(term);
      const inElk = JSON.stringify(plan.elk).toLowerCase().includes(term);
      const results =
        inRows && inElk
          ? [{ id: 'consistency.drift', label: 'drift', status: 'pass' as const, detail: 'ok' }]
          : [
              {
                id: 'consistency.drift',
                label: 'drift',
                status: 'fail' as const,
                detail: `key term "${term}" does not appear in the lesson plan rows; key term "${term}" does not appear in the ELK`,
              },
            ];
      return { results, pass: inRows && inElk, clean: inRows && inElk, failed: inRows && inElk ? 0 : 1, warned: 0 };
    }) as never;

    const res = await generatePlan(input, {
      callModel: ask as never,
      validatePlan: validate,
      verifyReferences: fakeRefs as never,
    });

    expect(res.plan).toBeDefined();
    expect(res.attempts).toBe(1);
    expect(res.keyTermRepairs.some((r) => r.applied)).toBe(true);
    expect(res.keyTermRepairs.filter((r) => r.applied).length).toBe(2);
  }, 60000);
});
