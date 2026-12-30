import { describe, it, expect } from 'vitest';
import { normaliseDashRanges } from '../src/lib/generate';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  LessonPlanSchema,
  LessonPlan,
  EvalItem,
  blockText,
  optionLetter,
  answerOption,
} from '../src/lib/schema';
import {
  orderOptions,
  checkBackReferences,
  checkIndicatorCoverage,
  checkAnswerBalance,
  SEVERITY,
  validatePlan,
  checkBannedOptions,
  checkQuotations,
  checkDashes,
  checkPlaceholders,
  checkStimulusItems,
  checkMedia,
  checkObjectiveMapping,
  checkDecisionOwnership,
  checkReview,
  checkMaterialsMatchResources,
  checkActivitySheets,
  checkDeck,
  checkColumnRoles,
  checkElicitQuestion,
  checkStageVocabLeak,
  checkElicitEchoedInEngage,
  checkExploreLearnerOutput,
  checkEngageReplyPairing,
  checkReportDuplication,
  checkExplainBeatOrder,
} from '../src/lib/validators';

const here = dirname(fileURLToPath(import.meta.url));
const goldenRaw = JSON.parse(readFileSync(join(here, '..', 'fixtures', 'golden-grade10-science.json'), 'utf8'));
const golden: LessonPlan = LessonPlanSchema.parse(goldenRaw);

function clone(): LessonPlan {
  return JSON.parse(JSON.stringify(golden)) as LessonPlan;
}

const item = (over: Partial<EvalItem> = {}): EvalItem => ({
  id: 'T1',
  objectiveIndex: 0,
  stimulusBased: false,
  stem: 'Which one is correct?',
  options: [
    { id: 'a', text: 'beta' },
    { id: 'b', text: 'alfa' },
    { id: 'c', text: 'gamma is the longest' },
  ],
  answerId: 'b',
  ...over,
});

describe('golden fixture', () => {
  it('is schema-valid', () => {
    expect(LessonPlanSchema.safeParse(goldenRaw).success).toBe(true);
  });

  it('passes every validator with no failures', () => {
    const report = validatePlan(golden);
    const failures = report.results.filter((r) => r.status === 'fail');
    expect(failures.map((f) => `${f.id}: ${f.detail}`)).toEqual([]);
    expect(report.pass).toBe(true);
    expect(report.failed).toBe(0);
  });

  it('carries only the intentional warning: unverified Mother Tongue wording', () => {
    const report = validatePlan(golden);
    expect(report.results.filter((r) => r.status === 'warn').map((r) => r.id)).toEqual(['language.motherTongue']);
  });

  it('annotates indicators 7 and 9, which the sample never annotates', () => {
    const nums = new Set(golden.partII.flatMap((r) => r.annotations.map((a) => a.indicatorNumber)));
    expect(nums.has(7)).toBe(true);
    expect(nums.has(9)).toBe(true);
  });

  it('fills the Extend row, which the sample leaves empty', () => {
    const ext = golden.partII.find((r) => r.part === 'Extend')!;
    expect(ext.studentActivity.length).toBeGreaterThan(0);
    expect(ext.annotations.length).toBeGreaterThan(0);
  });

  it('carries an inline image block with a resolvable media reference', () => {
    const elicit = golden.partII.find((r) => r.part === 'Elicit')!;
    const img = elicit.teacherActivity.find((b) => b.kind === 'image');
    expect(img).toBeDefined();
    if (img && img.kind === 'image') {
      expect(golden.media.some((m) => m.id === img.mediaId)).toBe(true);
    }
  });

  it('prints the same data tables on the activity sheets as in the group tasks', () => {
    const sheet = golden.activitySheets[0];
    expect(sheet.blocks.some((b) => b.kind === 'table')).toBe(true);
    const text = blockText(sheet.blocks.find((b) => b.kind === 'table')!);
    expect(text).toContain('317');
    expect(text).toContain('414');
  });
});

