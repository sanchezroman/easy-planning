import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { exhaustionOutcome } from '../src/lib/generate';
import { LessonPlanSchema } from '../src/lib/schema';

const plan = LessonPlanSchema.parse(
  JSON.parse(readFileSync(join(process.cwd(), 'fixtures/golden-grade10-science.json'), 'utf8')),
);

const failed = (id: string) => ({ id, label: id, status: 'fail' as const, detail: 'detail for ' + id });

describe('exhaustion decision', () => {
  it('returns the plan when every failure is plan-defect grade', () => {
    const o = exhaustionOutcome(plan, [failed('evaluate.balance')]);
    expect(o.kind).toBe('plan');
    if (o.kind !== 'plan') throw new Error('expected a plan');
    expect(o.residualDefects.map((d) => d.id)).toEqual(['evaluate.balance']);
    expect(o.residualDefects[0].severity).toBe('defect');
  });

  it('voids the run when any failure is void grade, even alongside a defect', () => {
    const o = exhaustionOutcome(plan, [failed('evaluate.balance'), failed('decisions.teacherOwnership')]);
    expect(o.kind).toBe('void');
    if (o.kind !== 'void') throw new Error('expected void');
    expect(o.reason).toMatch(/teacherOwnership/);
  });

  it('voids when nothing was assembled, whatever the failure grade', () => {
    expect(exhaustionOutcome(null, [failed('evaluate.balance')]).kind).toBe('void');
  });
});
