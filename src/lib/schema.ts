/**
 * Easy Planning - the single content contract. Version 1.1.0.
 *
 * One Zod schema sits between the model, the in-app editor, the validators and all three
 * exporters.
 *
 * Format authority: docs/FORMAT_EXTRACTION_REPORT.md, derived from Sample_Lesson_Plan.docx.
 * Policy authority: DO 016 s. 2026 (see docs/POLICY_SOURCES.md).
 *
 * Changes from 1.0.0, all from Gate B (docs/PROGRESS.md):
 *  - group tasks and activity sheets carry an ordered Block[] stimulus, not fixed fields
 *  - options carry a stable id; the answer references the id, so re-sorting cannot lose the key
 *  - deck gains an explicit agenda section, agenda link targets, and a tracesTo row pointer
 *  - a root `inputs` object holds wizard answers that must never print
 *  - decisions record what the teacher actually supplied, not a literal assertion
 *  - rubric and table shapes are cross-field validated
 */
import { z } from 'zod';

/* ------------------------------------------------------------------ */
/* Primitives                                                          */
/* ------------------------------------------------------------------ */

export const RunSchema = z.object({
  text: z.string(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  color: z.string().regex(/^[0-9A-Fa-f]{6}$/).optional(),
  sizePt: z.number().positive().optional(),
});
export type Run = z.infer<typeof RunSchema>;

export interface ParaBlock {
  kind: 'para';
  runs: Run[];
  align?: 'left' | 'center' | 'right' | 'justify';
  list?: 'none' | 'numbered' | 'bullet';
  sizePt?: number;
  bold?: boolean;
  italic?: boolean;
  color?: string;
  spaceAfterPt?: number;
  /**
   * What the paragraph is doing. Required on student blocks so the quotation validator is a
   * structural check rather than a guess: `speech` must be wrapped in double quotation marks,
   * `action` must be wrapped in parentheses. Section 6.4.
   */
  role?: 'speech' | 'action' | 'answer' | 'instruction' | 'heading';
}

export interface ImageBlock {
  kind: 'image';
  mediaId: string;
  widthIn?: number;
}

export interface TableBlock {
  kind: 'table';
  headers: string[];
  rows: string[][];
  widthsIn?: number[];
  headerFill: string;
  headerTextWhite: boolean;
  fontSizePt: number;
  firstColBold: boolean;
  caption?: string;
  /** Section 13 prefers native charts rebuilt from data over screenshots of someone's chart. */
  renderAs?: 'table' | 'chart';
  chartKind?: 'bar' | 'line';
}

export interface RubricCriterion {
  name: string;
  descriptors: string[];
}

export interface RubricBlock {
  kind: 'rubric';
  heading: string;
  levels: number[];
  criteria: RubricCriterion[];
  fontSizePt: number;
}

export interface GroupTaskBlock {
  kind: 'groupTask';
  heading: string;
  task: string;
  /** Ordered stimulus: any mix of paragraphs, images, tables, in the order the group meets them. */
  blocks: Block[];
  guideQuestions: string[];
  minutes?: number;
}

export type Block = ParaBlock | ImageBlock | TableBlock | RubricBlock | GroupTaskBlock;

/* ------------------------------------------------------------------ */
/* Leaf schemas                                                        */
/* ------------------------------------------------------------------ */

export const ParaBlockSchema = z.object({
  kind: z.literal('para'),
  runs: z.array(RunSchema).min(1),
  align: z.enum(['left', 'center', 'right', 'justify']).optional(),
  list: z.enum(['none', 'numbered', 'bullet']).optional(),
  sizePt: z.number().positive().optional(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  color: z.string().regex(/^[0-9A-Fa-f]{6}$/).optional(),
  spaceAfterPt: z.number().min(0).optional(),
  role: z.enum(['speech', 'action', 'answer', 'instruction', 'heading']).optional(),
});

export const ImageBlockSchema = z.object({
  kind: z.literal('image'),
  mediaId: z.string().min(1),
  widthIn: z.number().positive().max(7.7).optional(),
});

/**
 * A native table. Rectangularity and width arity are checked in `superRefine` because a ragged
 * table silently mis-renders in DOCX rather than failing loudly.
 */
export const TableBlockSchema = z
  .object({
    kind: z.literal('table'),
    headers: z.array(z.string()).min(1),
    rows: z.array(z.array(z.string())).min(1),
    widthsIn: z.array(z.number().positive()).optional(),
    headerFill: z.string().regex(/^[0-9A-Fa-f]{6}$/).default('FFF2CC'),
    headerTextWhite: z.boolean().default(false),
    fontSizePt: z.number().min(7).max(11).default(8),
    firstColBold: z.boolean().default(false),
    caption: z.string().optional(),
    renderAs: z.enum(['table', 'chart']).default('table'),
    chartKind: z.enum(['bar', 'line']).optional(),
  })
  .superRefine((t, ctx) => {
    t.rows.forEach((row, i) => {
      if (row.length !== t.headers.length) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `row ${i} has ${row.length} cells but there are ${t.headers.length} headers`,
          path: ['rows', i],
        });
      }
    });
    if (t.widthsIn && t.widthsIn.length !== t.headers.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${t.widthsIn.length} widths for ${t.headers.length} columns`,
        path: ['widthsIn'],
      });
    }
  });

/**
 * A scoring rubric. Section 5.5 wants a real Word table with criteria in rows and levels in
 * columns. The sample uses a bitmap; this is the declared divergence.
 *
 * Level/descriptor parity is enforced here because a short row is the single most likely
 * generation error and it produces blank trailing cells rather than an error.
 */
export const RubricSchema = z
  .object({
    kind: z.literal('rubric'),
    heading: z.string().min(1),
    levels: z.array(z.number().int()).min(3).max(5),
    criteria: z
      .array(z.object({ name: z.string().min(1), descriptors: z.array(z.string().min(1)) }))
      .min(1),
    fontSizePt: z.number().min(7).max(9).default(8),
  })
  .superRefine((r, ctx) => {
    for (let i = 1; i < r.levels.length; i++) {
      if (r.levels[i] <= r.levels[i - 1]) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'levels must be strictly ascending', path: ['levels'] });
        break;
      }
    }
    r.criteria.forEach((c, i) => {
      if (c.descriptors.length !== r.levels.length) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `criterion "${c.name}" has ${c.descriptors.length} descriptors for ${r.levels.length} levels`,
          path: ['criteria', i, 'descriptors'],
        });
      }
    });
  });

/* ------------------------------------------------------------------ */
/* Recursive block union                                               */
/* ------------------------------------------------------------------ */

export const GroupTaskSchema = z.lazy(() =>
  z.object({
    kind: z.literal('groupTask'),
    heading: z.string().min(1),
    task: z.string().min(1),
    blocks: z.array(BlockSchema).min(1),
    guideQuestions: z.array(z.string().min(1)).min(2),
    minutes: z.number().int().min(1).max(120).optional(),
  }),
) as unknown as z.ZodType<GroupTaskBlock>;

/**
 * A plain union, not a discriminated union: `z.discriminatedUnion` cannot accept members that are
 * wrapped by `superRefine` (Table and Rubric both are), because it needs a plain object shape.
 * Validation quality is unaffected; the validators do the semantic work.
 */
export const BlockSchema = z.lazy(() =>
  z.union([ParaBlockSchema, ImageBlockSchema, TableBlockSchema, RubricSchema, GroupTaskSchema]),
) as unknown as z.ZodType<Block>;

/* ------------------------------------------------------------------ */
/* COT indicators and annotations                                      */
/* ------------------------------------------------------------------ */

export const PPST_CODE = /^[1-9][0-9]?\.[0-9]\.[0-9]$/;

/**
 * An annotation. The heading is rendered from these three fields, never stored, so the format
 * validator can assert one canonical pattern across every row.
 *
 * `indicatorNumber` has no hard ceiling tied to nine: Section 10 requires other career-stage
 * sets to load from config, and their numbering is not ours to assume.
 */
export const AnnotationSchema = z.object({
  indicatorNumber: z.number().int().min(1).max(30),
  ppstCode: z.string().regex(PPST_CODE),
  shortName: z.string().min(3),
  body: z.string().min(20),
});

/** The parsed shape, with every default filled in. Use this when constructing a table literal. */
export type TableBlockParsed = z.output<typeof TableBlockSchema>;
export type Annotation = z.infer<typeof AnnotationSchema>;

/* ------------------------------------------------------------------ */
/* The eight Part II rows                                              */
/* ------------------------------------------------------------------ */

export const PART_KEYS = [
  'Preliminary Activities',
  'Elicit',
  'Engage',
  'Explore',
  'Explain',
  'Elaborate',
  'Evaluate',
  'Extend',
] as const;
export const PartKeySchema = z.enum(PART_KEYS);
export type PartKey = z.infer<typeof PartKeySchema>;

export const ILAW_LABELS: Record<PartKey, string> = {
  'Preliminary Activities': 'ILAW: Learning Experience',
  Elicit: 'ILAW: Learning Experience',
  Engage: 'ILAW: Learning Experience',
  Explore: 'ILAW: Learning Experience',
  Explain: 'ILAW: Learning Experience',
  Elaborate: 'ILAW: Learning Experience',
  Evaluate: 'ILAW: Assessing Learning',
  Extend: 'ILAW: Ways Forward',
};

export const RowSchema = z.object({
  part: PartKeySchema,
  teacherActivity: z.array(BlockSchema).min(1),
  studentActivity: z.array(BlockSchema).min(1),
  annotations: z.array(AnnotationSchema).min(1),
});
export type Row = z.infer<typeof RowSchema>;

/**
 * Exactly the eight rows, in the sample's order, each present exactly once. Length alone would
 * let eight copies of "Elicit" through.
 */
export const PartIIArraySchema = z.array(RowSchema).superRefine((rows, ctx) => {
  if (rows.length !== PART_KEYS.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: `expected ${PART_KEYS.length} rows, got ${rows.length}` });
    return;
  }
  PART_KEYS.forEach((key, i) => {
    if (rows[i].part !== key) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `row ${i + 1} should be "${key}", got "${rows[i].part}"`,
        path: [i, 'part'],
      });
    }
  });
});

/* ------------------------------------------------------------------ */
/* Assessment                                                          */
/* ------------------------------------------------------------------ */

/**
 * An option with a stable id. `EvalItem.answerId` points at an id, not at a letter, so
 * re-sorting after a teacher edits one option's text can never lose the key. The printed letter
 * is derived from array position at export time.
 */
export const OptionSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
});
export type Option = z.infer<typeof OptionSchema>;

export const EvalItemSchema = z.object({
  id: z.string().min(1),
  objectiveIndex: z.number().int().min(0),
  stimulusBased: z.boolean(),
  stimulus: z
    .object({
      text: z.string().optional(),
      table: TableBlockSchema.optional(),
      mediaId: z.string().optional(),
    })
    .optional(),
  stem: z.string().min(10),
  options: z.array(OptionSchema).min(3).max(4),
  answerId: z.string().min(1),
});
export type EvalItem = z.infer<typeof EvalItemSchema>;

/* ------------------------------------------------------------------ */
/* Media and references                                                */
/* ------------------------------------------------------------------ */

/**
 * A media asset. Section 13 rejects any asset without a license, so `license` and `author` are
 * required.
 *
 * `url` is the fetch/embed address. `sourceUrl` is the human-facing citation that prints under
 * the image at 7 pt. They differ: the sample's mood chart prints a download-page link, not the
 * image file.
 */
export const MediaItemSchema = z.object({
  id: z.string().min(1),
  url: z.string().url(),
  author: z.string().min(1),
  license: z.string().min(2),
  licenseUrl: z.string().url().optional(),
  sourceUrl: z.string().url(),
  altText: z.string().min(5),
  caption: z.string().optional(),
  longSidePx: z.number().int().positive().optional(),
});
export type MediaItem = z.infer<typeof MediaItemSchema>;

export const ReferenceSchema = z.object({
  title: z.string().min(1),
  publisher: z.string().min(1),
  url: z.string().url(),
  accessed: z.string().min(4),
});
export type Reference = z.infer<typeof ReferenceSchema>;

/* ------------------------------------------------------------------ */
/* Activity sheets                                                     */
/* ------------------------------------------------------------------ */

export const ActivitySheetSchema = z.object({
  /** Which Explore group task this sheet belongs to, so sheet and task cannot drift apart. */
  groupTaskIndex: z.number().int().min(0),
  groupName: z.string().min(1),
  title: z.string().min(1),
  /**
   * The group task's text, verbatim. The sheet is paired to the task by `groupTaskIndex`, so this
   * constraint must be the group task's constraint, not a stricter one: `.min(10)` here made a
   * legitimate 8-character Grade 1 question ("Sin-o ka") unassemblable while the same string was
   * accepted as a `GroupTaskBlock`. A contract that refuses its own accepted input is the defect.
   */
  task: z.string().min(1),
  /** Same ordered stimulus as the group task, so the sheet prints the table, not a sentence. */
  blocks: z.array(BlockSchema).default([]),
  /** Copies `groupTasks[].guideQuestions` verbatim; same reasoning as `task` above. */
  guideQuestions: z.array(z.string().min(1)).min(2),
  answerLineCount: z.number().int().min(3).max(25),
});
export type ActivitySheet = z.infer<typeof ActivitySheetSchema>;

/* ------------------------------------------------------------------ */
/* Slide deck (Section 12)                                             */
/* ------------------------------------------------------------------ */

export const DeckSectionSchema = z.enum([
  'title',
  'objectives',
  'agenda',
  'mood',
  'recap',
  'engage',
  'explore',
  'explain',
  'elaborate',
  'evaluate',
  'answer',
  'extend',
  'closing',
]);

export const AgendaLinkSchema = z.object({
  label: z.string().min(1),
  targetSlideId: z.string().min(1),
});

export const DeckSlideSchema = z.object({
  id: z.string().min(1),
  section: DeckSectionSchema,
  title: z.string().min(1),
  bullets: z.array(z.string()).max(6).default([]),
  /** Agenda slides only: what each item jumps to. pptxgenjs needs a slide index per link. */
  agendaLinks: z.array(AgendaLinkSchema).optional(),
  mediaId: z.string().optional(),
  tableBlock: TableBlockSchema.optional(),
  speakerNotes: z.string().min(1),
  videoUrl: z.string().url().optional(),
  groupIndex: z.number().int().min(0).optional(),
  /** Which Part II row this slide summarises, so the Section 9 trace check is computable. */
  tracesTo: PartKeySchema.optional(),
  showBackToAgenda: z.boolean().default(true),
});
export type DeckSlide = z.infer<typeof DeckSlideSchema>;

export const DeckSchema = z.object({
  slides: z.array(DeckSlideSchema).min(12).max(20),
  agendaSlideId: z.string().min(1),
});

/* ------------------------------------------------------------------ */
/* Emergency Learning Kit (Section 11)                                 */
/* ------------------------------------------------------------------ */

export const ElkSchema = z.object({
  cover: z.object({
    subjectGrade: z.string().min(1),
    term: z.string().min(1),
    topicLines: z.array(z.string().min(1)).min(1).max(3),
    programBadge: z.string().optional(),
    mediaId: z.string().optional(),
  }),
  guideForFacilitators: z.array(z.string().min(10)).min(5).max(8),
  guideInMotherTongue: z.array(z.string().min(5)).default([]),
  whatINeedToKnow: z.array(z.string().min(5)).length(3),
  ksaTable: z.object({
    knowledge: z.array(z.string().min(5)).min(1),
    skill: z.array(z.string().min(5)).min(1),
    attitude: z.array(z.string().min(5)).min(1),
  }),
  reviewWarmups: z.array(z.string().min(5)).min(3).max(5),
  lessonProper: z
    .array(
      z.object({
        heading: z.string().min(1),
        paragraphs: z.array(z.string().min(10)).min(1),
        codeBlock: z.string().optional(),
        tableBlock: TableBlockSchema.optional(),
        mediaId: z.string().optional(),
      }),
    )
    .min(1),
  readingPassage: z.object({
    title: z.string().min(1),
    paragraphs: z.array(z.string().min(10)).min(1),
    mediaId: z.string().optional(),
  }),
  guidedActivity: z.object({
    title: z.string().min(1),
    steps: z.array(z.string().min(5)).min(3),
    answerLineCount: z.number().int().min(3).max(30),
  }),
  whatsMore: z.object({ title: z.string().min(1), items: z.array(z.string().min(5)).min(3) }),
  assessment: z.array(EvalItemSchema).min(3).max(10),
  answerKey: z.array(z.object({ id: z.string().min(1), answerId: z.string().min(1) })),
  /** Learner-facing sources. Not the same list as the teacher's curriculum references. */
  references: z.array(ReferenceSchema).min(1),
});

/* ------------------------------------------------------------------ */
/* Meta, inputs, decisions, provenance                                 */
/* ------------------------------------------------------------------ */

export const TermSchema = z.enum(['1st term', '2nd term', '3rd term']);

/** Everything in `meta` prints on the page. Nothing that must stay private belongs here. */
export const MetaSchema = z.object({
  schoolName: z.string().min(1),
  division: z.string().min(1),
  region: z.string().optional(),
  schoolLogoMediaId: z.string().optional(),
  divisionLogoMediaId: z.string().optional(),
  teacherName: z.string().min(1),
  teacherPosition: z.string().min(1),
  reviewerName: z.string().min(1),
  reviewerPosition: z.string().min(1),
  observerName: z.string().min(1),
  observerPosition: z.string().min(1),
  gradeLevel: z.string().min(1),
  section: z.string().optional(),
  learningArea: z.string().min(1),
  term: TermSchema,
  week: z.number().int().min(1).max(60).optional(),
  day: z.number().int().min(1).max(5).optional(),
  date: z.string().min(4),
  time: z.string().min(4),
  durationMinutes: z.number().int().min(15).max(240),
  schoolYear: z.string().default('2026-2027'),
  /**
   * The COT indicators this lesson set out to demonstrate. Section 10 has the teacher SELECT a
   * subset, so coverage is measured against this list rather than against every indicator in the
   * config. Absent means the default set, which is what the golden fixture uses.
   */
  selectedIndicators: z.array(z.number().int().min(1).max(30)).optional(),
  motherTongue: z.string().default('Hiligaynon'),
  flags: z.object({
    includePerformanceStandard: z.boolean().default(false),
    showIlawLabels: z.boolean().default(false),
    includeAiDeclaration: z.boolean().default(true),
    includeImages: z.boolean().default(true),
    includeRubrics: z.boolean().default(true),
    includeCharts: z.boolean().default(true),
    includeVideoLinks: z.boolean().default(true),
    lowInkMode: z.boolean().default(false),
  }),
  aiDeclaration: z.object({
    tool: z.string().min(1),
    reason: z.string().min(1),
    activityDescription: z.string().min(1),
    purposes: z.array(z.string().min(1)).min(1),
    prompts: z.array(z.string()).default([]),
  }),
});

/**
 * Wizard answers that condition generation and must NEVER be rendered by an exporter.
 *
 * Kept separate from `meta` for that reason: everything in `meta` prints, so a field there is
 * one exporter mistake away from appearing on a learner's page. `availableResources` is also
 * checkable, which is the point: a plan must not list a projector the teacher does not have.
 */
export const InputsSchema = z.object({
  learnerLevel: z
    .enum(['Beginning', 'Developing', 'Approaching Proficiency', 'Proficient', 'Advanced'])
    .optional(),
  classSize: z.number().int().min(1).max(80).optional(),
  learnerNeeds: z
    .object({
      indigenousLearners: z.boolean().default(false),
      learnersWithDisabilities: z.boolean().default(false),
      emergingLiteracy: z.boolean().default(false),
      emergingNumeracy: z.boolean().default(false),
      multilingual: z.boolean().default(false),
    })
    .default({}),
  availableResources: z
    .object({
      projector: z.boolean().default(false),
      internet: z.boolean().default(false),
      printing: z.boolean().default(true),
      reliableElectricity: z.boolean().default(true),
    })
    .default({}),
  contextNotes: z.string().optional(),
  /** Reference to the teacher's uploaded past plan, used to match their voice. Never printed. */
  voiceSampleRef: z.string().optional(),
});
export type Inputs = z.infer<typeof InputsSchema>;

/**
 /**
  * The five instructional decisions that DO 016 s. 2026 paragraph 25(a) reserves to the teacher.
 *
 * VERIFIED against the official PDF on 2026-11-25, page 11 of 22, paragraph 25, sub-item (a):
 * "AI tools shall not be used for core instructional decision-making, including defining learning
 * objectives, unpacking competencies, designing learning experiences and instructional strategies
 * (i.e. the ILAW Framework), and/or making critical judgments in response to learner needs."
 * Sub-item (b) permits AI only for "rephrasing, organizing, or refining text" once those decisions
 * "have already been made", and additionally requires consultation with co-teachers and
 * instructional leaders. Paragraph 23: "fully AI-generated lesson plans shall not be allowed."
 *
 * So `source` records where the decision came from, and `model-drafted-teacher-accepted` is a
 * FAILURE, not a label: accepting a model's objective still means the model defined it. The
 * validator `decisions.teacherOwnership` refuses it, and the wizard has no path that can produce
 * it. Production scope, restored after the prototype revert was withdrawn.
 */
export const DecisionSourceSchema = z.enum([
  'teacher-authored',
  'model-drafted-teacher-edited',
  'model-drafted-teacher-accepted',
]);

export const DecisionRecordSchema = z.object({
  source: DecisionSourceSchema,
  /** What the teacher actually typed. Twenty characters, so "ok" cannot stand in for a decision. */
  teacherInput: z.string().min(20),
  /** What ended up in the plan. */
  finalText: z.string().min(1),
  editedAt: z.string().optional(),
});

export const DecisionsSchema = z.object({
  objectives: DecisionRecordSchema,
  concepts: DecisionRecordSchema,
  strategies: DecisionRecordSchema,
  assessmentForm: DecisionRecordSchema,
  contextualization: DecisionRecordSchema,
  lockedAt: z.string().optional(),
});

/**
 * The Review step, Section 4 of the brief: every section carries a "Reviewed" checkbox and
 * downloads unlock only when all are checked. Each key is a section the teacher must have opened.
 */
export const REVIEW_SECTION_KEYS = [
  'partI',
  'Preliminary Activities',
  'Elicit',
  'Engage',
  'Explore',
  'Explain',
  'Elaborate',
  'Evaluate',
  'Extend',
  'appendix',
] as const;

export const ReviewItemSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  reviewed: z.boolean().default(false),
  reviewedAt: z.string().optional(),
});

export const ReviewSchema = z.object({
  sections: z.array(ReviewItemSchema).min(1),
});
export type Review = z.infer<typeof ReviewSchema>;

export const LanguageEvidenceSchema = z.object({
  motherTongueLines: z
    .array(
      z.object({
        text: z.string().min(2),
        gloss: z.string().min(2),
        row: PartKeySchema,
        verified: z.boolean().default(false),
        source: z.string().optional(),
      }),
    )
    .min(1),
  ipConnection: z
    .object({
      text: z.string().min(20),
      sourceRef: z.string().min(3),
      row: PartKeySchema,
      respectsCommunity: z.boolean().default(true),
    })
    .optional(),
  feedbackStrategies: z.array(z.object({ text: z.string().min(10), row: PartKeySchema })).min(2),
  crossCurricular: z
    .array(z.object({ area: z.string().min(2), text: z.string().min(10), row: PartKeySchema }))
    .min(1),
});

export const ClaimSchema = z.object({
  text: z.string().min(8),
  sourceUrl: z.string().url(),
  row: PartKeySchema.optional(),
});

export const PartISchema = z.object({
  topic: z.string().min(1),
  contentStandard: z.string().min(10),
  contentStandardStatus: z.enum(['official', 'drafted']).default('official'),
  performanceStandard: z.string().optional(),
  learningCompetency: z.string().min(5),
  competencyCode: z.string().optional(),
  /** The key terms the lesson installs. Section 9 requires them to match across the three files. */
  keyTerms: z.array(z.string().min(2)).min(1),
  objectives: z
    .array(
      z.object({
        domain: z.enum(['K', 'S', 'A']),
        text: z.string().min(10),
        alignedToCompetency: z.boolean().default(true),
      }),
    )
    .length(3),
  learningMaterials: z.array(z.string().min(1)).min(1),
  learningResources: z.array(ReferenceSchema).min(1),
});

/* ------------------------------------------------------------------ */
/* Root                                                                */
/* ------------------------------------------------------------------ */

export const LessonPlanSchema = z.object({
  schemaVersion: z.literal('1.2.0'),
  meta: MetaSchema,
  inputs: InputsSchema,
  partI: PartISchema,
  partII: PartIIArraySchema,
  language: LanguageEvidenceSchema,
  claims: z.array(ClaimSchema).default([]),
  evaluate: z.object({
    instruction: z.string().min(10),
    items: z.array(EvalItemSchema).min(5).max(10),
  }),
  activitySheets: z.array(ActivitySheetSchema).min(1),
  media: z.array(MediaItemSchema).default([]),
  references: z.array(ReferenceSchema).min(1),
  decisions: DecisionsSchema,
  review: ReviewSchema,
  elk: ElkSchema,
  deck: DeckSchema,
  provenance: z.object({
    generatedAt: z.string().min(10),
    model: z.string().min(1),
    pipelineVersion: z.string().min(1),
  }),
});

export type LessonPlan = z.infer<typeof LessonPlanSchema>;

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

export function blockText(b: Block): string {
  switch (b.kind) {
    case 'para':
      return b.runs.map((r) => r.text).join('');
    case 'image':
      return '';
    case 'table':
      return [b.headers.join(' | '), ...b.rows.map((r) => r.join(' | '))].join('\n');
    case 'rubric':
      return [b.heading, ...b.criteria.map((c) => `${c.name}: ${c.descriptors.join(' / ')}`)].join('\n');
    case 'groupTask':
      return [
        b.heading,
        b.task,
        ...b.blocks.map(blockText).filter(Boolean),
        ...b.guideQuestions.map((q, i) => `${i + 1}. ${q}`),
      ]
        .filter(Boolean)
        .join('\n');
  }
}

export function blocksText(blocks: Block[]): string[] {
  return blocks.map(blockText).filter((t) => t.length > 0);
}

/** The canonical annotation heading. Single source of truth for the format. */
export function annotationHeading(a: Annotation): string {
  return `Indicator ${a.indicatorNumber} (PPST ${a.ppstCode}) ${a.shortName}:`;
}

/** The printed letter of an option, derived from position. `A`, `B`, `C`, `D`. */
export function optionLetter(item: EvalItem, optionId: string): string {
  const i = item.options.findIndex((o) => o.id === optionId);
  return i < 0 ? '?' : 'ABCD'[i];
}

/** The option object the answer points at. */
export function answerOption(item: EvalItem): Option | undefined {
  return item.options.find((o) => o.id === item.answerId);
}

/** Render the DO 003 p.28 teacher declaration with this plan's values substituted. */
export function renderAiDeclaration(plan: LessonPlan): string {
  const d = plan.meta.aiDeclaration;
  const purposes = d.purposes.join(', ');
  // A prompt may already end with a period; strip trailing punctuation before joining so the
  // official template's final period does not double up.
  const prompts = d.prompts.map((p) => p.trim().replace(/[.;,\s]+$/, '')).join('; ');
  return [
    `Consistent with the policy guidelines on the use of AI in basic education, I, ${plan.meta.teacherName}, hereby declare that I have used AI tools to assist in ${d.reason}.`,
    `I used ${d.tool} to help in ${d.activityDescription} for the purposes of ${purposes}. The prompt used were ${prompts || 'recorded in the attached AI use log'}.`,
    'I confirm that I have reviewed, edited, and understood all the content completed. I used AI tools only to support my work and not to replace my own thinking, agency, or output. I take full accountability for the final output submitted.',
    'I affirm that the use of AI tools was intended solely to enhance the quality of the declared output. All outputs have been reviewed, adapted, edited, and validated using my professional expertise and agency to ensure accuracy, appropriateness, and alignment with Data Privacy Act of 2012.',
    'Likewise, I affirm that no confidential information or sensitive institutional information data was shared with the AI platform/app identified above in the process.',
  ].join('\n\n');
}