describe('orderOptions', () => {
  it('sorts shortest to longest and follows the answer by id', () => {
    const out = orderOptions(item());
    expect(out.options.map((o) => o.text)).toEqual(['alfa', 'beta', 'gamma is the longest']);
    expect(answerOption(out)!.text).toBe('alfa');
    expect(optionLetter(out, out.answerId)).toBe('A');
  });

  it('keeps the correct answer when the teacher edits its text and the order changes', () => {
    // This is the regression: 1.0.0 re-derived the key by matching option TEXT and fell back to
    // the first option when the text no longer matched, silently shipping a wrong answer key.
    const edited: EvalItem = {
      ...item(),
      options: [
        { id: 'a', text: 'beta' },
        { id: 'b', text: 'alfa, now edited to be by far the longest option of the three' },
        { id: 'c', text: 'gamma' },
      ],
    };
    const out = orderOptions(edited);
    expect(answerOption(out)!.text).toContain('edited');
    expect(out.options[out.options.length - 1].id).toBe(out.answerId);
  });

  it('breaks exact length ties alphabetically', () => {
    const out = orderOptions(
      item({
        options: [
          { id: 'x', text: 'beta' },
          { id: 'y', text: 'alfa' },
        ],
        answerId: 'x',
      }),
    );
    expect(out.options.map((o) => o.text)).toEqual(['alfa', 'beta']);
    expect(answerOption(out)!.text).toBe('beta');
  });
});

describe('severity tiers', () => {
  it('lists a tier for exactly the checks declared in the source', () => {
    // Static, not behavioural. Asserting that emitted ids have tiers only covers the checks that
    // happen to fire on one fixture; a check that trips on a particular plan shape never emits
    // there and would pass with no tier at all. This reads the declarations out of the source.
    const src = readFileSync(join(process.cwd(), 'src/lib/validators.ts'), 'utf8');
    const declared = new Set(Array.from(src.matchAll(/id: '([a-zA-Z.]+)'/g)).map((m) => m[1]));
    const tiered = new Set(Object.keys(SEVERITY));
    expect(declared.size).toBeGreaterThan(20);
    expect(Array.from(declared).filter((id) => !tiered.has(id))).toEqual([]);
    expect(Array.from(tiered).filter((id) => !declared.has(id))).toEqual([]);
  });

  it('still treats a warning as advice, not a failure', () => {
    // SEVERITY classifies failing checks; it must not promote a warn into a block.
    const r = validatePlan(clone());
    expect(r.results.some((x) => x.status === 'warn')).toBe(true);
    expect(r.pass).toBe(true);
    expect(r.warned).toBeGreaterThan(0);
  });

  it('fires quotes.roles, and grades it void, when a student block has no role', () => {
    // A void check that never fires is a policy gate than silently permits what it was built to
    // stop. Classifying the id is not the same as proving it trips.
    const p = clone();
    const block = p.partII[3].studentActivity.find((b) => b.kind === 'para') as
      | { kind: 'para'; role?: string }
      | undefined;
    expect(block).toBeDefined();
    delete block!.role;

    const r = validatePlan(p);
    const roles = r.results.find((x) => x.id === 'quotes.roles')!;
    expect(roles.status).toBe('fail');
    expect(roles.severity).toBe('void');
    expect(roles.detail).toMatch(/no role set/);
    expect(r.pass).toBe(false);
  });

  it('fires claims.present, and grades it void, when the plan records no claims', () => {
    const p = clone();
    p.claims = [];
    const r = validatePlan(p);
    const present = r.results.find((x) => x.id === 'claims.present')!;
    expect(present.status).toBe('fail');
    expect(present.severity).toBe('void');
    expect(r.pass).toBe(false);
    // The unsourced-claim id defers rather than double-reporting.
    expect(r.results.find((x) => x.id === 'claims.sourced')!.status).toBe('pass');
  });

  it('voids the run for policy and ownership failures, but not for a predictable key', () => {
    // Decided by the teacher's-power principle: a violation of ownership voids the run; a
    // contaminated phrase is a line the teacher deletes, so it is a defect.
    expect(SEVERITY['decisions.teacherOwnership']).toBe('void');
    expect(SEVERITY['content.domainFit']).toBe('defect');
    expect(SEVERITY['text.placeholders']).toBe('defect');
    expect(SEVERITY['evaluate.balance']).toBe('defect');
    // Split because one id cannot carry both tiers: a role fault is the assembler's, typography is
    // the reader's.
    expect(SEVERITY['quotes.roles']).toBe('void');
    expect(SEVERITY['quotes.balanced']).toBe('defect');
  });
});

