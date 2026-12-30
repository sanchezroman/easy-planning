import { NextResponse } from 'next/server';
import { join } from 'node:path';
import { LessonPlanSchema } from '../../../src/lib/schema';
import { validatePlan } from '../../../src/lib/validators';
import { loadMedia } from '../../../src/export/media';
import { buildLessonPlanDocx } from '../../../src/export/docx';
import { buildDeckPptx } from '../../../src/export/pptx';
import { buildElkDocx } from '../../../src/export/elk';

export const runtime = 'nodejs';
export const maxDuration = 120;

type Format = 'docx' | 'pptx' | 'elk';

const MIME: Record<Format, string> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  elk: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

/**
 * Export endpoint. Refuses to build anything while a validator is failing, so a teacher can never
 * download a plan the checks would reject.
 */
export async function POST(req: Request) {
  const body = (await req.json()) as { plan?: unknown; format?: Format };
  const format = body.format;
  if (!format || !(format in MIME)) {
    return NextResponse.json({ error: 'Unknown format.' }, { status: 400 });
  }

  let plan;
  try {
    plan = LessonPlanSchema.parse(body.plan);
  } catch (err) {
    return NextResponse.json(
      { error: 'The plan does not match the contract, so nothing was exported.', detail: String(err).slice(0, 600) },
      { status: 422 },
    );
  }

  const report = validatePlan(plan);
  if (!report.pass) {
    return NextResponse.json(
      {
        error: 'The plan has failing checks, so nothing was exported.',
        failing: report.results.filter((r) => r.status === 'fail').map((r) => ({ id: r.id, detail: r.detail })),
      },
      { status: 409 },
    );
  }

  const media = await loadMedia(plan, join(process.cwd(), '.tmp', 'media'));
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const grade = plan.meta.gradeLevel.replace(/\s+/g, '');

  let buf: Buffer;
  let filename: string;
  if (format === 'docx') {
    buf = await buildLessonPlanDocx(plan, media);
    filename = `LP_G${grade}_${plan.meta.learningArea.replace(/\s+/g, '')}_${stamp}.docx`;
  } else if (format === 'pptx') {
    buf = await buildDeckPptx(plan, media);
    filename = `PPT_G${grade}_${plan.meta.learningArea.replace(/\s+/g, '')}_${stamp}.pptx`;
  } else {
    buf = await buildElkDocx(plan, media);
    const mmddyy = `${String(new Date().getMonth() + 1).padStart(2, '0')}${String(new Date().getDate()).padStart(2, '0')}${String(new Date().getFullYear()).slice(2)}`;
    filename = `ELK_G${grade}_${mmddyy}.docx`;
  }

  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      'Content-Type': MIME[format],
      'Content-Disposition': `attachment; filename="${filename}"`,
      'X-Validation-Passed': String(report.results.length),
    },
  });
}
