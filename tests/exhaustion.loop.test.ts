import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { generatePlan } from '../src/lib/generate';
import { CASES } from '../scripts/cases.data.mjs';

// generatePlan refuses without a configured key. The injected model never uses it.
process.env.LLM_API_KEY = process.env.LLM_API_KEY ?? 'test-key';

const draft = readFileSync(join(process.cwd(), 'fixtures/draft-sample.json'), 'utf8');
const c = (CASES as { id: string; inputs: Record<string, string>; decisions: unknown }[]).find((x) => x.id === 'g11-core')!;
const input = { ...c.inputs, decisions: c.decisions } as never;

const fakeRefs = async (refs: { title: string; publisher: string; url: string }[]) => ({
  kept: refs.map((r) => ({ ...r, accessed: '2026-11-26' })),
  dropped: [] as string[],
});

const fakeModel = async () => ({ content: draft, usage: { prompt_tokens: 1, completion_tokens: 1 } });

const report = (id: string) => ({
  results: [{ id, label: id, status: 'fail' as const, detail: 'forced for the test' }],
  pass: false,
  clean: false,
  failed: 1,
  warned: 0,
});

describe('exhaustion, driven through the loop', { timeout: 20000 }, () => {
  it('returns the plan with the defect named when every attempt fails on a defect-grade check', async () => {
    const res = await generatePlan(input, { callModel: fakeModel as never, validatePlan: (() => report('evaluate.balance')) as never, verifyReferences: fakeRefs as never });
    expect(res.plan).toBeDefined();
    expect(res.attempts).toBe(5);
    expect(res.residualDefects?.map((d) => d.id)).toEqual(['evaluate.balance']);
    expect(res.residualDefects?.[0].severity).toBe('defect');
    // Five attempts, all refused by the same check: exhaustion was the normal path here.
    expect(res.attemptLog.map((a) => a.refusedBy)).toEqual([
      ['evaluate.balance'],
      ['evaluate.balance'],
      ['evaluate.balance'],
      ['evaluate.balance'],
      ['evaluate.balance'],
    ]);
  });

  it('throws, returning no plan at all, when every attempt fails on a void-grade check', async () => {
    await expect(
      generatePlan(input, { callModel: fakeModel as never, validatePlan: (() => report('decisions.teacherOwnership')) as never, verifyReferences: fakeRefs as never }),
    ).rejects.toThrow(/teacherOwnership/);
  });
});