describe('failure detection', () => {
  it('fails on a banned option', () => {
    const p = clone();
    p.evaluate.items[0].options[3].text = 'All of the above';
    expect(checkBannedOptions(p).status).toBe('fail');
  });

  it('fails when every answer key is the same letter', () => {
    const p = clone();
    for (const it of p.evaluate.items) it.answerId = it.options[0].id;
    expect(checkAnswerBalance(p).status).toBe('fail');
  });

  it('trips the ratio rule, not the letter rule, when the key is spread but often longest', () => {
    // Constructed so only the ratio can fail: three of five keys are the longest option, which puts
    // three of them at D under length ordering. That is 60%, which does NOT exceed the 60% letter
    // threshold, so the letter rule must stay silent. A test that merely asserted "this fails"
    // would pass through the letter path instead, which is how the previous version of this test
    // came to prove nothing.
    const p = clone();
    const items = p.evaluate.items;
    expect(items.length).toBe(5);
    // Three items key their longest option; the other two are forced to their SHORTEST, so the
    // letters spread to two values and the dominant count lands on 3 of 5, not 4.
    items.slice(0, 3).forEach((it: { options: { id: string; text: string }[]; answerId: string }) => {
      const longest = [...it.options].sort((a, b) => b.text.length - a.text.length)[0];
      // Make it STRICTLY longest. With four equal lengths the alphabetical tie-break leaves the key
      // tied at the maximum, which is not a positional tell -- and under strict excess a tie would
      // not count, so this test would quietly measure nothing.
      longest.text = longest.text + ' plus';
      it.answerId = longest.id;
    });
    items.slice(3).forEach((it: { options: { id: string; text: string }[]; answerId: string }) => {
      const shortest = [...it.options].sort((a, b) => a.text.length - b.text.length)[0];
      it.answerId = shortest.id;
    });
    const r = checkAnswerBalance(p);
    expect(r.rule).toBe('ratio-longest');
    expect(r.rule).not.toBe('letter-dominant');
    expect(r.rule).not.toBe('letter-all-same');
    // Currently a warning; this flips to 'fail' when the check is restored to blocking, and the
    // rule assertion above is what must not change.
    expect(r.status).not.toBe('pass');
    expect(r.detail).toMatch(/longest option/);
  });

  it('fails when indicators 7 and 9 are missing, which is the sample defect', () => {
    const p = clone();
    for (const row of p.partII) {
      row.annotations = row.annotations.filter((a) => a.indicatorNumber !== 7 && a.indicatorNumber !== 9);
    }
    const r = checkIndicatorCoverage(p);
    expect(r.status).toBe('fail');
    expect(r.detail).toContain('7');
    expect(r.detail).toContain('9');
  });

  it('fails when a speech block is not quoted', () => {
    const p = clone();
    const engage = p.partII.find((r) => r.part === 'Engage')!;
    const sp = engage.studentActivity.find((b) => b.kind === 'para' && b.role === 'speech');
    if (sp && sp.kind === 'para') sp.runs[0].text = 'Sa akon, mas mabaskog ang init subong.';
    expect(checkQuotations(p).status).toBe('fail');
  });

  it('fails on an em dash', () => {
    const p = clone();
    p.partI.learningCompetency = 'Identify evidence \u2014 and explain it.';
    expect(checkDashes(p).status).toBe('fail');
  });

  it('normalises digit en dash ranges and still fails a prose em dash', () => {
    // g11-core: "zones 1–2" is a legitimate range written with the wrong dash. Normalisation fixes
    // the range at assembly; the em dash rule must stay hard.
    const p = clone();
    p.evaluate.items[0].stem = 'Read the chart for zones 1\u20132 and 3\u20134.';
    const { partI: _partI, ...body } = p;
    const normalised = { ...p, ...normaliseDashRanges(body) };

    expect(normalised.evaluate.items[0].stem).toContain('1-2');
    expect(checkDashes(normalised).status).toBe('pass');

    normalised.evaluate.items[0].stem = 'Read the chart \u2014 carefully.';
    expect(checkDashes(normalised).status).toBe('fail');
  });

  it('fails on placeholder text', () => {
    const p = clone();
    p.partI.contentStandard = 'Lorem ipsum dolor sit amet.';
    expect(checkPlaceholders(p).status).toBe('fail');
  });

  it('fails with fewer than two stimulus-based items', () => {
    const p = clone();
    p.evaluate.items = p.evaluate.items.map((i) => ({ ...i, stimulusBased: false, stimulus: undefined }));
    expect(checkStimulusItems(p).status).toBe('fail');
  });

  it('fails when an image references media that does not exist', () => {
    const p = clone();
    const explore = p.partII.find((r) => r.part === 'Explore')!;
    explore.teacherActivity.push({ kind: 'image', mediaId: 'ghost-image' });
    expect(checkMedia(p).status).toBe('fail');
  });

  it('rejects a media asset with no license at schema level', () => {
    const p = clone();
    p.media[0].license = '';
    expect(LessonPlanSchema.safeParse(p).success).toBe(false);
  });

  it('fails when an item is not mapped to a real objective', () => {
    const p = clone();
    p.evaluate.items[0].objectiveIndex = 9;
    expect(checkObjectiveMapping(p).status).toBe('fail');
  });

  it('fails when the AI declaration is switched off', () => {
    const p = clone();
    p.meta.flags.includeAiDeclaration = false;
    const r = validatePlan(p);
    // The breach is reported by the policy id, which voids; the completeness id no longer carries it.
    expect(r.results.find((x) => x.id === 'policy.aiDeclarationEnabled')!.status).toBe('fail');
    expect(r.results.find((x) => x.id === 'policy.aiDeclaration')!.status).toBe('pass');
    expect(r.pass).toBe(false);
  });

  it('fails when a decision was accepted from a model draft, per DO 016 par.25(a)', () => {
    const p = clone();
    p.decisions.objectives = {
      source: 'model-drafted-teacher-accepted',
      teacherInput: 'the model wrote these and I accepted them without changes',
      finalText: 'three objectives accepted from the draft',
    };
    const r = checkDecisionOwnership(p);
    expect(r.status).toBe('fail');
    expect(r.detail).toContain('Accepted from a model draft');
    expect(r.detail).toContain('25(a)');
  });

  it('fails when a decision is too thin to count as the teacher\'s own', () => {
    const p = clone();
    p.decisions.strategies = { source: 'teacher-authored', teacherInput: 'group work', finalText: 'Explore' };
    const r = checkDecisionOwnership(p);
    expect(r.status).toBe('fail');
    expect(r.detail).toContain('Too thin');
  });

  it('fails when a section has not been reviewed', () => {
    const p = clone();
    p.review.sections[0].reviewed = false;
    const r = checkReview(p);
    expect(r.status).toBe('fail');
    expect(r.detail).toContain('not yet reviewed');
  });

  it('fails when a section is missing from the review list entirely', () => {
    const p = clone();
    p.review.sections = p.review.sections.filter((s) => s.key !== 'Explore');
    const r = checkReview(p);
    expect(r.status).toBe('fail');
    expect(r.detail).toContain('not offered for review');
  });

  it('fails when materials require a projector the teacher does not have', () => {
    const p = clone();
    p.inputs.availableResources.projector = false;
    p.partI.learningMaterials.push('Laptop/LCD Projector');
    const r = checkMaterialsMatchResources(p);
    expect(r.status).toBe('fail');
    expect(r.detail).toMatch(/projector/);
  });

  it('fails when two activity sheets point at the same group task', () => {
    const p = clone();
    p.activitySheets[1].groupTaskIndex = 0;
    expect(checkActivitySheets(p).status).toBe('fail');
  });

  it('fails when an agenda link targets a slide that does not exist', () => {
    const p = clone();
    const agenda = p.deck.slides.find((s) => s.id === p.deck.agendaSlideId)!;
    agenda.agendaLinks![0].targetSlideId = 'nowhere';
    expect(checkDeck(p).status).toBe('fail');
  });
});

