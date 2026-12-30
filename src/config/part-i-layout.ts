/**
 * Frozen Part I geometry, measured from Sample_Lesson_Plan.docx.
 * See docs/FORMAT_EXTRACTION_REPORT.md section 2.
 *
 * The exporter builds from these constants and the DOCX format check reads back against them, so
 * the layout is asserted in one place instead of living implicitly in exporter code.
 */

/** Nine column widths in inches. Sum = 7.250. */
export const PART_I_GRID_IN = [1.567, 0.556, 0.292, 0.262, 0.507, 0.566, 1.252, 1.124, 1.124] as const;

/** Table width in inches, wider than the 6.27 in text area, centred per Section 5.1. */
export const PART_I_WIDTH_IN = 7.25;

/** Four column widths in inches. Sum = 7.723. */
export const PART_II_GRID_IN = [0.983, 3.326, 1.812, 1.602] as const;

export const PART_II_WIDTH_IN = 7.724;

export const TWIPS_PER_INCH = 1440;
export const EMU_PER_INCH = 914400;

export function toTwips(inches: number): number {
  return Math.round(inches * TWIPS_PER_INCH);
}

export function colTwips(grid: readonly number[], from: number, count = 1): number {
  let sum = 0;
  for (let i = from; i < from + count; i++) sum += grid[i] ?? 0;
  return toTwips(sum);
}

/** A single Part I row: which label sits in which column group, and which value fills the rest. */
export interface PartIRowSpec {
  label: string;
  /** 1-based column where the label starts. */
  labelCol: number;
  labelSpan: number;
  valueCol: number;
  valueSpan: number;
  /** Which field supplies the value. */
  field:
    | 'date'
    | 'time'
    | 'term'
    | 'gradeLevel'
    | 'topic'
    | 'contentStandard'
    | 'performanceStandard'
    | 'learningCompetency'
    | 'objectives'
    | 'learningMaterials'
    | 'learningResources';
  /** Row 1 of the sample puts four label/value pairs across the row instead of one. */
  multi?: { label: string; labelCol: number; labelSpan: number; valueCol: number; valueSpan: number; field: 'date' | 'time' | 'term' }[];
}

/**
 * The Part I rows, in order. Row 0 is the Date / Time / Quarter strip. Row 1 is the merged
 * "Part I" banner. Row 2 is Grade Level and Topic. Rows 3+ are label/value pairs.
 */
export const PART_I_STRIP: NonNullable<PartIRowSpec['multi']> = [
  { label: 'Date', labelCol: 0, labelSpan: 1, valueCol: 1, valueSpan: 3, field: 'date' },
  { label: 'Time', labelCol: 4, labelSpan: 1, valueCol: 5, valueSpan: 2, field: 'time' },
  { label: 'Quarter:', labelCol: 7, labelSpan: 1, valueCol: 8, valueSpan: 1, field: 'term' },
];

export const PART_I_TOP: PartIRowSpec[] = [
  { label: 'Grade Level', labelCol: 0, labelSpan: 2, valueCol: 2, valueSpan: 3, field: 'gradeLevel' },
  { label: 'Topic', labelCol: 5, labelSpan: 1, valueCol: 6, valueSpan: 3, field: 'topic' },
];

/**
 * The label/value rows. When the Performance Standard toggle is on, `performanceStandard`
 * is inserted directly below `contentStandard` with identical styling.
 */
export const PART_I_LABEL_ROWS: PartIRowSpec[] = [
  { label: 'Content Standard', labelCol: 0, labelSpan: 3, valueCol: 3, valueSpan: 6, field: 'contentStandard' },
  { label: 'Performance Standard', labelCol: 0, labelSpan: 3, valueCol: 3, valueSpan: 6, field: 'performanceStandard' },
  { label: 'Learning Competency', labelCol: 0, labelSpan: 3, valueCol: 3, valueSpan: 6, field: 'learningCompetency' },
  { label: 'Learning Objectives', labelCol: 0, labelSpan: 3, valueCol: 3, valueSpan: 6, field: 'objectives' },
  { label: 'Learning Materials', labelCol: 0, labelSpan: 3, valueCol: 3, valueSpan: 6, field: 'learningMaterials' },
  { label: 'Learning Resources', labelCol: 0, labelSpan: 3, valueCol: 3, valueSpan: 6, field: 'learningResources' },
];

/** Wordering that must match the sample exactly, asserted by the format check. */
export const PART_I_LABELS = {
  banner: 'Part I',
  quarter: 'Quarter:',
  gradeLevel: 'Grade Level',
  topic: 'Topic',
  contentStandard: 'Content Standard',
  performanceStandard: 'Performance Standard',
  learningCompetency: 'Learning Competency',
  learningObjectives: 'Learning Objectives',
  learningMaterials: 'Learning Materials',
  learningResources: 'Learning Resources',
} as const;

export const PART_II_LABELS = {
  banner: 'Part II',
  headers: ["Parts", "Teacher\u2019s activity", "Student\u2019s activity", "Annotation"],
} as const;

/** Measured colours. */
export const COLORS = {
  labelFill: 'E7E6E6',
  annotationRed: 'EE0000',
  groupBlue: '2F5496',
  rubricHeaderFill: 'FFF2CC',
  elkHeading1: '17365D',
  elkHeading2: '1F4E79',
  elkTableHeader: '1F4E79',
} as const;

/** Measured type sizes in points. */
export const TYPE = {
  body: 11,
  topicValue: 11,
  annotation: 10,
  url: 7,
  rubric: 8,
  signature: 11,
} as const;
