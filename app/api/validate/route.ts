import { NextResponse } from 'next/server';
import { LessonPlanSchema } from '../../../src/lib/schema';
import { validatePlan } from '../../../src/lib/validators';

export const runtime = 'nodejs';
export const maxDuration = 120;

/**
 * Validate a plan and return every check, by name.
 *
 * The export route already refuses a plan that fails validation, but it answers with a 409 and a
 * summary. The test harness needs the individual check names so it can say which check refused
 * which case, and so a gate on `failed > 0` can report what actually failed rather than a count.
 */
export async function POST(req: Request) {
  let body: { plan?: unknown };
  try {
    body = (await req.json()) as { plan?: unknown };
  } catch {
    return NextResponse.json({ error: 'Body is not JSON.' }, { status: 400 });
  }

  const parsed = LessonPlanSchema.safeParse(body.plan);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: 'Plan does not match the contract.',
        issues: parsed.error.issues.slice(0, 20).map((i) => `${i.path.join('.')}: ${i.message}`),
        failed: parsed.error.issues.length,
      },
      { status: 422 },
    );
  }

  const report = validatePlan(parsed.data);
  return NextResponse.json({
    passed: report.results.filter((r) => r.status === 'pass').length,
    warned: report.warned,
    failed: report.failed,
    clean: report.clean,
    results: report.results.map((r) => ({ id: r.id, status: r.status, detail: r.detail })),
  });
}