describe('cross-field schema constraints', () => {
  it('rejects a rubric whose descriptor count does not match its level count', () => {
    const p = clone();
    const rubric = p.partII
      .find((r) => r.part === 'Explore')!
      .teacherActivity.find((b) => b.kind === 'rubric');
    if (rubric && rubric.kind === 'rubric') rubric.criteria[0].descriptors.pop();
    const parsed = LessonPlanSchema.safeParse(p);
    expect(parsed.success).toBe(false);
  });

  it('rejects a table row with the wrong number of cells', () => {
    const p = clone();
    const table = p.partII
      .find((r) => r.part === 'Explore')!
      .teacherActivity.find((b) => b.kind === 'groupTask');
    if (table && table.kind === 'groupTask') {
      const inner = table.blocks.find((b) => b.kind === 'table');
      if (inner && inner.kind === 'table') inner.rows[0].push('extra cell');
    }
    expect(LessonPlanSchema.safeParse(p).success).toBe(false);
  });

  it('rejects rows out of order even when there are eight of them', () => {
    const p = clone();
    p.partII = p.partII.map((r) => ({ ...r, part: 'Elicit' as const }));
    expect(LessonPlanSchema.safeParse(p).success).toBe(false);
  });
});

describe('blockText', () => {
  it('includes a group task stimulus table so validators can see it', () => {
    const explore = golden.partII.find((r) => r.part === 'Explore')!;
    const task = explore.teacherActivity.find((b) => b.kind === 'groupTask' && b.blocks.some((x) => x.kind === 'table'))!;
    const text = blockText(task);
    expect(text).toContain('317');
    expect(text).toContain('414');
  });
});

