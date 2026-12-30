/**
 * Validators and the consistency gate. Section 9 of the brief.
 *
 * Every check returns a result rather than throwing, so the UI can render the pass/fail
 * checklist and offer "fix it for me" per failing item. Downloads are blocked while any check
 * FAILS. A WARN does not block; it asks the teacher to look at something.
 */
import {
  LessonPlan,
  Block,
  Row,
  PartKey,
  PART_KEYS,
  annotationHeading,
  blockText,
  answerOption,
  optionLetter,
  EvalItem,
} from './schema';
import { COT_INDICATORS } from '../config/cot-indicators';
import { domainOf, FORBIDDEN } from '../config/example-domains';

export type CheckStatus = 'pass' | 'fail' | 'warn';

/**
 * Which rule tripped, where a check has more than one. A test that only asserts "this plan fails"
 * silently moves to a different rule the moment any threshold shifts, and the UI cannot tell the
 * teacher what to fix.
 */
export type BalanceRule = 'letter-all-same' | 'letter-dominant' | 'ratio-longest';

/**
 * Severity. What a failed check means for the run, in the code rather than in a document.
 *
 * THE PRINCIPLE. Assign every check by asking one question:
 *
 *   VOID   if the teacher cannot make the artifact correct by reading it, OR shipping it creates
 *          liability or a policy breach regardless of what the teacher does.
 *   DEFECT if the teacher can see the problem and either fix it or knowingly accept it.
 *
 * The test is about the teacher's power, not about how bad the flaw feels. A missing Part I is void
 * because there is nothing to read; a visible [TODO] is a defect because the reader cannot miss it
 * and can fix it in seconds.
 *
 * A CAVEAT worth reading before assigning: several checks below report two different conditions
 * under one id — a repairable finding and a run-voiding one. Where that is true, the tier cannot be
 * right for both cases, and the fix is to split the check into two ids, not to pick a compromise
 * tier. Known cases: policy.aiDeclaration (missing fields vs declaration switched off),
 * claims.sourced (one unsourced claim vs no claims at all), quotes.balanced (typography vs a block
 * with no role, which means the assembler failed to classify it).
 *
 * An id that is not listed falls back to 'void'. That is deliberate: the next check anyone adds
 * inherits the strictest tier, not the loosest, because inheriting "warning" is how balance became
 * one in the first place.
 */
export type Severity = 'void' | 'defect';

export const SEVERITY: Record<string, Severity> = {
  'decisions.teacherOwnership': 'void',
  'policy.aiDeclaration': 'void',
  'content.domainFit': 'defect',
  'claims.sourced': 'void',
  'consistency.structure': 'void',
  'consistency.drift': 'defect',
  'media.licenses': 'void',
  'text.placeholders': 'defect',
  'quotes.balanced': 'defect',
  'quotes.roles': 'void',
  'policy.aiDeclarationEnabled': 'void',
  'claims.present': 'void',
  'partI.complete': 'void',
  'evaluate.ordering': 'void',

  'review.sections': 'defect',
  'partI.resourcesMatch': 'defect',
  'objectives.ksa': 'defect',
  'indicators.coverage': 'defect',
  'indicators.everyRow': 'defect',
  'annotations.format': 'defect',
  'structure.rowShapes': 'defect',
  'structure.columnRoles': 'defect',
  'structure.elicitBeat': 'defect',
  'structure.stageVocabLeak': 'defect',
  'structure.elicitEchoed': 'defect',
  'structure.exploreLearnerOutput': 'defect',
  'structure.engageReplyPairing': 'defect',
  'structure.reportDuplication': 'defect',
  'structure.explainBeatOrder': 'defect',
  'language.motherTongue': 'defect',
  'language.motherTonguePlacement': 'defect',
  'language.feedback': 'defect',
  'language.ip': 'defect',
  'language.crossCurricular': 'defect',
  'content.stimulusUse': 'defect',
  'content.backReference': 'defect',
  'evaluate.balance': 'defect',
  'evaluate.banned': 'defect',
  'evaluate.objectiveMap': 'defect',
  'evaluate.stimulus': 'defect',
  'appendix.activitySheets': 'defect',
  'deck.structure': 'defect',
  'deck.trace': 'defect',
  'text.dashes': 'defect',
};

export function severityOf(id: string): Severity {
  return SEVERITY[id] ?? 'void';
}

export interface CheckResult {
  /** Set by multi-rule checks so the caller knows WHICH rule tripped. */
  rule?: string;
  /** Assigned by validatePlan from SEVERITY. Never set by a check itself. */
  severity?: Severity;
  id: string;
  label: string;
  status: CheckStatus;
  detail: string;
  where?: string[];
}

export interface ValidationReport {
  results: CheckResult[];
  /** True when nothing FAILED. A warning does not block a download. */
  pass: boolean;
  /** True when nothing failed and nothing warned. */
  clean: boolean;
  failed: number;
  warned: number;
}

