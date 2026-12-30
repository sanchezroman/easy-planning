import { NextResponse } from 'next/server';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LessonPlan, LessonPlanSchema } from '../../../src/lib/schema';
import { validatePlan } from '../../../src/lib/validators';
import { draftDecisions, generatePlan, GenerateInput } from '../../../src/lib/generate';

export const runtime = 'nodejs';
// A full plan is a long completion. Local dev has no gateway limit, but a deployed host does.
export const maxDuration = 300;

/**
 * Generation endpoint.
 *
 * With LLM_API_KEY set, this calls the model and assembles a real plan (src/lib/generate.ts).
 * Without it, the endpoint returns the golden Grade 10 Science fixture so the rest of the product
 * can be demonstrated and tested. The response says which happened, and the UI shows it.
 */
export async function POST(req: Request) {
  const body = (await req.json()) as {
    inputs?: Record<string, string>;
    decisions?: GenerateInput['decisions'];
    quick?: boolean;
  };
  const inputs = body.inputs ?? {};
  let decisions = body.decisions;
  /**
   * Quick mode: the teacher gives the grade, subject, topic and competency, and asks the app to
   * draft the five instructional decisions. The plan says so, and she reviews them like any draft.
   * Without the flag the original DO 016 gate stands unchanged.
   */
  const quick = Boolean(body.quick);

  /**
   * The wizard opens with a complete Science example. A teacher who changes the learning area
   * but leaves the example topic in place gets a Science lesson under an ICT filename, because
   * DO 016 par.25(a) makes the topic and competency hers verbatim and the model may not replace
   * them. That document is wrong in a way the teacher cannot see from the filename, so refuse it
   * here rather than print the wrong subject.
   */
  const EXAMPLE_TOPIC = 'Evidence of Global Warming: Three Records';
  const requestedArea = inputs.learningArea?.trim() ?? '';
  if (requestedArea && requestedArea.toLowerCase() !== 'science' && inputs.topic?.trim() === EXAMPLE_TOPIC) {
    return NextResponse.json(
      {
        error: 'This form is still the Science example.',
        detail:
          `The topic is still "${EXAMPLE_TOPIC}", which belongs to the built-in Science lesson. ` +
          `Change the topic, the competency and your six decisions for ${requestedArea}, or set the learning area back to Science. ` +
          'Nothing was generated.',
      },
      { status: 422 },
    );
  }

  /**
   * DO 016 par.25(a) reserves the five instructional decisions to the teacher, so there is no path
   * that generates without them. A request missing them is refused with a 422 rather than quietly
   * filling in a model-drafted objective.
   */
  const missing: string[] = [];
  if (!quick) {
    if (!decisions) missing.push('decisions');
    else {
      if (!decisions.objectives?.knowledge?.trim()) missing.push('objectives.K');
      if (!decisions.objectives?.skills?.trim()) missing.push('objectives.S');
      if (!decisions.objectives?.attitude?.trim()) missing.push('objectives.A');
      if (!decisions.concepts?.trim()) missing.push('concepts');
      if (!decisions.strategies?.trim()) missing.push('strategies');
      if (!decisions.assessmentForm?.trim()) missing.push('assessmentForm');
    }
  }
  if (!inputs.topic?.trim()) missing.push('topic');
  if (!inputs.competencyText?.trim()) missing.push('competencyText');
  if (missing.length) {
    return NextResponse.json(
      {
        error: 'The teacher has not made every decision yet.',
        detail: `DO 016 s. 2026 par.25(a) reserves these to the teacher, so none can be filled in by the model: ${missing.join(', ')}.`,
      },
      { status: 422 },
    );
  }

  if (process.env.LLM_API_KEY) {
    const input: GenerateInput = {
      teacherName: inputs.teacherName?.trim() || 'Teacher',
      teacherPosition: inputs.teacherPosition?.trim() || 'Teacher I',
      schoolName: inputs.schoolName?.trim() || 'School',
      division: inputs.division?.trim() || 'Division',
      schoolYear: inputs.schoolYear?.trim() || 'SY 2026-2027',
      gradeLevel: inputs.gradeLevel?.trim() || '10',
      learningArea: inputs.learningArea?.trim() || 'Science',
      section: inputs.section?.trim() || '',
      competencyCode: inputs.competencyCode?.trim() || '',
      learnerLevel: inputs.learnerLevel?.trim() || 'Approaching Proficiency',
      classSize: inputs.classSize?.trim() || '40',
      motherTongue: inputs.motherTongue?.trim() || 'Hiligaynon',
      contextNotes: inputs.contextNotes?.trim() || '',
      date: inputs.date?.trim() || 'Nov. 20, 2026',
      time: inputs.time?.trim() || '10:30 to 11:20 AM',
      reviewerName: inputs.reviewerName?.trim() || 'Master Teacher',
      reviewerPosition: inputs.reviewerPosition?.trim() || 'Master Teacher I',
      observerName: inputs.observerName?.trim() || 'School Head',
      observerPosition: inputs.observerPosition?.trim() || 'Principal I',
      topic: inputs.topic.trim(),
      competencyText: inputs.competencyText.trim(),
      decisions: decisions!,
    };

    if (quick || !input.decisions) {
      try {
        input.decisions = await draftDecisions(
          input,
          process.env.LLM_API_KEY!,
          process.env.LLM_BASE_URL ?? 'https://api.openai.com/v1',
          process.env.LLM_MODEL ?? 'gpt-6-luna',
        );
      } catch (err) {
        return NextResponse.json(
          {
            error: 'The app could not draft the objectives and strategies.',
            detail: `${String(err instanceof Error ? err.message : err).slice(0, 600)} Nothing was generated. Check the topic and competency, then try again.`,
          },
          { status: 502 },
        );
      }
    }

    try {
      const result = await generatePlan(input);
      const report = validatePlan(result.plan);
      return NextResponse.json({
        plan: result.plan,
        source: 'model',
        decisionsDrafted: quick || !body.decisions,
        attempts: result.attempts,
        attemptLog: result.attemptLog,
        balanceRewrites: result.balanceRewrites,
        residualDefects: result.residualDefects ?? [],
        notice:
          `Drafted by the model in ${result.attempts} pass${result.attempts === 1 ? '' : 'es'} over ${report.results.length} checks. ` +
          (quick
            ? 'Quick mode: the objectives, concepts, strategies and assessment were drafted from your topic and competency. Check them before you tick and export.'
            : 'Your five decisions were carried through unchanged; the prose around them was drafted. Read every section before you tick it.') +
          (result.residualDefects?.length
            ? ` This draft still has ${result.residualDefects.length} named defect(s) after ${result.attempts} attempts: ${result.residualDefects.map((d) => d.id).join(', ')}. You can read it, but it cannot be exported until that is repaired.`
            : '') +
          (result.droppedReferences.length
            ? ` Dropped ${result.droppedReferences.length} citation(s) that did not resolve: ${result.droppedReferences.join(', ')}.`
            : ''),
        checks: { passed: report.results.filter((r) => r.status === 'pass').length, warned: report.warned, failed: report.failed },
      });
    } catch (err) {
      return NextResponse.json(
        {
          error: 'The model did not produce a usable plan, so nothing was returned.',
          detail: String(err instanceof Error ? err.message : err).slice(0, 1200),
        },
        { status: 502 },
      );
    }
  }

  /* ---------------- prototype fallback: the fixed exemplar ---------------- */

  const fixturePath = join(process.cwd(), 'fixtures', 'golden-grade10-science.json');
  const raw = JSON.parse(readFileSync(fixturePath, 'utf8')) as LessonPlan;
  const plan = LessonPlanSchema.parse(raw);

  const next: LessonPlan = {
    ...plan,
    meta: {
      ...plan.meta,
      teacherName: inputs.teacherName?.trim() || plan.meta.teacherName,
      teacherPosition: inputs.teacherPosition?.trim() || plan.meta.teacherPosition,
      schoolName: inputs.schoolName?.trim() || plan.meta.schoolName,
      division: inputs.division?.trim() || plan.meta.division,
      schoolYear: inputs.schoolYear?.trim() || plan.meta.schoolYear,
      motherTongue: inputs.motherTongue?.trim() || plan.meta.motherTongue,
      section: inputs.section?.trim() || plan.meta.section,
      date: inputs.date?.trim() || plan.meta.date,
      reviewerName: inputs.reviewerName?.trim() || plan.meta.reviewerName,
      reviewerPosition: inputs.reviewerPosition?.trim() || plan.meta.reviewerPosition,
      observerName: inputs.observerName?.trim() || plan.meta.observerName,
      observerPosition: inputs.observerPosition?.trim() || plan.meta.observerPosition,
    },
    inputs: {
      ...plan.inputs,
      learnerLevel: (inputs.learnerLevel as LessonPlan['inputs']['learnerLevel']) || plan.inputs.learnerLevel,
      classSize: Number(inputs.classSize) > 0 ? Number(inputs.classSize) : plan.inputs.classSize,
      contextNotes: inputs.contextNotes?.trim() || plan.inputs.contextNotes,
    },
    partI: {
      ...plan.partI,
      competencyCode: inputs.competencyCode?.trim() || plan.partI.competencyCode,
    },
    provenance: {
      ...plan.provenance,
      generatedAt: new Date().toISOString(),
      model: 'prototype-fixture',
    },
  };

  const mismatched =
    (inputs.gradeLevel && inputs.gradeLevel !== plan.meta.gradeLevel) ||
    (inputs.learningArea && inputs.learningArea !== plan.meta.learningArea);

  return NextResponse.json({
    plan: next,
    source: 'fixture',
    notice: mismatched
      ? `This prototype returns a fixed ${plan.meta.gradeLevel} ${plan.meta.learningArea} exemplar, so the content below is that lesson, not ${inputs.gradeLevel ?? ''} ${inputs.learningArea ?? ''}. Connect a model key to generate for your own class.`
      : 'Prototype content: this is a fixed Grade 10 Science exemplar. Connect a model key to generate a fresh plan for your class.',
    mismatched: Boolean(mismatched),
  });
}