describe('back-references', () => {
  // Append a line to Explain so it is a later row, which is the only place the check looks.
  const withExplainText = (text: string) => {
    const plan = clone();
    plan.partII[4].teacherActivity.push({
      id: 'test-backref',
      kind: 'para',
      role: 'action',
      runs: [{ text }],
    } as never);
    return plan;
  };

  it('does not fire when only a modifier is ungrounded (the synonym case)', () => {
    // "table" is introduced in Part I; "subsidy" appears nowhere in the plan. The reference is to the table, described
    // with a word the plan never used. That is a synonym, not an invented activity.
    const r = checkBackReferences(withExplainText('We come back to the subsidy table.'));
    expect(r.status).toBe('pass');
  });

  it('still fires when the head noun is ungrounded (the CSS case)', () => {
    // "increase" appears nowhere in this plan. A lesson that refers to "the fare increase" is
    // pointing at an event it never introduced, whatever words surround it.
    const r = checkBackReferences(withExplainText('We return to the fare increase.'));
    expect(r.status).toBe('fail');
    expect(r.detail).toMatch(/increase/);
  });
});

describe('column roles in Explain', () => {
  const explainRow = (p: LessonPlan) => p.partII.find((r) => r.part === 'Explain')!;

  it('passes on the golden fixture', () => {
    expect(checkColumnRoles(golden).status).toBe('pass');
  });

  it('fails when the teacher column repeats a learner line verbatim', () => {
    // Gate D run 10: four group answers were scripted in the teacher column and reprinted in the
    // learner column. The test asserts which rule tripped, not merely that something failed.
    const p = clone();
    const row = explainRow(p);
    const learner = row.studentActivity.find(
      (b) => b.kind === 'para' && b.runs.map((r) => r.text).join('').trim().length >= 10,
    )!;
    row.teacherActivity.push(JSON.parse(JSON.stringify(learner)));

    const r = checkColumnRoles(p);
    expect(r.status).toBe('fail');
    expect(r.id).toBe('structure.columnRoles');
    expect(r.detail).toMatch(/repeat a learner line verbatim/);
  });

  it('fails when a group answer is scripted as a teacher speech line', () => {
    const p = clone();
    const row = explainRow(p);
    row.teacherActivity.push({
      id: 'test-group-answer',
      kind: 'para',
      role: 'speech',
      runs: [{ text: 'Group 1: 13 units.' }],
    } as never);

    const r = checkColumnRoles(p);
    expect(r.status).toBe('fail');
    expect(r.detail).toMatch(/group answer/);
  });

  it('fails when the same learner line is printed in two different rows', () => {
    // Gate D run 12: an Elicit answer reappeared in Engage, where that question was never asked.
    const p = clone();
    const learner = explainRow(p).studentActivity.find(
      (b) => b.kind === 'para' && b.runs.map((r) => r.text).join('').trim().length >= 10,
    )!;
    p.partII.find((r) => r.part === 'Elaborate')!.studentActivity.push(JSON.parse(JSON.stringify(learner)));

    const r = checkColumnRoles(p);
    expect(r.status).toBe('fail');
    expect(r.detail).toMatch(/same learner line/);
  });

  it('does not fail a short target-language drill repeated in two rows', () => {
    // g1-mt answers "Ako si Lito." in Elicit and again in Engage as the lesson's practice pattern.
    // The cross-row rule targets long out-of-turn answers, not a 12-character drill sentence.
    const p = clone();
    const short = { id: 'test-drill', kind: 'para', role: 'speech', runs: [{ text: '"Ako si Lito."' }] };
    p.partII.find((r) => r.part === 'Elicit')!.studentActivity = [JSON.parse(JSON.stringify(short))] as never;
    p.partII.find((r) => r.part === 'Engage')!.studentActivity = [JSON.parse(JSON.stringify(short))] as never;

    const r = checkColumnRoles(p);
    expect(r.status).toBe('pass');
  });
});