const PLACEHOLDER_PATTERNS = [
  /lorem ipsum/i,
  /\[insert/i,
  /\{\{.*?\}\}/,
  /\bTBD\b/,
  /\bTODO\b/,
  /xxx+/i,
];

const BANNED_OPTION_PATTERNS = [/all of the above/i, /none of the above/i, /both a and b/i, /a and b only/i];

const QUOTE_OPEN = /^["\u201C]/;
const QUOTE_CLOSE = /["\u201D]$/;

/**
 * A generous vocabulary of measurable verbs. This list is a WARNING aid, not a gate: DepEd
 * objectives legitimately use verbs that are not here, and failing a good objective because a
 * allowlist is short is worse than missing a vague one.
 */
const MEASURABLE_VERBS = new Set(
  `identify analyze analyse create explain describe compare differentiate compute solve apply
   demonstrate construct evaluate illustrate classify interpret justify design write draw label
   measure predict infer summarize summarise organise organize cite list state define calculate
   graph model present discuss appreciate value show recognize recognise relate use distinguish
   derive estimate investigate formulate record observe trace sketch assemble perform practise
   practice follow choose decide express share participate cooperate commit propose plan
   outline critique assess verify test conduct report name give sequence order match translate
   convert prepare produce develop build make role-play dramatize dramatise simulate`
    .split(/\s+/)
    .filter(Boolean),
);

function norm(s: string): string {
  return s.replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Presence normaliser for mother-tongue lines. ONE definition, used by both the assembler that
 * places a line and the check that asserts it landed. Before this existed, `mtNorm` in generate.ts
 * folded punctuation and `norm` here kept it, so a row holding "Sin-o ka" without its question mark
 * counted as placed to the writer and missing to the checker. The naive repair (pointing the writer
 * at `norm`) made it inject the line beside the drifted variant and print the same sentence twice;
 * folding on BOTH sides is the direction that removes the disagreement without adding a duplicate.
 */
export function mtLineNorm(s: string): string {
  return s
    .toLowerCase()
    .replace(/[.,;:!?"'()[\]\u2018\u2019\u201c\u201d]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function rowByPart(plan: LessonPlan, part: PartKey): Row | undefined {
  return plan.partII.find((r) => r.part === part);
}

function rowText(row: Row | undefined): string {
  if (!row) return '';
  return [...row.teacherActivity.map(blockText), ...row.studentActivity.map(blockText)].join('\n');
}

/** Every block in the plan, with where it lives. Recurses into group-task stimuli. */
function walkBlocks(blocks: Block[], where: string, out: { where: string; block: Block }[] = []) {
  for (const b of blocks) {
    out.push({ where, block: b });
    if (b.kind === 'groupTask') walkBlocks(b.blocks, `${where} / ${b.heading}`, out);
  }
  return out;
}

function allBlocks(plan: LessonPlan): { where: string; block: Block }[] {
  const out: { where: string; block: Block }[] = [];
  for (const row of plan.partII) {
    walkBlocks(row.teacherActivity, row.part, out);
    walkBlocks(row.studentActivity, row.part, out);
  }
  for (const sheet of plan.activitySheets) walkBlocks(sheet.blocks, `Activity sheet ${sheet.groupName}`, out);
  return out;
}

function allProseBlocks(plan: LessonPlan): { where: string; text: string }[] {
  const out: { where: string; text: string }[] = [];
  out.push({ where: 'Part I', text: JSON.stringify(plan.partI) });
  for (const { where, block } of allBlocks(plan)) {
    const t = blockText(block);
    if (t) out.push({ where, text: t });
  }
  for (const row of plan.partII) {
    for (const a of row.annotations) {
      out.push({ where: `${row.part} annotation`, text: `${annotationHeading(a)} ${a.body}` });
    }
  }
  for (const item of plan.evaluate.items) {
    out.push({
      where: `Evaluate item ${item.id}`,
      text: `${item.stimulus?.text ?? ''} ${item.stem} ${item.options.map((o) => o.text).join(' ')}`,
    });
  }
  for (const item of plan.elk.assessment) {
    out.push({ where: `ELK item ${item.id}`, text: `${item.stimulus?.text ?? ''} ${item.stem} ${item.options.map((o) => o.text).join(' ')}` });
  }
  out.push({
    where: 'ELK',
    text: [
      ...plan.elk.whatINeedToKnow,
      ...plan.elk.reviewWarmups,
      ...plan.elk.guideForFacilitators,
      ...plan.elk.lessonProper.map((s) => `${s.heading} ${s.paragraphs.join(' ')}`),
      plan.elk.readingPassage.paragraphs.join(' '),
      plan.elk.guidedActivity.steps.join(' '),
      plan.elk.whatsMore.items.join(' '),
    ].join('\n'),
  });
  for (const s of plan.deck.slides) {
    out.push({ where: `Deck slide ${s.id}`, text: `${s.title} ${s.bullets.join(' ')} ${s.speakerNotes}` });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Part I and objectives                                               */
/* ------------------------------------------------------------------ */

export function checkPartI(plan: LessonPlan): CheckResult {
  const problems: string[] = [];
  if (!plan.partI.contentStandard?.trim()) problems.push('Content Standard is empty');
  if (!plan.partI.learningCompetency?.trim()) problems.push('Learning Competency is empty');
  if (!plan.partI.learningMaterials.length) problems.push('Learning Materials is empty');
  if (!plan.partI.learningResources.length) problems.push('Learning Resources is empty');
  if (!plan.partI.keyTerms.length) problems.push('Key Terms is empty');
  if (plan.meta.flags.includePerformanceStandard && !plan.partI.performanceStandard?.trim()) {
    problems.push('Performance Standard row is switched on but the value is empty');
  }
  return problems.length
    ? { id: 'partI.complete', label: 'Every Part I row is filled', status: 'fail', detail: problems.join('; ') }
    : {
        id: 'partI.complete',
        label: 'Every Part I row is filled',
        status: 'pass',
        detail: `Content standard, competency, ${plan.partI.keyTerms.length} key terms, materials and resources all present.`,
      };
}

/** Three objectives in K, S, A order. Starts with a measurable verb (warn, not fail). */
export function checkObjectives(plan: LessonPlan): CheckResult {
  const objs = plan.partI.objectives;
  const problems: string[] = [];
  const vague: string[] = [];
  const domains = objs.map((o) => o.domain).join('');
  if (domains !== 'KSA') problems.push(`objective domains are ${domains}, expected KSA`);
  for (const o of objs) {
    const first = (o.text.trim().split(/\s+/)[0] ?? '').toLowerCase().replace(/[^a-z-]/g, '');
    if (!MEASURABLE_VERBS.has(first)) vague.push(`"${o.text.slice(0, 44)}..." starts with "${first}"`);
    if (!o.alignedToCompetency) problems.push(`objective "${o.text.slice(0, 30)}..." is not marked aligned to the competency`);
  }
  if (problems.length) {
    return { id: 'objectives.ksa', label: 'Objectives are three, measurable, in KSA order', status: 'fail', detail: problems.join('; ') };
  }
  if (vague.length) {
    return {
      id: 'objectives.ksa',
      label: 'Objectives are three, measurable, in KSA order',
      status: 'warn',
      detail: `KSA order is correct, but check that these verbs are measurable: ${vague.join('; ')}.`,
    };
  }
  return {
    id: 'objectives.ksa',
    label: 'Objectives are three, measurable, in KSA order',
    status: 'pass',
    detail: `K: "${objs[0].text.slice(0, 42)}..." S: "${objs[1].text.slice(0, 38)}..." A: "${objs[2].text.slice(0, 38)}..."`,
  };
}

/** Materials match the resources the teacher says are available. */
export function checkMaterialsMatchResources(plan: LessonPlan): CheckResult {
  const r = plan.inputs.availableResources;
  const mats = plan.partI.learningMaterials.map(norm).join(' | ');
  const problems: string[] = [];
  if (!r.projector && /(projector|lcd|tv|television|screen)/.test(mats)) {
    problems.push('materials list a projector or TV but the teacher said none is available');
  }
  if (!r.internet && /(internet|online video|youtube)/.test(mats)) {
    problems.push('materials require internet but the teacher said there is none');
  }
  if (!r.printing && /(printed|printout|handout)/.test(mats)) {
    problems.push('materials require printing but the teacher said printing is not available');
  }
  return problems.length
    ? { id: 'partI.resourcesMatch', label: 'Materials match the available resources', status: 'fail', detail: problems.join('; ') }
    : { id: 'partI.resourcesMatch', label: 'Materials match the available resources', status: 'pass', detail: 'No material requires a resource the teacher marked unavailable.' };
}

/* ------------------------------------------------------------------ */
/* Indicators                                                          */
/* ------------------------------------------------------------------ */

export function checkIndicatorCoverage(plan: LessonPlan, selected?: number[]): CheckResult {
  const present = new Set<number>();
  const missingAnnotationRows: string[] = [];
  for (const row of plan.partII) {
    if (row.annotations.length === 0) missingAnnotationRows.push(row.part);
    for (const a of row.annotations) present.add(a.indicatorNumber);
  }
  const required = selected ?? COT_INDICATORS.filter((i) => i.defaultSelected).map((i) => i.number);
  const missing = required.filter((n) => !present.has(n));

  if (missingAnnotationRows.length > 0) {
    return {
      id: 'indicators.everyRow',
      label: 'Every row carries at least one annotation',
      status: 'fail',
      detail: `Rows with no annotation: ${missingAnnotationRows.join(', ')}.`,
      where: missingAnnotationRows,
    };
  }
  if (missing.length > 0) {
    return {
      id: 'indicators.coverage',
      label: 'Every selected indicator is annotated at least once',
      status: 'fail',
      detail: `Indicators never annotated: ${missing.join(', ')}.`,
      where: missing.map((n) => `indicator ${n}`),
    };
  }
  const extra = [...present].filter((n) => !required.includes(n));
  return {
    id: 'indicators.coverage',
    label: 'Every selected indicator is annotated at least once',
    status: 'pass',
    detail: `${required.length} of ${required.length} selected indicators annotated; all ${plan.partII.length} rows annotated.${extra.length ? ` Also annotated: ${extra.join(', ')}.` : ''}`,
  };
}

export function checkAnnotationFormat(plan: LessonPlan): CheckResult {
  const problems: string[] = [];
  for (const row of plan.partII) {
    for (const a of row.annotations) {
      const heading = annotationHeading(a);
      if (!/^Indicator [0-9]+ \(PPST [0-9]+\.[0-9]\.[0-9]\) .+:$/.test(heading)) {
        problems.push(`${row.part}: "${heading}"`);
        continue;
      }
      const expected = COT_INDICATORS.find((i) => i.number === a.indicatorNumber);
      if (expected && expected.ppstCode !== a.ppstCode) {
        problems.push(`${row.part}: indicator ${a.indicatorNumber} should be ${expected.ppstCode}, got ${a.ppstCode}`);
      }
    }
  }
  return problems.length
    ? { id: 'annotations.format', label: 'Annotation headings use the canonical form', status: 'fail', detail: problems.slice(0, 5).join('; '), where: problems }
    : { id: 'annotations.format', label: 'Annotation headings use the canonical form', status: 'pass', detail: 'All annotation headings match "Indicator N (PPST x.y.z) Short Name:".' };
}

/* ------------------------------------------------------------------ */
/* Quotations and prose                                                */
/* ------------------------------------------------------------------ */

/**
 * A block with no role means the assembler failed to classify it, which is a code fault rather than
 * typography: no amount of reading lets the teacher fix it. Split out of quotes.balanced precisely
 * because one id cannot honestly carry both tiers.
 */
export function checkQuoteRoles(plan: LessonPlan): CheckResult {
  const problems: string[] = [];
  for (const row of plan.partII) {
    row.studentActivity.forEach((b, idx) => {
      if (b.kind !== 'para') return;
      if (!blockText(b).trim()) return;
      if (!b.role) problems.push(`${row.part} student block ${idx + 1}: no role set`);
    });
  }
  return problems.length
    ? { id: 'quotes.roles', label: 'Every student block is classified', status: 'fail', detail: problems.join('; ') }
    : { id: 'quotes.roles', label: 'Every student block is classified', status: 'pass', detail: 'Every student block carries a role.' };
}

export function checkQuotations(plan: LessonPlan): CheckResult {
  const problems: string[] = [];
  for (const row of plan.partII) {
    row.studentActivity.forEach((b, idx) => {
      if (b.kind !== 'para') return;
      const text = blockText(b).trim();
      if (!text) return;
      if (!b.role) return; // reported by quotes.roles, which voids the run
      if (b.role === 'speech' && !(QUOTE_OPEN.test(text) && QUOTE_CLOSE.test(text))) {
        problems.push(`${row.part} student block ${idx + 1}: speech is not enclosed in double quotes`);
      }
      if (b.role === 'action' && !(text.startsWith('(') && text.endsWith(')'))) {
        problems.push(`${row.part} student block ${idx + 1}: action is not enclosed in parentheses`);
      }
    });
  }
  for (const { where, text } of allProseBlocks(plan)) {
    const count = (text.match(/(?<!\\)"/g) ?? []).length;
    if (count % 2 !== 0) problems.push(`${where}: odd number of double quotation marks`);
  }
  return problems.length
    ? { id: 'quotes.balanced', label: 'Every spoken line is in double quotation marks', status: 'fail', detail: problems.slice(0, 6).join('; '), where: problems }
    : { id: 'quotes.balanced', label: 'Every spoken line is in double quotation marks', status: 'pass', detail: 'All speech blocks quoted, all action blocks parenthesised, all quote pairs balanced.' };
}

export function checkPlaceholders(plan: LessonPlan): CheckResult {
  const hits: string[] = [];
  for (const { where, text } of allProseBlocks(plan)) {
    for (const p of PLACEHOLDER_PATTERNS) if (p.test(text)) hits.push(`${where} matches ${p}`);
  }
  for (const row of plan.partII) {
    if (row.teacherActivity.length === 0) hits.push(`${row.part}: teacher activity is empty`);
    if (row.studentActivity.length === 0) hits.push(`${row.part}: student activity is empty`);
  }
  return hits.length
    ? { id: 'text.placeholders', label: 'No placeholder or empty cells', status: 'fail', detail: [...new Set(hits)].slice(0, 6).join('; '), where: hits }
    : { id: 'text.placeholders', label: 'No placeholder or empty cells', status: 'pass', detail: 'No template variables, TBD, lorem ipsum or empty activity cells.' };
}

/**
 * No em dashes in generated prose. Section 6.7.
 * Part I is exempt from the EN dash rule only, because `meta.time` legitimately prints a range
 * such as "10:30 to 11:20" and a date range such as "November 20 to 21".
 */
export function checkDashes(plan: LessonPlan): CheckResult {
  const hits: string[] = [];
  for (const { where, text } of allProseBlocks(plan)) {
    if (/\u2014/.test(text)) hits.push(`${where}: em dash`);
    if (/\u2013/.test(text) && where !== 'Part I') hits.push(`${where}: en dash`);
  }
  return hits.length
    ? { id: 'text.dashes', label: 'No em dashes in generated prose', status: 'fail', detail: [...new Set(hits)].slice(0, 6).join('; '), where: hits }
    : { id: 'text.dashes', label: 'No em dashes in generated prose', status: 'pass', detail: 'No U+2014 anywhere; no U+2013 outside Part I.' };
}

/* ------------------------------------------------------------------ */
/* Assessment                                                          */
/* ------------------------------------------------------------------ */

export function checkOptionOrdering(plan: LessonPlan): CheckResult {
  const problems: string[] = [];
  const check = (items: EvalItem[], label: string) => {
    for (const item of items) {
      const lens = item.options.map((o) => o.text.trim().length);
      for (let i = 1; i < lens.length; i++) {
        if (lens[i] < lens[i - 1]) {
          problems.push(`${label} ${item.id}: option ${optionLetter(item, item.options[i].id)} is shorter than the one before it`);
          break;
        }
      }
      if (new Set(item.options.map((o) => o.id)).size !== item.options.length) {
        problems.push(`${label} ${item.id}: duplicate option ids`);
      }
      if (!item.options.some((o) => o.id === item.answerId)) {
        problems.push(`${label} ${item.id}: answerId "${item.answerId}" matches no option`);
      }
    }
  };
  check(plan.evaluate.items, 'Item');
  check(plan.elk.assessment, 'ELK item');
  return problems.length
    ? { id: 'evaluate.ordering', label: 'Options run shortest to longest', status: 'fail', detail: problems.join('; '), where: problems }
    : { id: 'evaluate.ordering', label: 'Options run shortest to longest', status: 'pass', detail: `All ${plan.evaluate.items.length + plan.elk.assessment.length} items ordered by character count, every answer key pointing at a real option.` };
}

export function checkAnswerBalance(plan: LessonPlan): CheckResult {
  const items = plan.evaluate.items;
  // STRICT excess. A tie at the maximum length gives nothing away: four options of 18 characters are
  // indistinguishable by shape. Counting length === maxLen treated every tie as a positional tell,
  // which is how a plan whose options were all the same length failed at 5/5 while its key sat in
  // three different slots. Only being LONGER than every other option is a tell.
  const longestIsAnswer = items.filter((item) => {
    const a = answerOption(item);
    if (!a) return false;
    const lens = item.options.map((o) => o.text.trim().length);
    const ki = item.options.findIndex((o) => o.id === a.id);
    const others = lens.filter((_, j) => j !== ki);
    return others.length > 0 && lens[ki] > Math.max(...others);
  }).length;
  const ratio = items.length ? longestIsAnswer / items.length : 0;
  const letters = new Set(items.map((i) => optionLetter(i, i.answerId)));
  const problems: string[] = [];
  // With five items, 40% means only two long answers are allowed, which real five-item tests fail by
  // chance. Short tests get 50%; the rule tightens once the sample is large enough to mean something.
  const limit = items.length >= 5 ? 0.4 : 0.5;
  const balanceRatio = ratio > limit
    ? `the answer is the longest option in ${longestIsAnswer}/${items.length} items (${Math.round(ratio * 100)}%), limit ${Math.round(limit * 100)}%`
    : '';
  // Blocking, as of the calibration run. The ratio and letter rules both refuse now.
  // Decided before seeing any result, so the rule cannot be bent afterwards:
  //   - per case, never pooled. A plan is the unit that reaches an observer; one plan with a
  //     predictable key is a defective plan no matter how the other six behaved, and pooling lets a
  //     single bad case hide inside a good average.
  //   - at five items the 40% cap is "2 of 5 or fewer"; 3 of 5 is 60% and fails.
  //   - 4 of 5 on one letter FAILS even though the brief only forbids all-identical. At five items
  //     chance puts some letter at 3 or more about 40% of the time, but 4 or more only about 6%,
  //     so 4 is a signal rather than noise.
  const counts = new Map<string, number>();
  for (const item of items) {
    const letter = optionLetter(item, item.answerId);
    counts.set(letter, (counts.get(letter) ?? 0) + 1);
  }
  const maxCount = Math.max(...counts.values());
  const dominant = [...counts.entries()].find(([, n]) => n === maxCount)?.[0] ?? '?';
  let rule: BalanceRule | undefined;
  if (letters.size === 1) {
    problems.push(`every answer key is "${[...letters][0]}"`);
    rule = 'letter-all-same';
  }
  else if (maxCount > items.length * 0.6) {
    problems.push(`"${dominant}" is the key in ${maxCount} of ${items.length} items (${Math.round((maxCount / items.length) * 100)}%), so the key is predictable`);
    rule = 'letter-dominant';
  }
  if (balanceRatio) {
    problems.push(balanceRatio);
    rule = rule ?? 'ratio-longest';
  }
  if (problems.length) {
    return {
      id: 'evaluate.balance',
      label: 'Answer key is not predictable from option length',
      status: 'fail',
      rule,
      detail: [...problems, balanceRatio].filter(Boolean).join('; '),
    };
  }
  return {
    id: 'evaluate.balance',
    label: 'Answer key is not predictable from option length',
    status: 'pass',
    detail: `Longest-option answers ${longestIsAnswer}/${items.length}; ${letters.size} distinct answer letters.`,
  };
}

export function checkBannedOptions(plan: LessonPlan): CheckResult {
  const hits: string[] = [];
  for (const [label, items] of [
    ['Item', plan.evaluate.items],
    ['ELK item', plan.elk.assessment],
  ] as const) {
    for (const item of items) {
      for (const o of item.options) {
        if (BANNED_OPTION_PATTERNS.some((p) => p.test(o.text))) hits.push(`${label} ${item.id}: "${o.text}"`);
      }
    }
  }
  return hits.length
    ? { id: 'evaluate.banned', label: 'No "all of the above" style options', status: 'fail', detail: hits.join('; '), where: hits }
    : { id: 'evaluate.banned', label: 'No "all of the above" style options', status: 'pass', detail: 'No banned option types in the plan or the ELK.' };
}

export function checkStimulusItems(plan: LessonPlan): CheckResult {
  const n = plan.evaluate.items.filter(
    (i) => i.stimulusBased && i.stimulus && (i.stimulus.text || i.stimulus.table || i.stimulus.mediaId),
  ).length;
  return n >= 2
    ? { id: 'evaluate.stimulus', label: 'At least two stimulus-based items', status: 'pass', detail: `${n} stimulus-based items in the plan.` }
    : { id: 'evaluate.stimulus', label: 'At least two stimulus-based items', status: 'fail', detail: `Only ${n} stimulus-based item(s); at least 2 required.` };
}

export function checkObjectiveMapping(plan: LessonPlan): CheckResult {
  const n = plan.partI.objectives.length;
  const used = new Set(plan.evaluate.items.map((i) => i.objectiveIndex));
  const problems: string[] = [];
  for (const item of plan.evaluate.items) {
    if (item.objectiveIndex < 0 || item.objectiveIndex >= n) {
      problems.push(`Item ${item.id} maps to objective ${item.objectiveIndex + 1}, out of range`);
    }
  }
  const missing = Array.from({ length: n }, (_, i) => i).filter((i) => !used.has(i));
  // An affective objective is assessed by observing the learner, not by a written item. Demanding
  // a multiple-choice item for "shows care in recording signs" rejects a correct lesson: Section 16's
  // Grade 3 case failed on exactly this. Knowledge and skill objectives still must be assessed.
  const affective = plan.partI.objectives
    .map((o, i) => (o.domain === 'A' ? i : -1))
    .filter((i) => i >= 0);
  const missingRequired = missing.filter((i) => !affective.includes(i));
  if (missingRequired.length) {
    problems.push(`no item assesses objective(s) ${missingRequired.map((i) => i + 1).join(', ')}`);
  }
  const missingAffective = missing.filter((i) => affective.includes(i));
  if (!problems.length && missingAffective.length) {
    return {
      id: 'evaluate.objectiveMap',
      label: 'Every item maps to an objective',
      status: 'warn',
      detail: `Knowledge and skill objectives are all assessed. The affective objective (${missingAffective.map((i) => i + 1).join(', ')}) is not covered by a written item, which is correct practice if it is assessed by observation, so check that the plan says how.`,
    };
  }
  return problems.length
    ? { id: 'evaluate.objectiveMap', label: 'Every item maps to an objective', status: 'fail', detail: problems.join('; ') }
    : { id: 'evaluate.objectiveMap', label: 'Every item maps to an objective', status: 'pass', detail: `All items mapped; all ${n} objectives assessed.` };
}

/* ------------------------------------------------------------------ */
/* Language and context evidence                                       */
/* ------------------------------------------------------------------ */

export function checkMotherTongue(plan: LessonPlan): CheckResult {
  const lines = plan.language.motherTongueLines;
  const engage = rowText(rowByPart(plan, 'Engage'));
  const inEngage = lines.filter((l) => l.row === 'Engage');
  if (!inEngage.length) {
    return { id: 'language.motherTongue', label: 'Mother Tongue used in Engage', status: 'fail', detail: 'No Mother Tongue line is recorded in the Engage row.' };
  }
  const missing = inEngage.filter((l) => !norm(engage).includes(norm(l.text)));
  if (missing.length) {
    return { id: 'language.motherTongue', label: 'Mother Tongue used in Engage', status: 'fail', detail: `Recorded Mother Tongue line is not present in the Engage text: "${missing[0].text}".` };
  }
  const unverified = lines.filter((l) => !l.verified).length;
  return {
    id: 'language.motherTongue',
    label: 'Mother Tongue used in Engage',
    status: unverified ? 'warn' : 'pass',
    detail: `${inEngage.length} Mother Tongue line(s) in Engage, each with an English gloss.${unverified ? ` ${unverified} line(s) still flagged "verify wording" for the teacher.` : ''}`,
  };
}

/**
 * A mother-tongue line must appear EXACTLY ONCE in the document, and a plan written for a
 * mother-tongue area must carry at least three of them.
 *
 * Gate D run 6 caught the assembler printing every Hiligaynon line twice, because it appended them
 * to Engage while the model had already placed them. That is now a validation failure, so the bug
 * cannot ship again: the generator retries instead. Gate D run 7 then warned that the opposite
 * fault, de-duplicating by deleting, would leave a Negros Occidental plan with a single Hiligaynon
 * sentence, so the floor is enforced here too.
 */
export function checkMotherTonguePlacement(plan: LessonPlan): CheckResult {
  const lines = plan.language.motherTongueLines;
  // Same normaliser the assembler uses to decide a line is present. See `mtLineNorm`.
  const rows = plan.partII.map((r) => mtLineNorm(rowText(r)));
  const missing: string[] = [];
  const duplicated: string[] = [];

  for (const l of lines) {
    const needle = mtLineNorm(l.text);
    if (!needle) continue;
    const hits = rows.filter((c) => c.includes(needle)).length;
    if (hits === 0) missing.push(l.text.slice(0, 48));
    // A short refrain ("Sin-o ka?", "Sige.") is asked more than once in a real lesson, especially in
    // Grade 1. This rule exists to catch a whole sentence printed in two places, so it only applies
    // to lines long enough to be a sentence. Section 16's Grade 1 case failed on a nine-character
    // question being used twice.
    if (hits > 1 && needle.length >= 25) duplicated.push(l.text.slice(0, 48));
  }

  if (missing.length) {
    return {
      id: 'language.motherTonguePlacement',
      label: 'Every Mother Tongue line is actually used',
      status: 'fail',
      detail: `Recorded but not present in any row: ${missing.join(' | ')}.`,
      where: missing,
    };
  }
  if (duplicated.length) {
    return {
      id: 'language.motherTonguePlacement',
      label: 'No Mother Tongue line is printed twice',
      status: 'fail',
      detail: `Printed in more than one row: ${duplicated.join(' | ')}.`,
      where: duplicated,
    };
  }
  if (lines.length < 3) {
    return {
      id: 'language.motherTonguePlacement',
      label: 'A Mother Tongue lesson carries at least three lines',
      status: 'fail',
      detail: `Only ${lines.length} Mother Tongue line(s). A plan written for a mother-tongue area should carry at least three, spread across the parts that use it.`,
    };
  }
  return {
    id: 'language.motherTonguePlacement',
    label: 'Mother Tongue lines are used once each, and at least three',
    status: 'pass',
    detail: `${lines.length} line(s), each used exactly once, in ${[...new Set(lines.map((l) => l.row))].join(', ')}.`,
  };
}

export function checkIpConnection(plan: LessonPlan): CheckResult {
  const ip = plan.language.ipConnection;
  if (!ip) return { id: 'language.ip', label: 'Indigenous knowledge connection in Elaborate', status: 'fail', detail: 'No IP connection recorded.' };
  if (ip.row !== 'Elaborate') {
    return { id: 'language.ip', label: 'Indigenous knowledge connection in Elaborate', status: 'fail', detail: `IP connection is recorded in ${ip.row}, not Elaborate.` };
  }
  if (!norm(rowText(rowByPart(plan, 'Elaborate'))).includes(norm(ip.text))) {
    return { id: 'language.ip', label: 'Indigenous knowledge connection in Elaborate', status: 'fail', detail: 'The recorded IP connection text is not present in the Elaborate row.' };
  }
  return { id: 'language.ip', label: 'Indigenous knowledge connection in Elaborate', status: 'pass', detail: `Sourced to ${ip.sourceRef}.` };
}

export function checkFeedbackStrategies(plan: LessonPlan): CheckResult {
  const rows = new Set(plan.language.feedbackStrategies.map((f) => f.row));
  if (rows.size < 2) {
    return { id: 'language.feedback', label: 'Feedback strategy in at least two rows', status: 'fail', detail: `Feedback strategies recorded in ${rows.size} row(s); at least 2 required.` };
  }
  const missing = plan.language.feedbackStrategies.filter((f) => !norm(rowText(rowByPart(plan, f.row))).includes(norm(f.text)));
  if (missing.length) {
    return { id: 'language.feedback', label: 'Feedback strategy in at least two rows', status: 'fail', detail: `Recorded feedback text not found in ${missing[0].row}.` };
  }
  return { id: 'language.feedback', label: 'Feedback strategy in at least two rows', status: 'pass', detail: `${rows.size} rows carry a recorded feedback strategy.` };
}

export function checkCrossCurricular(plan: LessonPlan): CheckResult {
  const missing = plan.language.crossCurricular.filter((c) => !norm(rowText(rowByPart(plan, c.row))).includes(norm(c.text)));
  return missing.length
    ? { id: 'language.crossCurricular', label: 'Cross-curricular link is shown in the plan', status: 'fail', detail: `Recorded link not found in ${missing[0].row}.` }
    : { id: 'language.crossCurricular', label: 'Cross-curricular link is shown in the plan', status: 'pass', detail: `${plan.language.crossCurricular.length} link(s), all present in their rows.` };
}

const STAGE_WORDS = /\b(grupo|grupong|group|groups|presenter|presentor|station|estasyon)\b/i;
const FLOOR_VERBS = /\b(hulat|pamatian|pamati|magbaton|report|reporting|present|presentar|ipresentar|ipamati)\b/i;

/**
 * Gate D run 16, structural: Engage contained "Hulat anay, pamatian ta anay ang explanation sang
 * kada grupo." Groups do not exist until Explore. The rule is the CO-OCCURRENCE of a group word and
 * a floor-management verb, not the group word alone: a Grade 1 math instruction to group the tens
 * ("grupuhon ang napulo") is legitimate and must not fire.
 *
 * Applies to Elicit and Engage only; from Explore onward, groups are real.
 */
export function checkStageVocabLeak(plan: LessonPlan): CheckResult {
  const problems: string[] = [];
  for (const row of plan.partII) {
    if (row.part !== 'Elicit' && row.part !== 'Engage') continue;
    for (const side of ['teacherActivity', 'studentActivity'] as const) {
      for (const b of row[side]) {
        if (b.kind !== 'para') continue;
        const text = blockText(b);
        if (STAGE_WORDS.test(text) && FLOOR_VERBS.test(text)) {
          problems.push(`${row.part} ${side === 'teacherActivity' ? 'teacher' : 'learner'}: "${text.slice(0, 80)}"`);
        }
      }
    }
  }
  if (problems.length) {
    return {
      id: 'structure.stageVocabLeak',
      label: 'No group talk before groups exist',
      status: 'fail',
      detail: `${problems.join(' | ')}. Grouping happens in Explore; Elicit and Engage may not reference groups, presenters or stations.`,
    };
  }
  return {
    id: 'structure.stageVocabLeak',
    label: 'No group talk before groups exist',
    status: 'pass',
    detail: 'Elicit and Engage contain no group, presenter or station reference.',
  };
}

/** Content tokens used by the cross-stage echo check. */
const ECHO_STOP = new Set(
  'the a an of is are was were what which how does do did to on in at for from and or sa ang sang kag nga ka ini ina amo mga it this that with by be can you your we our pila ano diin'.split(
    /\s+/,
  ),
);

const echoTokens = (s: string) =>
  mtLineNorm(s)
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

const echoOperands = (s: string) =>
  [...s.matchAll(/-?\d+(?:[.,]\d+)?/g)].map((m) => m[0].replace(',', '.')).sort();

/** 4-word shingles, kept only when they carry at least one content word. */
function echoShingles(tokens: string[]): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i + 4 <= tokens.length; i++) {
    const gram = tokens.slice(i, i + 4);
    if (!gram.some((w) => w.length >= 3 && !ECHO_STOP.has(w))) continue;
    out.add(gram.join(' '));
  }
  return out;
}

/**
 * Gate D run 16, structural: the Elicit question about the distance of -3 from zero was asked and
 * answered again in Engage, after the fare/rice hook had moved on. The predicate is deliberately
 * dual: the two questions must share the FULL numeric operand set AND at least one content
 * four-word shingle. Operands alone would fire on a lesson that legitimately revisits its anchor
 * number with a new question; a shared phrase alone would fire on ordinary topic vocabulary.
 */
export function checkElicitEchoedInEngage(plan: LessonPlan): CheckResult {
  const elicit = rowByPart(plan, 'Elicit');
  const engage = rowByPart(plan, 'Engage');
  if (!elicit || !engage) {
    return { id: 'structure.elicitEchoed', label: 'Elicit is not re-asked in Engage', status: 'pass', detail: 'No Elicit/Engage pair.' };
  }
  const questions = (row: Row) =>
    row.teacherActivity
      .filter((b) => b.kind === 'para' && (b as { role?: string }).role === 'speech' && blockText(b).includes('?'))
      .map((b) => blockText(b));

  const problems: string[] = [];
  for (const e of questions(elicit)) {
    const eOps = echoOperands(e);
    if (!eOps.length) continue;
    const eGrams = echoShingles(echoTokens(e));
    for (const g of questions(engage)) {
      const gOps = echoOperands(g);
      if (gOps.join(',') !== eOps.join(',')) continue;
      const shared = [...echoShingles(echoTokens(g))].filter((x) => eGrams.has(x));
      if (shared.length) problems.push(`Engage repeats the Elicit question (operands ${eOps.join(', ')}; shared phrase "${shared[0]}")`);
    }
  }
  if (problems.length) {
    return {
      id: 'structure.elicitEchoed',
      label: 'Elicit is not re-asked in Engage',
      status: 'fail',
      detail: `${problems.join('; ')}. Engage must move on to its own hook, not re-run the recall check.`,
    };
  }
  return {
    id: 'structure.elicitEchoed',
    label: 'Elicit is not re-asked in Engage',
    status: 'pass',
    detail: 'No Engage question repeats an Elicit question and operand set.',
  };
}

/**
 * Gate D run 16, structural: the Explore learner column held two stage directions and no learner
 * output at all. The reviewer's standard is one reported finding per group; the enforceable floor
 * is at least one learner utterance that is not a stage direction.
 *
 * The numeral requirement is deliberately NOT part of this check. A Grade 1 Mother Tongue lesson
 * may answer by speaking Hiligaynon or by drawing, and a numeric rule would refuse it. Whether a
 * math or science lesson must show numbers is a separate, subject-conditional calibration.
 *
 * REPORT-ONLY for now. Calibration on 29 existing plans found 7 of the 19 previously clean plans
 * also have a stage-direction-only Explore learner column, including the Grade 1 Mother Tongue
 * case. A rule that would refuse them is not proven yet, so it warns instead of failing export.
 * Promotion to a failure requires a generated plan that records learner output under the new
 * prompt, plus a re-run of the calibration set.
 */
export function checkExploreLearnerOutput(plan: LessonPlan): CheckResult {
  const row = rowByPart(plan, 'Explore');
  if (!row) {
    return { id: 'structure.exploreLearnerOutput', label: 'Explore records learner output', status: 'warn', detail: 'No Explore row.' };
  }
  const utterances = row.studentActivity
    .filter((b) => b.kind === 'para' && (b as { role?: string }).role !== 'action')
    .map(blockText)
    .filter((t) => t.trim().length >= 3);
  if (!utterances.length) {
    return {
      id: 'structure.exploreLearnerOutput',
      label: 'Explore records learner output',
      status: 'warn',
      detail: 'All learner lines in Explore are stage directions. Record at least one learner finding, not only what the class does with the materials. Report-only while this rule is calibrated.',
    };
  }
  return {
    id: 'structure.exploreLearnerOutput',
    label: 'Explore records learner output',
    status: 'pass',
    detail: `${utterances.length} learner utterance(s) recorded in Explore.`,
  };
}

const isUtterance = (b: Block) =>
  b.kind === 'para' && (b as { role?: string }).role !== 'action' && blockText(b).trim().length > 0;

const contentTokenSet = (s: string) =>
  new Set(
    echoTokens(s).filter(
      // Numbers are findings in a math lesson: "50, 54, +4" repeated in Explain is duplication even
      // though every token is shorter than three characters. The earlier filter dropped them and
      // the rule passed a plan the reviewer flagged.
      (w) => (w.length >= 3 || /^\d+$/.test(w)) && !ECHO_STOP.has(w),
    ),
  );

function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size && !b.size) return 0;
  let shared = 0;
  for (const w of a) if (b.has(w)) shared++;
  return shared / (a.size + b.size - shared);
}

/**
 * Gate D run 21, structural: Engage carried four learner lines for two questions, and the fourth
 * ("Pareho ang kalayuon bisan lain ang direksyon.") answered nothing and pre-stated the Explain
 * synthesis.
 *
 * The enforceable part is the COUNT: a row may not carry more learner lines than it asks questions.
 * A content-overlap orphan test was tried first and removed: the golden fixture answers a Hiligaynon
 * question in Hiligaynon and an English question in English, and cross-language token overlap
 * cannot see that pairing, so it warned on a known-good plan. A rule that refuses a clean plan is
 * wrong; this predicate is the part the calibration set supports.
 *
 * WARN-only until it runs clean on the 19-plan calibration set.
 */
export function checkEngageReplyPairing(plan: LessonPlan): CheckResult {
  const row = rowByPart(plan, 'Engage');
  if (!row) {
    return { id: 'structure.engageReplyPairing', label: 'Engage learner lines answer asked questions', status: 'warn', detail: 'No Engage row.' };
  }
  const questions = row.teacherActivity.filter(
    (b) => b.kind === 'para' && (b as { role?: string }).role === 'speech' && blockText(b).includes('?'),
  );
  const answers = row.studentActivity.filter(isUtterance);
  if (answers.length > questions.length) {
    return {
      id: 'structure.engageReplyPairing',
      label: 'Engage learner lines answer asked questions',
      status: 'warn',
      detail: `excessLearnerLines: ${answers.length} learner line(s) for ${questions.length} question(s). Each learner line must answer a question asked in this row. Report-only while calibrated.`,
    };
  }
  return {
    id: 'structure.engageReplyPairing',
    label: 'Engage learner lines answer asked questions',
    status: 'pass',
    detail: `${answers.length} learner line(s) for ${questions.length} question(s).`,
  };
}

/**
 * Gate D run 21, structural: all four group findings were delivered in Explore and delivered again
 * in Explain. Explore records; Explain reports once. The predicate is near-duplicate content, not a
 * "Group N" label (the label is legitimate in the learner column). Threshold is two duplicates, not
 * one: a single recalled finding is normal, and a Grade 1 plan may echo its one Explore sentence.
 *
 * WARN-only until it runs clean on the 19-plan calibration set.
 */
export function checkReportDuplication(plan: LessonPlan): CheckResult {
  const explore = rowByPart(plan, 'Explore');
  const explain = rowByPart(plan, 'Explain');
  if (!explore || !explain) {
    return { id: 'structure.reportDuplication', label: 'Explore records, Explain reports once', status: 'pass', detail: 'No Explore/Explain pair.' };
  }
  const stripLabel = (s: string) => mtLineNorm(s).replace(/^group\s*\d+\s*(reports?|:)?\s*/, '');
  const ex = explore.studentActivity.filter(isUtterance).map((b) => contentTokenSet(stripLabel(blockText(b))));
  const xp = explain.studentActivity
    .filter(isUtterance)
    .map((b) => ({ text: blockText(b), set: contentTokenSet(stripLabel(blockText(b))) }));
  // Strictly more than half: a two-token Mother Tongue note restated as a one-token answer scores
  // exactly 0.50 (Gate D run 24, g1-mt: "Ngaran ni Nena" -> "Nena"), which is note-to-sentence
  // reporting, not duplication. The run-23 repetition scored ~0.80. The rule targets overlap that
  // is more shared than not.
  const duplicates = xp.filter((x) => ex.some((e) => jaccard(e, x.set) > 0.5));
  if (duplicates.length >= 2) {
    return {
      id: 'structure.reportDuplication',
      label: 'Explore records, Explain reports once',
      status: 'fail',
      detail: `explainRepeatsExplore: ${duplicates.length} Explain learner line(s) paraphrase an Explore finding (first: "${duplicates[0].text.slice(0, 60)}"). Explore records the finding; Explain reports it once.`,
    };
  }
  return {
    id: 'structure.reportDuplication',
    label: 'Explore records, Explain reports once',
    status: 'pass',
    detail: 'Explain does not re-deliver the Explore findings.',
  };
}

/**
 * Gate D run 21, structural: Explain opened with praise before anyone spoke and reopened with a
 * question after the closing definition. Two high-confidence sub-rules only; the full beat-order
 * sort is deferred because classifying "call" and "synthesis" by keyword is not reliable enough to
 * refuse a plan.
 *
 * WARN-only until it runs clean on the 19-plan calibration set.
 */
export function checkExplainBeatOrder(plan: LessonPlan): CheckResult {
  const row = rowByPart(plan, 'Explain');
  if (!row) {
    return { id: 'structure.explainBeatOrder', label: 'Explain beats stay in order', status: 'warn', detail: 'No Explain row.' };
  }
  const speech = row.teacherActivity
    .filter((b) => b.kind === 'para' && (b as { role?: string }).role === 'speech')
    .map(blockText);
  const problems: string[] = [];
  if (speech.length && /thank you|that was clear|very good|good job/i.test(speech[0])) {
    problems.push('praiseBeforeSpeech: the first Explain line praises before any learner has spoken');
  }
  const terms = plan.partI.keyTerms.map((t) => t.toLowerCase()).filter(Boolean);
  let lastDefinition = -1;
  speech.forEach((line, i) => {
    const lower = line.toLowerCase();
    if (!line.includes('?') && terms.some((k) => lower.includes(k))) lastDefinition = i;
  });
  if (lastDefinition >= 0 && speech.slice(lastDefinition + 1).some((line) => line.includes('?'))) {
    problems.push('questionAfterClosing: a question follows the closing definition');
  }
  if (problems.length) {
    return {
      id: 'structure.explainBeatOrder',
      label: 'Explain beats stay in order',
      status: 'warn',
      detail: `${problems.join('; ')}. Report-only while calibrated.`,
    };
  }
  return {
    id: 'structure.explainBeatOrder',
    label: 'Explain beats stay in order',
    status: 'pass',
    detail: 'Explain opens without praise and closes without a trailing question.',
  };
}

/**
 * Gate D runs 10 and 11, structural: the Explain teacher column carried four group answers verbatim
 * and the student column repeated them, and the Engage teacher column repeated two learner replies.
 * A reader cannot tell who is speaking. Applies to every row: the teacher column holds what the
 * teacher says and does; findings and answers belong to the learner column.
 *
 * Graded `defect`, not `void`: the column is readable and the teacher can see the wrong speaker and
 * repair it, so this is not a document that cannot be made correct by reading it. The distinction is
 * decided here rather than inherited from the default tier.
 */
export function checkColumnRoles(plan: LessonPlan): CheckResult {
  const problems: string[] = [];
  const learnerLines = new Map<string, string[]>();
  for (const row of plan.partII) {
    const spoken = (blocks: Block[], minLength = 10) =>
      blocks
        .filter((b) => b.kind === 'para' && (b as { role?: string }).role !== 'action')
        .map(blockText)
        .map(mtLineNorm)
        .filter((t) => t.length >= minLength);
    const teacherSay = spoken(row.teacherActivity);
    const studentSay = spoken(row.studentActivity);
    const echoed = teacherSay.filter((t) => studentSay.includes(t));
    if (echoed.length) problems.push(`${row.part}: ${echoed.length} teacher line(s) repeat a learner line verbatim`);
    const groupAnswers = row.teacherActivity.filter(
      (b) =>
        b.kind === 'para' &&
        (b as { role?: string }).role === 'speech' &&
        /^group\s+\d+\s*:/i.test(blockText(b).trim()),
    );
    if (groupAnswers.length) problems.push(`${row.part}: ${groupAnswers.length} group answer(s) are scripted in the teacher column`);
    // Only a LONG learner line repeated in two rows is an out-of-turn answer. A short target-language
    // sentence is a drill and recurs by design: g1-mt answers "Ako si Lito." in Elicit and again in
    // Engage, which is the lesson's practice pattern, not duplication.
    for (const line of spoken(row.studentActivity, 25)) {
      const seen = learnerLines.get(line) ?? [];
      if (!seen.includes(row.part)) seen.push(row.part);
      learnerLines.set(line, seen);
    }
  }
  // Gate D run 12: an Elicit answer was repeated as a learner line in Engage, where its question was
  // never asked. A long learner line repeated in two rows is answering one of them out of turn.
  for (const [line, parts] of learnerLines) {
    if (parts.length > 1) problems.push(`${parts.join(' and ')}: the same learner line is printed in both rows ("${line.slice(0, 40)}...")`);
  }

  if (problems.length) {
    return {
      id: 'structure.columnRoles',
      label: 'Teacher and learner columns keep their roles',
      status: 'fail',
      detail: `${problems.join('; ')}. The teacher column must hold only what she says and does.`,
    };
  }
  return {
    id: 'structure.columnRoles',
    label: 'Teacher and learner columns keep their roles',
    status: 'pass',
    detail: 'No teacher line repeats a learner line, and no group answer is scripted as teacher speech.',
  };
}

/**
 * Gate D run 11: Elicit contained two bare confirmations ("Sakto. Thank you." / "Sakto.") with no
 * recall question and no learner answer, so the confirmation had nothing to confirm. The beat sheet
 * requires a question that ends in a question mark; this makes that enforceable instead of advice.
 *
 * `defect`, not `void`: the row is short and its wrongness is visible on the page.
 */
export function checkElicitQuestion(plan: LessonPlan): CheckResult {
  const row = rowByPart(plan, 'Elicit');
  if (!row) {
    return { id: 'structure.elicitBeat', label: 'Elicit asks a recall question', status: 'fail', detail: 'No Elicit row.' };
  }
  const speech = row.teacherActivity.filter(
    (b) => b.kind === 'para' && (b as { role?: string }).role === 'speech',
  );
  const hasQuestion = speech.some((b) => blockText(b).includes('?'));
  const hasLearnerLine = row.studentActivity.some(
    (b) => b.kind === 'para' && (b as { role?: string }).role !== 'action' && blockText(b).trim().length > 0,
  );
  if (!hasQuestion) {
    return {
      id: 'structure.elicitBeat',
      label: 'Elicit asks a recall question',
      status: 'fail',
      detail: 'Elicit has no spoken question. Its two beats are a recall question and the confirmation that follows the answer.',
    };
  }
  if (!hasLearnerLine) {
    return {
      id: 'structure.elicitBeat',
      label: 'Elicit asks a recall question',
      status: 'fail',
      detail: 'Elicit has a question but no learner answer for the confirmation to respond to.',
    };
  }
  return {
    id: 'structure.elicitBeat',
    label: 'Elicit asks a recall question',
    status: 'pass',
    detail: 'Elicit carries a question and a learner answer.',
  };
}

/* ------------------------------------------------------------------ */
/* Consistency across the three files                                  */
/* ------------------------------------------------------------------ */

export function checkConsistency(plan: LessonPlan): CheckResult {
  const problems: string[] = [];
  const topicCore = norm(plan.partI.topic).slice(0, 24);

  const drift: string[] = [];
  if (!norm(plan.elk.cover.topicLines.join(' ')).includes(topicCore)) drift.push('ELK cover topic does not match Part I topic');
  const titleSlide = plan.deck.slides.find((s) => s.section === 'title');
  if (!titleSlide || !norm(titleSlide.title).includes(topicCore)) drift.push('deck title slide does not name the Part I topic');

  const objectivesSlide = plan.deck.slides.find((s) => s.section === 'objectives');
  if (!objectivesSlide || objectivesSlide.bullets.length !== plan.partI.objectives.length) {
    problems.push(`deck has no objectives slide with ${plan.partI.objectives.length} learner-facing objectives`);
  }

  const ksa = plan.elk.ksaTable;
  if (!ksa.knowledge.length || !ksa.skill.length || !ksa.attitude.length) problems.push('ELK KSA table is incomplete');

  // Key terms must appear in all three artefacts.
  const deckText = norm(plan.deck.slides.map((s) => `${s.title} ${s.bullets.join(' ')} ${s.speakerNotes}`).join(' '));
  const elkText = norm(
    [
      ...plan.elk.whatINeedToKnow,
      ...plan.elk.lessonProper.map((s) => `${s.heading} ${s.paragraphs.join(' ')}`),
      plan.elk.readingPassage.paragraphs.join(' '),
    ].join(' '),
  );
  const planText = norm(JSON.stringify(plan.partII));
  for (const term of plan.partI.keyTerms) {
    const t = norm(term);
    if (!planText.includes(t)) drift.push(`key term "${term}" does not appear in the lesson plan rows`);
    if (!elkText.includes(t)) drift.push(`key term "${term}" does not appear in the ELK`);
  }

  // ELK answer key must cover the ELK assessment exactly.
  const elkAnswers = new Map(plan.elk.answerKey.map((a) => [a.id, a.answerId]));
  for (const item of plan.elk.assessment) {
    if (!elkAnswers.has(item.id)) problems.push(`ELK assessment item ${item.id} has no answer key entry`);
    else if (!item.options.some((o) => o.id === elkAnswers.get(item.id))) {
      problems.push(`ELK answer key for ${item.id} points at no real option`);
    }
  }
  if (plan.elk.answerKey.length !== plan.elk.assessment.length) {
    problems.push(`ELK answer key has ${plan.elk.answerKey.length} entries for ${plan.elk.assessment.length} items`);
  }

  // Identity and arity first: an answer key pointing at no real option mis-marks homework, which
  // is liability the teacher cannot see. Wording drift is a defect a reader can catch and reword.
  if (problems.length) {
    return { id: 'consistency.structure', label: 'Plan, deck and ELK stay structurally aligned', status: 'fail', detail: problems.slice(0, 6).join('; ') };
  }
  if (drift.length) {
    return { id: 'consistency.drift', label: 'Deck and kit wording matches the plan', status: 'fail', detail: drift.slice(0, 6).join('; ') };
  }
  return {
    id: 'consistency.structure',
    label: 'Plan, deck and ELK stay structurally aligned',
    status: 'pass',
    detail: `Same topic, ${plan.partI.objectives.length} objectives, ${plan.partI.keyTerms.length} key terms present in all three files, complete ELK answer key.`,
  };
}

/* ------------------------------------------------------------------ */
/* Media, claims, appendix                                             */
/* ------------------------------------------------------------------ */

export function checkMedia(plan: LessonPlan): CheckResult {
  const ids = new Set(plan.media.map((m) => m.id));
  const problems: string[] = [];
  for (const m of plan.media) {
    if (!m.license || m.license.trim().length < 2) problems.push(`media ${m.id}: no license`);
    if (!m.author) problems.push(`media ${m.id}: no author`);
    if (!m.sourceUrl) problems.push(`media ${m.id}: no source URL`);
    if (m.longSidePx !== undefined && m.longSidePx < 600) problems.push(`media ${m.id}: only ${m.longSidePx}px on the long side, minimum 600`);
  }
  const referenced = new Set<string>();
  for (const { where, block } of allBlocks(plan)) {
    if (block.kind === 'image') {
      referenced.add(block.mediaId);
      if (!ids.has(block.mediaId)) problems.push(`${where}: image references unknown media "${block.mediaId}"`);
    }
    if (block.kind === 'table' && block.renderAs === 'chart' && !block.chartKind) {
      problems.push(`${where}: table is marked as a chart but chartKind is not set`);
    }
  }
  for (const item of plan.evaluate.items) {
    if (item.stimulus?.mediaId) {
      referenced.add(item.stimulus.mediaId);
      if (!ids.has(item.stimulus.mediaId)) problems.push(`Evaluate item ${item.id}: unknown media "${item.stimulus.mediaId}"`);
    }
  }
  for (const slide of plan.deck.slides) {
    if (slide.mediaId) {
      referenced.add(slide.mediaId);
      if (!ids.has(slide.mediaId)) problems.push(`deck slide ${slide.id}: unknown media "${slide.mediaId}"`);
    }
  }
  const optionalRefs: [string | undefined, string][] = [
    [plan.elk.cover.mediaId, 'ELK cover'],
    [plan.elk.readingPassage.mediaId, 'ELK reading passage'],
    [plan.meta.schoolLogoMediaId, 'school logo'],
    [plan.meta.divisionLogoMediaId, 'division logo'],
  ];
  for (const slide of plan.elk.lessonProper) {
    if (slide.mediaId) optionalRefs.push([slide.mediaId, `ELK section "${slide.heading}"`]);
  }
  for (const [id, where] of optionalRefs) {
    if (!id) continue;
    referenced.add(id);
    if (!ids.has(id)) problems.push(`${where}: unknown media "${id}"`);
  }
  for (const m of plan.media) {
    if (!referenced.has(m.id)) problems.push(`media ${m.id} is defined but never used`);
  }
  return problems.length
    ? { id: 'media.licenses', label: 'Every image is licensed, attributed and sourced', status: 'fail', detail: problems.slice(0, 6).join('; '), where: problems }
    : { id: 'media.licenses', label: 'Every image is licensed, attributed and sourced', status: 'pass', detail: `${plan.media.length} media asset(s), all licensed, all referenced.` };
}

/**
 * No recorded claims means there is no evidentiary basis for the lesson at all: the teacher would
 * have to supply sources for every factual statement in it. That is not a line to strike, so it
 * voids. One unsourced claim is a line to strike, and stays a defect under claims.sourced.
 */
export function checkClaimsPresent(plan: LessonPlan): CheckResult {
  return plan.claims.length
    ? { id: 'claims.present', label: 'The lesson records its factual claims', status: 'pass', detail: `${plan.claims.length} claim(s) recorded.` }
    : {
        id: 'claims.present',
        label: 'The lesson records its factual claims',
        status: 'fail',
        detail: 'No factual claims are recorded, so nothing in the lesson can be traced to a source.',
      };
}

export function checkClaims(plan: LessonPlan): CheckResult {
  const urls = new Set(plan.references.map((r) => r.url));
  const problems = plan.claims.filter((c) => !urls.has(c.sourceUrl)).map((c) => `claim not backed by a listed reference: "${c.text.slice(0, 50)}"`);
  // Zero claims is reported by claims.present, which voids the run.
  return problems.length
    ? { id: 'claims.sourced', label: 'Every factual claim traces to a listed source', status: 'fail', detail: problems.join('; '), where: problems }
    : { id: 'claims.sourced', label: 'Every factual claim traces to a listed source', status: 'pass', detail: `${plan.claims.length} claim(s), all backed by ${plan.references.length} listed references.` };
}

/** One activity sheet per Explore group task, paired by index, not merely counted. */
export function checkActivitySheets(plan: LessonPlan): CheckResult {
  const explore = rowByPart(plan, 'Explore');
  const tasks = (explore?.teacherActivity ?? []).filter((b) => b.kind === 'groupTask') as Extract<
    Block,
    { kind: 'groupTask' }
  >[];
  if (tasks.length === 0) {
    return { id: 'appendix.activitySheets', label: 'One activity sheet per Explore group task', status: 'fail', detail: 'The Explore row has no group tasks, so no activity sheets can be generated.' };
  }
  const problems: string[] = [];
  if (plan.activitySheets.length !== tasks.length) {
    problems.push(`${tasks.length} group task(s) but ${plan.activitySheets.length} activity sheet(s)`);
  }
  const seen = new Set<number>();
  for (const sheet of plan.activitySheets) {
    if (sheet.groupTaskIndex < 0 || sheet.groupTaskIndex >= tasks.length) {
      problems.push(`sheet "${sheet.title}" points at group task ${sheet.groupTaskIndex + 1}, which does not exist`);
      continue;
    }
    if (seen.has(sheet.groupTaskIndex)) problems.push(`two sheets point at group task ${sheet.groupTaskIndex + 1}`);
    seen.add(sheet.groupTaskIndex);
    const task = tasks[sheet.groupTaskIndex];
    if (!norm(sheet.task).startsWith(norm(task.task).slice(0, 40))) {
      problems.push(`sheet "${sheet.title}" does not restate group task ${sheet.groupTaskIndex + 1}`);
    }
  }
  return problems.length
    ? { id: 'appendix.activitySheets', label: 'One activity sheet per Explore group task', status: 'fail', detail: problems.join('; ') }
    : { id: 'appendix.activitySheets', label: 'One activity sheet per Explore group task', status: 'pass', detail: `${plan.activitySheets.length} activity sheets, each paired with its group task by index.` };
}

/* ------------------------------------------------------------------ */
/* Deck                                                                */
/* ------------------------------------------------------------------ */

export function checkDeck(plan: LessonPlan): CheckResult {
  const problems: string[] = [];
  const slides = plan.deck.slides;
  const ids = new Set(slides.map((s) => s.id));
  const agenda = slides.find((s) => s.id === plan.deck.agendaSlideId);

  if (!agenda) problems.push(`agendaSlideId "${plan.deck.agendaSlideId}" matches no slide`);
  else if (agenda.section !== 'agenda') problems.push(`the agenda slide has section "${agenda.section}", expected "agenda"`);

  if (agenda) {
    if (!agenda.agendaLinks?.length) problems.push('the agenda slide has no agendaLinks, so the agenda cannot be clickable');
    for (const link of agenda.agendaLinks ?? []) {
      if (!ids.has(link.targetSlideId)) problems.push(`agenda link "${link.label}" targets "${link.targetSlideId}", which is not a slide`);
    }
  }

  const sectionsSeen = new Set(slides.map((s) => s.section));
  for (const required of ['title', 'objectives', 'mood', 'engage', 'explore', 'explain', 'elaborate', 'evaluate', 'answer', 'extend', 'closing'] as const) {
    if (!sectionsSeen.has(required)) problems.push(`no slide with section "${required}"`);
  }

  for (const s of slides) {
    if (s.bullets.length > 6) problems.push(`slide ${s.id} has ${s.bullets.length} bullets, maximum 6`);
    if (!s.speakerNotes?.trim()) problems.push(`slide ${s.id} has no speaker notes`);
    if (s.id !== plan.deck.agendaSlideId && s.section !== 'title' && !s.showBackToAgenda) {
      problems.push(`slide ${s.id} does not offer a back-to-agenda link`);
    }
  }

  return problems.length
    ? { id: 'deck.structure', label: 'Deck follows the Section 12 sequence', status: 'fail', detail: problems.slice(0, 6).join('; ') }
    : {
        id: 'deck.structure',
        label: 'Deck follows the Section 12 sequence',
        status: 'pass',
        detail: `${slides.length} slides, all required sections present, agenda links resolve, every slide has notes and a way back.`,
      };
}

/** Deck slides trace to Part II rows. */
export function checkDeckTrace(plan: LessonPlan): CheckResult {
  const traced = plan.deck.slides.filter((s) => s.tracesTo);
  const rowsCovered = new Set(traced.map((s) => s.tracesTo));
  const missing = PART_KEYS.filter((p) => !rowsCovered.has(p));
  if (missing.length) {
    return {
      id: 'deck.trace',
      label: 'Deck slides trace to plan rows',
      status: 'warn',
      detail: `No slide traces to: ${missing.join(', ')}. Not every row needs a slide, but the 7E spine should be traceable.`,
    };
  }
  return { id: 'deck.trace', label: 'Deck slides trace to plan rows', status: 'pass', detail: `${traced.length} slides carry an explicit tracesTo pointer covering all eight rows.` };
}

/* ------------------------------------------------------------------ */
/* Policy                                                              */
/* ------------------------------------------------------------------ */

/**
 * Decision ownership. DO 016 s. 2026 par.25(a), re-read from the official PDF on 2026-11-25,
 * page 11 of 22: AI "shall not be used for core instructional decision-making, including defining
 * learning objectives, unpacking competencies, designing learning experiences and instructional
 * strategies (i.e. the ILAW Framework)". Par.23: "fully AI-generated lesson plans shall not be
 * allowed." Par.25(b) permits AI only for rephrasing and organising "after key instructional
 * decisions ... have already been made".
 *
 * `model-drafted-teacher-accepted` is a FAILURE, not a label. Accepting a model's objective still
 * means the model defined it, so the plan cannot be exported until the teacher's own words are in
 * every one of the five records. This check was restored when the prototype scope was withdrawn.
 */
export function checkDecisionOwnership(plan: LessonPlan): CheckResult {
  const d = plan.decisions;
  const entries = [
    ['objectives', d.objectives],
    ['concepts', d.concepts],
    ['strategies', d.strategies],
    ['assessmentForm', d.assessmentForm],
    ['contextualization', d.contextualization],
  ] as const;

  const accepted = entries.filter(([, v]) => v.source === 'model-drafted-teacher-accepted').map(([k]) => k);
  if (accepted.length) {
    return {
      id: 'decisions.teacherOwnership',
      label: "Every instructional decision is the teacher's own",
      status: 'fail',
      detail: `Accepted from a model draft without the teacher's own words: ${accepted.join(', ')}. DO 016 par.25(a) reserves these decisions to the teacher, so the plan cannot be exported until each one carries what the teacher actually decided.`,
      where: [...accepted],
    };
  }

  const thin = entries.filter(([, v]) => v.teacherInput.trim().length < 20).map(([k]) => k);
  if (thin.length) {
    return {
      id: 'decisions.teacherOwnership',
      label: "Every instructional decision is the teacher's own",
      status: 'fail',
      detail: `Too thin to count as a decision: ${thin.join(', ')}. Each needs the teacher's own sentence, not a word.`,
      where: [...thin],
    };
  }

  const drafted = entries.filter(([, v]) => v.source !== 'teacher-authored').map(([k]) => k);
  return {
    id: 'decisions.teacherOwnership',
    label: "Every instructional decision is the teacher's own",
    status: 'pass',
    detail: `All five decisions carry the teacher's own words.${drafted.length ? ` Drafted by the model, then edited by the teacher: ${drafted.join(', ')}.` : ' All five authored by the teacher in the wizard.'}`,
  };
}

/**
 * The Review step, Section 4: every section carries a "Reviewed" checkbox and downloads unlock
 * only when all are checked. This one does block, because it is the demo's teacher-in-the-loop
 * proof and it costs the teacher nothing but a click per section.
 */
export function checkReview(plan: LessonPlan): CheckResult {
  const sections = plan.review.sections;
  const pending = sections.filter((s) => !s.reviewed).map((s) => s.label);
  const present = new Set(sections.map((s) => s.key));
  const required = ['partI', ...PART_KEYS, 'appendix'];
  const missing = required.filter((k) => !present.has(k));
  const problems: string[] = [];
  if (missing.length) problems.push(`not offered for review: ${missing.join(', ')}`);
  if (pending.length) problems.push(`${pending.length} not yet reviewed: ${pending.join(', ')}`);

  if (problems.length) {
    return {
      id: 'review.sections',
      label: 'Every section is marked Reviewed',
      status: 'fail',
      detail: `${problems.join('; ')}. Downloads stay locked until every section is checked.`,
      where: [...missing, ...pending],
    };
  }
  return {
    id: 'review.sections',
    label: 'Every section is marked Reviewed',
    status: 'pass',
    detail: `All ${sections.length} sections reviewed; downloads unlocked.`,
  };
}

/**
 * The declaration being switched off is a policy breach no matter what the teacher does afterwards,
 * so it voids the run. Missing fields are mechanically repairable, so they stay a defect.
 */
export function checkAiDeclarationEnabled(plan: LessonPlan): CheckResult {
  return plan.meta.flags.includeAiDeclaration
    ? { id: 'policy.aiDeclarationEnabled', label: 'Declaration of AI use is switched on', status: 'pass', detail: 'Declaration included.' }
    : {
        id: 'policy.aiDeclarationEnabled',
        label: 'Declaration of AI use is switched on',
        status: 'fail',
        detail: 'The declaration is switched off. A plan drafted with AI and observed without a declaration is an undeclared AI-assisted plan.',
      };
}

export function checkAiDeclaration(plan: LessonPlan): CheckResult {
  if (!plan.meta.flags.includeAiDeclaration) {
    // Reported by policy.aiDeclarationEnabled, which voids the run. Here it is simply not applicable.
    return { id: 'policy.aiDeclaration', label: 'Declaration of AI use is complete', status: 'pass', detail: 'Declaration is switched off; see policy.aiDeclarationEnabled.' };
  }
  const d = plan.meta.aiDeclaration;
  const problems: string[] = [];
  if (!d.tool) problems.push('tool not named');
  if (!d.reason) problems.push('reason not given');
  if (!d.activityDescription) problems.push('activity not described');
  if (!d.purposes.length) problems.push('purposes not listed');
  if (!d.prompts.length) problems.push('prompt log is empty, so "cite how AI was used" cannot be answered');
  return problems.length
    ? { id: 'policy.aiDeclaration', label: 'Declaration of AI use is included', status: 'fail', detail: problems.join('; ') }
    : { id: 'policy.aiDeclaration', label: 'Declaration of AI use is included', status: 'pass', detail: `Prefilled from DO 003 s.2026 p.28, naming ${d.tool}, with ${d.prompts.length} prompt(s) logged.` };
}

/* ------------------------------------------------------------------ */
/* The gate                                                            */
/* ------------------------------------------------------------------ */

/**
 * Gate D runs 3 and 5 both found that every row read as the same five-beat skeleton with the nouns
 * swapped. The prompt now gives each part a different beat sheet; this check measures whether the
 * result actually varies, and warns rather than fails because a teacher may legitimately edit a row
 * down to one line.
 */
export function checkRowShapeVariety(plan: LessonPlan): CheckResult {
  const shapes = plan.partII.map((r) => ({
    part: r.part,
    beats: r.teacherActivity.filter((b) => b.kind === 'para').length,
    kinds: r.teacherActivity
      .filter((b): b is Extract<Block, { kind: 'para' }> => b.kind === 'para')
      .map((b) => b.role ?? 'plain')
      .join(','),
  }));
  const distinctBeats = new Set(shapes.map((s) => s.beats)).size;
  const distinctKinds = new Set(shapes.map((s) => s.kinds)).size;
  const same = shapes.filter(
    (s, i) => shapes.findIndex((o) => o.kinds === s.kinds) !== i,
  );

  if (distinctBeats < 4 || distinctKinds < 6) {
    return {
      id: 'structure.rowShapes',
      label: 'The eight rows are shaped differently',
      status: 'warn',
      detail: `Only ${distinctBeats} distinct line counts and ${distinctKinds} distinct line shapes across 8 rows. Rows that share a shape: ${[...new Set(same.map((s) => s.part))].join(', ') || 'none'}. Vary the beat count per part so the plan does not read as one template.`,
    };
  }
  return {
    id: 'structure.rowShapes',
    label: 'The eight rows are shaped differently',
    status: 'pass',
    detail: `${distinctBeats} distinct line counts and ${distinctKinds} distinct line shapes across ${shapes.length} rows (${shapes.map((s) => s.beats).join('/')}).`,
  };
}

/**
 * Example-domain fit. Structural, not advisory.
 *
 * Section 16's Grade 1 Mother Tongue case taught price comparison, number lines and find-the-error
 * arithmetic inside a lesson about introducing yourself, because worked examples were money-shaped
 * regardless of subject. This fails generation when a subject uses an example it cannot own, so the
 * prompt is no longer the only thing standing between a language lesson and a fare table.
 */
export function checkDomainFit(plan: LessonPlan): CheckResult {
  const domain = domainOf(plan.meta.learningArea);
  const rules = FORBIDDEN[domain];
  const label = 'Examples come from this subject';

  if (!rules.length) {
    return { id: 'content.domainFit', label, status: 'pass', detail: `No domain restriction for ${plan.meta.learningArea}.` };
  }

  const corpus: { where: string; text: string }[] = [];
  for (const row of plan.partII) {
    for (const b of [...row.teacherActivity, ...row.studentActivity]) {
      corpus.push({ where: row.part, text: blockText(b) });
    }
    for (const a of row.annotations) corpus.push({ where: row.part, text: a.body });
  }
  for (const it of plan.evaluate.items) {
    corpus.push({ where: `item ${it.id}`, text: it.stem });
    for (const o of it.options) corpus.push({ where: `item ${it.id}`, text: o.text });
    if (it.stimulus?.text) corpus.push({ where: `item ${it.id} stimulus`, text: it.stimulus.text });
  }
  for (const s of plan.elk.lessonProper) corpus.push({ where: 'ELK lesson proper', text: (s.paragraphs ?? []).join(' ') });
  for (const s of plan.elk.guidedActivity.steps) corpus.push({ where: 'ELK guided activity', text: s });
  for (const it of plan.elk.assessment) corpus.push({ where: 'ELK assessment', text: it.stem });

  const hits: string[] = [];
  for (const rule of rules) {
    const matched = corpus.filter((c) => rule.pattern.test(c.text));
    if (!matched.length) continue;
    // Quote the offending text. Without it a refusal says "number lines" and nobody can tell whether
    // the lesson really used one or the pattern caught something innocent.
    const sample = matched[0].text;
    const m = rule.pattern.exec(sample);
    const at = m ? Math.max(0, (m.index ?? 0) - 45) : 0;
    const quoted = sample.slice(at, at + 110).replace(/\s+/g, ' ').trim();
    const where = [...new Set(matched.map((c) => c.where))];
    hits.push(`${rule.why} (${where.slice(0, 3).join(', ')}) — "${quoted}"`);
  }

  return hits.length
    ? {
        id: 'content.domainFit',
        label,
        status: 'fail',
        detail: `A ${domain} lesson is using examples from another subject: ${hits.join('; ')}. Worked examples, contexts and stimuli must come from ${plan.meta.learningArea} at Grade ${plan.meta.gradeLevel}.`,
      }
    : {
        id: 'content.domainFit',
        label,
        status: 'pass',
        detail: `No out-of-domain example in a ${domain} lesson.`,
      };
}

/**
 * Relevance. A stimulus shown in an Engage stage direction has to be used by something later.
 *
 * The Grade 3 case held up a price list, a row-count chart and number cards, then asked a question
 * about none of them. Every stimulus was in-domain and none was used. This checks that each currency
 * amount and each three-digit-or-longer number introduced in an Engage action is picked up
 * somewhere later in the plan.
 */
export function checkStimulusUse(plan: LessonPlan): CheckResult {
  const label = 'Every stimulus shown in Engage is used later';
  const engage = plan.partII.find((r) => r.part === 'Engage');
  if (!engage) return { id: 'content.stimulusUse', label, status: 'pass', detail: 'No Engage row.' };

  const actionText = engage.teacherActivity
    .filter((b) => b.kind === 'para' && (b as { role?: string }).role === 'action')
    .map((b) => blockText(b))
    .join(' ');
  if (!actionText.trim()) return { id: 'content.stimulusUse', label, status: 'pass', detail: 'No stage direction in Engage.' };

  const amounts = [...actionText.matchAll(/\u20b1\s?([0-9][0-9,]*)/g)].map((m) => m[1].replace(/,/g, ''));
  const bigNumbers = [...actionText.matchAll(/(?<![0-9])([0-9]{3,}(?:,[0-9]{3})*)/g)]
    .map((m) => m[1].replace(/,/g, ''))
    .filter((n) => !amounts.includes(n));
  const stimuli = [...new Set([...amounts, ...bigNumbers])];
  if (!stimuli.length) return { id: 'content.stimulusUse', label, status: 'pass', detail: 'No stimulus figures in Engage.' };

  // Everything after Engage, plus the deck and the home kit, counts as later use.
  const laterParts = plan.partII.filter((r) => r.part !== 'Preliminary Activities' && r.part !== 'Elicit' && r.part !== 'Engage');
  const later = [
    ...laterParts.flatMap((r) => [...r.teacherActivity, ...r.studentActivity]).map((b) => blockText(b)),
    ...plan.evaluate.items.flatMap((i) => [i.stem, ...i.options.map((o) => o.text), i.stimulus?.text ?? '']),
    ...plan.elk.lessonProper.flatMap((s) => s.paragraphs ?? []),
    ...plan.elk.guidedActivity.steps,
    ...plan.elk.whatsMore.items,
    ...plan.elk.reviewWarmups,
  ]
    .join(' ')
    .replace(/,/g, '');

  const unused = stimuli.filter((n) => !later.includes(n));
  return unused.length
    ? {
        id: 'content.stimulusUse',
        label,
        status: 'fail',
        detail: `Shown in Engage and never used again: ${unused.join(', ')}. Either give each a task that works with it, or take it off the table.`,
      }
    : { id: 'content.stimulusUse', label, status: 'pass', detail: `${stimuli.length} stimulus figure(s), every one used later.` };
}

/**
 * Back-reference. A part that says "the price decrease" must have introduced a price decrease earlier.
 *
 * The Grade 3 Explain row referred to "the price decrease" and "the number-line plot" when neither
 * had happened, and a Grade 1 synthesis question named a "fare increase" that never appeared at all.
 */
export function checkBackReferences(plan: LessonPlan): CheckResult {
  const label = 'Back-references point at something real';
  const activityWord = /\b(increase|decrease|plot|check|representation|table|chart|record|list|cards?|bundle|report)\b/i;
  const problems: string[] = [];

  // Part I introduces the topic, standards and key terms, so a reference to "the carbon dioxide
  // record" is grounded there even before any row mentions it.
  const partI = [
    plan.partI.topic,
    plan.partI.contentStandard,
    plan.partI.performanceStandard ?? '',
    plan.partI.learningCompetency,
    ...plan.partI.keyTerms,
    ...plan.partI.objectives.map((o) => o.text),
    ...plan.partI.learningMaterials,
  ]
    .join(' ')
    .toLowerCase();

  // Adjectives and determiners are not content. "the same fare table" failed because "same" had not
  // appeared earlier, which says nothing about whether the fare table exists.
  const STOP = new Set([
    'the', 'a', 'an', 'of', 'in', 'on', 'for', 'and', 'to', 'with', 'at', 'by',
    'same', 'other', 'another', 'next', 'last', 'first', 'second', 'whole', 'entire',
    'above', 'below', 'following', 'previous', 'own', 'their', 'your', 'our', 'its', 'this', 'that',
  ]);

  plan.partII.forEach((row, idx) => {
    // Only the later halves of the lesson refer back. Explore introducing its own material is not a
    // back-reference, and the golden fixture failed on exactly that reading.
    if (idx < 4) return;
    const here = [...row.teacherActivity, ...row.studentActivity].map((b) => blockText(b)).join(' ');
    const earlier =
      partI +
      ' ' +
      plan.partII
        .slice(0, idx)
        .flatMap((r) => [...r.teacherActivity, ...r.studentActivity])
        .map((b) => blockText(b))
        .join(' ')
        .toLowerCase();

    for (const m of here.matchAll(/\bthe ([a-z][a-z-]*(?: [a-z][a-z-]*){0,2})\b/gi)) {
      const phrase = m[1].toLowerCase();
      // Only the HEAD noun counts. "the error check together" is a verb phrase with an adverb on the
      // end, not a reference to a named activity, and matching it refused the Grade 10 Science case.
      const head = phrase.split(/\s+/).pop() ?? '';
      if (!activityWord.test(head)) continue;
      // The HEAD noun is what the phrase is about; modifiers only describe it. "the price decrease"
      // was refused because the lesson called the money "fare" — the decrease existed, the synonym
      // did not, and grounding the reference in vocabulary rather than in the thing is the wrong
      // test. A phrase whose HEAD is missing is different: "the fare increase" in a CSS lesson
      // points at an event that never happened, and that still fails.
      if (!earlier.includes(head)) {
        problems.push(`"the ${phrase}" in ${row.part} but "${head}" never appears earlier`);
      }
    }
  });

  const unique = [...new Set(problems)];
  return unique.length
    ? { id: 'content.backReference', label, status: 'fail', detail: unique.slice(0, 4).join('; ') }
    : { id: 'content.backReference', label, status: 'pass', detail: 'Every activity referred back to was introduced earlier.' };
}

export function validatePlan(plan: LessonPlan, selectedIndicators?: number[]): ValidationReport {
  const results: CheckResult[] = [
    checkPartI(plan),
    checkDomainFit(plan),
    checkStimulusUse(plan),
    checkBackReferences(plan),
    checkMaterialsMatchResources(plan),
    checkObjectives(plan),
    checkIndicatorCoverage(plan, selectedIndicators ?? plan.meta.selectedIndicators),
    checkAnnotationFormat(plan),
    checkQuotations(plan),
    checkQuoteRoles(plan),
    checkAiDeclarationEnabled(plan),
    checkClaimsPresent(plan),
    checkOptionOrdering(plan),
    checkAnswerBalance(plan),
    checkBannedOptions(plan),
    checkStimulusItems(plan),
    checkObjectiveMapping(plan),
    checkRowShapeVariety(plan),
    checkColumnRoles(plan),
    checkElicitQuestion(plan),
    checkStageVocabLeak(plan),
    checkElicitEchoedInEngage(plan),
    checkExploreLearnerOutput(plan),
    checkEngageReplyPairing(plan),
    checkReportDuplication(plan),
    checkExplainBeatOrder(plan),
    checkMotherTongue(plan),
    checkMotherTonguePlacement(plan),
    checkIpConnection(plan),
    checkFeedbackStrategies(plan),
    checkCrossCurricular(plan),
    checkConsistency(plan),
    checkMedia(plan),
    checkClaims(plan),
    checkPlaceholders(plan),
    checkDashes(plan),
    checkActivitySheets(plan),
    checkDeck(plan),
    checkDeckTrace(plan),
    checkReview(plan),
    checkDecisionOwnership(plan),
    checkAiDeclaration(plan),
  ];

  /**
   * Calibration mode. The three content checks are new and were refusing known-good plans, so they
   * can be switched to report-only (EP_SKIP_CONTENT_CHECKS=1) while a calibration set is built.
   * Off by default: production and the export path always run them.
   */
  const CALIBRATING = process.env.EP_SKIP_CONTENT_CHECKS === '1';
  const CONTENT_IDS = ['content.domainFit', 'content.stimulusUse', 'content.backReference'];
  for (const r of results) r.severity = severityOf(r.id);
  const effective = CALIBRATING ? results.filter((r) => !CONTENT_IDS.includes(r.id)) : results;
  const failed = effective.filter((r) => r.status === 'fail').length;
  const warned = results.filter((r) => r.status === 'warn').length;
  return { results, pass: failed === 0, clean: failed === 0 && warned === 0, failed, warned };
}

/**
 * Sort options shortest to longest and fix the answer reference.
 *
 * Because options carry stable ids, the answer survives any re-sort. This is the fix for the
 * 1.0.0 defect where the key was re-derived by matching option text and fell back to the first
 * option when the text had been edited.
 */
export function orderOptions(item: EvalItem): EvalItem {
  const sorted = [...item.options].sort((a, b) => {
    const d = a.text.trim().length - b.text.trim().length;
    return d !== 0 ? d : a.text.localeCompare(b.text);
  });
  const answerStillExists = sorted.some((o) => o.id === item.answerId);
  return { ...item, options: sorted, answerId: answerStillExists ? item.answerId : sorted[0].id };
}

/** Derived: the printed letter for each item's answer. Used by the exporters. */
export function answerLetters(items: EvalItem[]): { id: string; letter: string }[] {
  return items.map((i) => ({ id: i.id, letter: optionLetter(i, i.answerId) }));
}

export const PART_ORDER = PART_KEYS;