describe('Elicit beat', () => {
  it('passes on the golden fixture', () => {
    expect(checkElicitQuestion(golden).status).toBe('pass');
  });

  it('fails when Elicit has only confirmations and no question', () => {
    const p = clone();
    const row = p.partII.find((r) => r.part === 'Elicit')!;
    row.teacherActivity = [
      { id: 'test-confirm-1', kind: 'para', role: 'speech', runs: [{ text: 'Sakto.' }] },
      { id: 'test-confirm-2', kind: 'para', role: 'speech', runs: [{ text: 'Sakto. Thank you.' }] },
    ] as never;

    const r = checkElicitQuestion(p);
    expect(r.status).toBe('fail');
    expect(r.id).toBe('structure.elicitBeat');
    expect(r.detail).toMatch(/no spoken question/);
  });
});

describe('stage vocabulary before groups exist', () => {
  it('passes on the golden fixture', () => {
    expect(checkStageVocabLeak(golden).status).toBe('pass');
  });

  it('fails when Engage tells the class to listen to each group', () => {
    // Gate D run 16: "Hulat anay, pamatian ta anay ang explanation sang kada grupo."
    const p = clone();
    const row = p.partII.find((r) => r.part === 'Engage')!;
    row.teacherActivity.push({
      id: 'test-stage-leak',
      kind: 'para',
      role: 'speech',
      runs: [{ text: 'Hulat anay, pamatian ta anay ang explanation sang kada grupo.' }],
    } as never);

    const r = checkStageVocabLeak(p);
    expect(r.status).toBe('fail');
    expect(r.id).toBe('structure.stageVocabLeak');
    expect(r.detail).toMatch(/Engage teacher/);
  });

  it('does not fire on a math instruction to group the tens', () => {
    // The false positive the co-occurrence predicate exists to avoid.
    const p = clone();
    const row = p.partII.find((r) => r.part === 'Engage')!;
    row.teacherActivity.push({
      id: 'test-group-tens',
      kind: 'para',
      role: 'speech',
      runs: [{ text: 'Grupuhon ang napulo kag isulat ang sabat.' }],
    } as never);

    expect(checkStageVocabLeak(p).status).toBe('pass');
  });
});

describe('Elicit echoed in Engage', () => {
  it('passes on the golden fixture', () => {
    expect(checkElicitEchoedInEngage(golden).status).toBe('pass');
  });

  it('fails when Engage re-asks the Elicit question with the same operand', () => {
    const p = clone();
    const question = 'How far is -3 from zero on the number line?';
    p.partII.find((r) => r.part === 'Elicit')!.teacherActivity.push({
      id: 'test-elicit-q',
      kind: 'para',
      role: 'speech',
      runs: [{ text: `"${question}"` }],
    } as never);
    p.partII.find((r) => r.part === 'Engage')!.teacherActivity.push({
      id: 'test-engage-echo',
      kind: 'para',
      role: 'speech',
      runs: [{ text: `"${question}"` }],
    } as never);

    const r = checkElicitEchoedInEngage(p);
    expect(r.status).toBe('fail');
    expect(r.id).toBe('structure.elicitEchoed');
    expect(r.detail).toMatch(/operands -3/);
  });

  it('does not fire when the same anchor number is used with a different question', () => {
    const p = clone();
    p.partII.find((r) => r.part === 'Elicit')!.teacherActivity.push({
      id: 'test-elicit-q2',
      kind: 'para',
      role: 'speech',
      runs: [{ text: '"How far is -3 from zero on the number line?"' }],
    } as never);
    p.partII.find((r) => r.part === 'Engage')!.teacherActivity.push({
      id: 'test-engage-new',
      kind: 'para',
      role: 'speech',
      runs: [{ text: '"What is -3 plus 4, and which side of zero do you land on?"' }],
    } as never);

    expect(checkElicitEchoedInEngage(p).status).toBe('pass');
  });
});

describe('Explore learner output', () => {
  it('passes on the golden fixture', () => {
    expect(checkExploreLearnerOutput(golden).status).toBe('pass');
  });

  it('fails when the Explore learner column is only stage directions', () => {
    // Gate D run 16: "Form four groups..." and "Mark and discuss..." with no learner finding.
    const p = clone();
    const row = p.partII.find((r) => r.part === 'Explore')!;
    row.studentActivity = [
      { id: 'test-stage-1', kind: 'para', role: 'action', runs: [{ text: '(Form four groups and share the strips.)' }] },
      { id: 'test-stage-2', kind: 'para', role: 'action', runs: [{ text: '(Mark and discuss the assigned findings.)' }] },
    ] as never;

    const r = checkExploreLearnerOutput(p);
    expect(r.status).toBe('warn');
    expect(r.id).toBe('structure.exploreLearnerOutput');
    expect(r.detail).toMatch(/stage directions/);
    expect(r.detail).toMatch(/Report-only/);
  });
});

const speech = (id: string, text: string) => ({
  id,
  kind: 'para' as const,
  role: 'speech',
  runs: [{ text: `"${text}"` }],
});

describe('Engage reply pairing', () => {
  it('passes on the golden fixture', () => {
    expect(checkEngageReplyPairing(golden).status).toBe('pass');
  });

  it('warns when learner lines exceed questions and one answers nothing', () => {
    // Gate D run 21: four learner lines for two questions, the last a pre-stated synthesis.
    const p = clone();
    const row = p.partII.find((r) => r.part === 'Engage')!;
    row.teacherActivity = [speech('test-engage-q', 'Which change is farther from zero?')] as never;
    row.studentActivity = [
      speech('test-engage-a1', 'The rice change.'),
      speech('test-engage-a2', 'The -6 card.'),
      speech('test-engage-a3', 'Pareho ang kalayuon bisan lain ang direksyon.'),
    ] as never;

    const r = checkEngageReplyPairing(p);
    expect(r.status).toBe('warn');
    expect(r.id).toBe('structure.engageReplyPairing');
    expect(r.detail).toMatch(/excessLearnerLines/);
  });
});

describe('report duplication', () => {
  it('passes on the golden fixture', () => {
    expect(checkReportDuplication(golden).status).toBe('pass');
  });

  it('warns when Explain paraphrases two or more Explore findings', () => {
    const p = clone();
    const ex = p.partII.find((r) => r.part === 'Explore')!;
    const xp = p.partII.find((r) => r.part === 'Explain')!;
    ex.studentActivity = [
      speech('test-ex-1', 'Group 1 reports: the fare change is 2 units from zero.'),
      speech('test-ex-2', 'Group 2 reports: the rice change is 6 units from zero because the signs differ.'),
    ] as never;
    xp.studentActivity = [
      speech('test-xp-1', 'Group 1: the fare change is 2 units from zero.'),
      speech('test-xp-2', 'Group 2: the rice change is 6 units from zero because the signs differ.'),
    ] as never;

    const r = checkReportDuplication(p);
    expect(r.status).toBe('fail');
    expect(r.id).toBe('structure.reportDuplication');
    expect(r.detail).toMatch(/explainRepeatsExplore/);
  });

  it('does not treat an exact 0.50 note restatement as duplication', () => {
    // Gate D run 24, g1-mt: a two-token note ("Ngaran ni Nena") restated as a one-token answer
    // ("Nena") is reporting, not duplication. Exactly 0.50 must pass; the rule needs more shared
    // content than not.
    const p = clone();
    const ex = p.partII.find((r) => r.part === 'Explore')!;
    const xp = p.partII.find((r) => r.part === 'Explain')!;
    ex.studentActivity = [speech('test-ex-note', 'Ngaran ni Nena.')] as never;
    xp.studentActivity = [speech('test-xp-answer', 'Nena.')] as never;

    const r = checkReportDuplication(p);
    expect(r.status).toBe('pass');
  });
});

describe('Explain beat order', () => {
  it('passes on the golden fixture', () => {
    expect(checkExplainBeatOrder(golden).status).toBe('pass');
  });

  it('warns on praise before speech and a question after the closing', () => {
    const p = clone();
    const row = p.partII.find((r) => r.part === 'Explain')!;
    const first = row.teacherActivity.find((b) => b.kind === 'para' && (b as { role?: string }).role === 'speech')!;
    (first as { runs: { text: string }[] }).runs = [{ text: '"Let us hear from Group 1. Thank you, that was clear."' }];
    row.teacherActivity.push(speech('test-after-closing', 'Which part of the statement gives the direction?') as never);

    const r = checkExplainBeatOrder(p);
    expect(r.status).toBe('warn');
    expect(r.id).toBe('structure.explainBeatOrder');
    expect(r.detail).toMatch(/praiseBeforeSpeech/);
    expect(r.detail).toMatch(/questionAfterClosing/);
  });
});
