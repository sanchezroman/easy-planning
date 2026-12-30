/**
 * DOCX exporter for the lesson plan.
 *
 * Format authority: docs/FORMAT_EXTRACTION_REPORT.md. Every measurement here traces to the sample
 * or to a numbered disagreement resolution (D1 to D14).
 *
 * Deliberate divergences from the sample, all documented:
 *  - D1: the rubric is a real table, header row fully FFF2CC (the sample uses a bitmap, and only
 *        its top-left cell is tinted)
 *  - D2: annotation headings use one canonical form at 10 pt (the sample uses eight forms, three
 *        sizes and two colours)
 *  - D6: the signature block is kept together, so it cannot orphan onto its own page
 *  - D9: indicators 7 and 9 are annotated, which the sample never does
 *  - D12: every image source URL is 7 pt
 */
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  AlignmentType,
  BorderStyle,
  ShadingType,
  TableLayoutType,
  ImageRun,
  VerticalAlign,
  convertInchesToTwip,
} from 'docx';
import {
  LessonPlan,
  Block,
  Row,
  annotationHeading,
  renderAiDeclaration,
  EvalItem,
  optionLetter,
} from '../lib/schema';
import {
  PART_I_GRID_IN,
  PART_II_GRID_IN,
  PART_I_STRIP,
  PART_I_TOP,
  PART_I_LABEL_ROWS,
  PART_I_LABELS,
  PART_II_LABELS,
  COLORS,
  TYPE,
  toTwips,
  colTwips,
} from '../config/part-i-layout';
import { ResolvedMedia } from './media';

const FONT = 'Arial';
const PAGE_W = 11906; // A4 in twips
const PAGE_H = 16838;
const MARGIN = {
  top: convertInchesToTwip(0.8),
  bottom: convertInchesToTwip(1.0),
  left: convertInchesToTwip(1.0),
  right: convertInchesToTwip(1.0),
};

type Child = Paragraph | Table;

const thin = { style: BorderStyle.SINGLE, size: 4, color: '000000' } as const;
const cellBorders = { top: thin, bottom: thin, left: thin, right: thin };
const tableBorders = { ...cellBorders, insideHorizontal: thin, insideVertical: thin };

function run(text: string, opts: { bold?: boolean; italic?: boolean; size?: number; color?: string } = {}): TextRun {
  return new TextRun({
    text,
    font: FONT,
    bold: opts.bold,
    italics: opts.italic,
    size: (opts.size ?? TYPE.body) * 2,
    color: opts.color,
  });
}

function para(
  runs: TextRun[],
  opts: {
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    after?: number;
    before?: number;
    keepNext?: boolean;
    keepLines?: boolean;
    indentLeft?: number;
  } = {},
): Paragraph {
  return new Paragraph({
    children: runs,
    alignment: opts.align,
    spacing: { after: opts.after ?? 0, before: opts.before ?? 0 },
    keepNext: opts.keepNext,
    keepLines: opts.keepLines,
    indent: opts.indentLeft ? { left: opts.indentLeft } : undefined,
  });
}

/* ------------------------------------------------------------------ */
/* Images                                                              */
/* ------------------------------------------------------------------ */

/** Pixels at 96 dpi, preserving aspect ratio. Falls back to 4:3 when dimensions are unknown. */
function imageDims(m: ResolvedMedia, widthIn: number): { width: number; height: number } {
  const width = Math.round(widthIn * 96);
  const ratio = m.widthPx && m.heightPx ? m.heightPx / m.widthPx : 0.75;
  return { width, height: Math.round(width * ratio) };
}

function imageParagraphs(b: Extract<Block, { kind: 'image' }>, plan: LessonPlan, media: Map<string, ResolvedMedia>): Child[] {
  const item = plan.media.find((m) => m.id === b.mediaId);
  const resolved = media.get(b.mediaId);
  const widthIn = b.widthIn ?? 2.6;

  if (!resolved?.data) {
    // Section 3: a failed image becomes a styled placeholder with its caption, never a broken element.
    return [
      new Paragraph({
        children: [run(`[Image unavailable: ${item?.altText ?? b.mediaId}]`, { italic: true, size: 9 })],
        spacing: { after: 0 },
      }),
      new Paragraph({
        children: [run(item?.sourceUrl ?? '', { size: TYPE.url })],
        spacing: { after: 4 },
      }),
    ];
  }

  const dims = imageDims(resolved, widthIn);
  return [
    new Paragraph({
      children: [
        new ImageRun({
          data: resolved.data,
          transformation: { width: dims.width, height: dims.height },
          type: resolved.ext === '.jpg' || resolved.ext === '.jpeg' ? 'jpg' : 'png',
        }),
      ],
      spacing: { before: 60, after: 20 },
    }),
    // D12: the source URL sits directly beneath the image at 7 pt.
    new Paragraph({
      children: [run(item?.sourceUrl ?? '', { size: TYPE.url })],
      spacing: { after: 60 },
    }),
  ];
}

/* ------------------------------------------------------------------ */
/* Blocks                                                              */
/* ------------------------------------------------------------------ */

/**
 * A nested table cannot be wider than the cell that holds it. The teacher column is 3.326 in
 * minus cell margins, about 3.2 in usable, so a table declared at 3.8 in would clip its last
 * column. Scale proportionally instead of clipping.
 */
function fitWidths(widthsIn: number[], maxIn: number): number[] {
  const total = widthsIn.reduce((a, c) => a + c, 0);
  if (total <= maxIn) return widthsIn;
  const k = maxIn / total;
  return widthsIn.map((w) => Math.max(0.3, w * k));
}

function blocksToDocx(blocks: Block[], plan: LessonPlan, media: Map<string, ResolvedMedia>, maxWidthIn: number): Child[] {
  const out: Child[] = [];
  for (const b of blocks) out.push(...blockToDocx(b, plan, media, maxWidthIn));
  return out;
}

function blockToDocx(b: Block, plan: LessonPlan, media: Map<string, ResolvedMedia>, maxWidthIn: number): Child[] {
  switch (b.kind) {
    case 'para': {
      const runs = b.runs.map((r) =>
        run(r.text, {
          bold: r.bold ?? b.bold,
          italic: r.italic ?? b.italic,
          size: r.sizePt ?? b.sizePt,
          color: r.color ?? b.color,
        }),
      );
      const align =
        b.align === 'center'
          ? AlignmentType.CENTER
          : b.align === 'right'
            ? AlignmentType.RIGHT
            : b.align === 'justify'
              ? AlignmentType.JUSTIFIED
              : undefined;
      const indentLeft = b.list === 'numbered' || b.list === 'bullet' ? convertInchesToTwip(0.18) : undefined;
      return [para(runs, { align, after: b.spaceAfterPt ?? 0, indentLeft })];
    }

    case 'image':
      return imageParagraphs(b, plan, media);

    case 'table':
      return [tableBlock(b, maxWidthIn)];

    case 'rubric':
      // Section 5.5 keeps a standalone heading line above the rubric table, as the sample does.
      return [
        para([run(b.heading, { bold: true })], { before: 100, after: 40, keepNext: true }),
        rubricTable(b, maxWidthIn),
      ];

    case 'groupTask': {
      const out: Child[] = [
        // Section 5.1 and D13: group headings are bold blue 2F5496, 11 pt.
        para([run(b.heading, { bold: true, color: COLORS.groupBlue })], { before: 120, after: 40, keepNext: true }),
      ];
      for (const inner of b.blocks) out.push(...blockToDocx(inner, plan, media, maxWidthIn));
      out.push(para([run('Guide questions:', { bold: true })], { before: 60, after: 20, keepNext: true }));
      b.guideQuestions.forEach((q, i) => {
        out.push(para([run(`${i + 1}. ${q}`)], { indentLeft: convertInchesToTwip(0.18) }));
      });
      return out;
    }
  }
}

function tableBlock(b: Extract<Block, { kind: 'table' }>, maxWidthIn: number): Table {
  const declared = b.widthsIn ?? b.headers.map(() => maxWidthIn / b.headers.length);
  const fitted = fitWidths(declared, maxWidthIn);
  const widths = fitted.map(toTwips);
  const headerFill = b.headerFill;
  return new Table({
    width: { size: widths.reduce((a, c) => a + c, 0), type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    borders: tableBorders,
    rows: [
      new TableRow({
        tableHeader: true,
        children: b.headers.map(
          (h, i) =>
            new TableCell({
              width: { size: widths[i], type: WidthType.DXA },
              shading: { type: ShadingType.CLEAR, fill: headerFill, color: 'auto' },
              borders: cellBorders,
              margins: { top: 40, bottom: 40, left: 60, right: 60 },
              children: [
                para([run(h, { bold: true, size: b.fontSizePt, color: b.headerTextWhite ? 'FFFFFF' : undefined })], {
                  align: AlignmentType.CENTER,
                }),
              ],
            }),
        ),
      }),
      ...b.rows.map(
        (row) =>
          new TableRow({
            children: row.map(
              (c, i) =>
                new TableCell({
                  width: { size: widths[i], type: WidthType.DXA },
                  borders: cellBorders,
                  margins: { top: 40, bottom: 40, left: 60, right: 60 },
                  children: [para([run(c, { size: b.fontSizePt, bold: b.firstColBold && i === 0 })])],
                }),
            ),
          }),
      ),
    ],
  });
}

/**
 * D1: a real rubric table, criteria in rows and levels in columns, header row fully FFF2CC.
 * Section 5.5 and 5.1 put rubric text at 7 to 8 pt.
 */
function rubricTable(b: Extract<Block, { kind: 'rubric' }>, maxWidthIn: number): Table {
  // Criteria column kept narrow and level columns given the rest, so words do not break inside
  // themselves. Gate C finding 3.
  const declared = [0.95, ...b.levels.map(() => 0.56)];
  const widths = fitWidths(declared, maxWidthIn).map(toTwips);
  const total = widths.reduce((a, c) => a + c, 0);
  return new Table({
    width: { size: total, type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    borders: tableBorders,
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          new TableCell({
            width: { size: widths[0], type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, fill: COLORS.rubricHeaderFill, color: 'auto' },
            borders: cellBorders,
            margins: { top: 30, bottom: 30, left: 50, right: 50 },
            children: [para([run('Criteria', { bold: true, size: b.fontSizePt })])],
          }),
          ...b.levels.map(
            (lvl, i) =>
              new TableCell({
                width: { size: widths[i + 1], type: WidthType.DXA },
                shading: { type: ShadingType.CLEAR, fill: COLORS.rubricHeaderFill, color: 'auto' },
                borders: cellBorders,
                margins: { top: 30, bottom: 30, left: 30, right: 30 },
                children: [para([run(String(lvl), { bold: true, size: b.fontSizePt })], { align: AlignmentType.CENTER })],
              }),
          ),
        ],
      }),
      ...b.criteria.map(
        (c) =>
          new TableRow({
            children: [
              new TableCell({
                width: { size: widths[0], type: WidthType.DXA },
                borders: cellBorders,
                margins: { top: 30, bottom: 30, left: 50, right: 50 },
                children: [para([run(c.name, { bold: true, size: b.fontSizePt })])],
              }),
              ...c.descriptors.map(
                (d, i) =>
                  new TableCell({
                    width: { size: widths[i + 1], type: WidthType.DXA },
                    borders: cellBorders,
                    margins: { top: 30, bottom: 30, left: 30, right: 30 },
                    children: [para([run(d, { size: b.fontSizePt })])],
                  }),
              ),
            ],
          }),
      ),
    ],
  });
}

/* ------------------------------------------------------------------ */
/* Part I                                                              */
/* ------------------------------------------------------------------ */

function labelCell(text: string, span: number, col: number): TableCell {
  return new TableCell({
    width: { size: colTwips(PART_I_GRID_IN, col, span), type: WidthType.DXA },
    columnSpan: span > 1 ? span : undefined,
    shading: { type: ShadingType.CLEAR, fill: COLORS.labelFill, color: 'auto' },
    borders: cellBorders,
    verticalAlign: VerticalAlign.TOP,
    margins: { top: 60, bottom: 60, left: 90, right: 90 },
    children: [para([run(text, { bold: true })])],
  });
}

function valueCell(children: Child[], span: number, col: number): TableCell {
  return new TableCell({
    width: { size: colTwips(PART_I_GRID_IN, col, span), type: WidthType.DXA },
    columnSpan: span > 1 ? span : undefined,
    borders: cellBorders,
    verticalAlign: VerticalAlign.TOP,
    margins: { top: 60, bottom: 60, left: 90, right: 90 },
    children,
  });
}

function partIValue(field: string, plan: LessonPlan): Child[] {
  const { meta, partI } = plan;
  switch (field) {
    case 'date':
      return [para([run(meta.date)])];
    case 'time':
      return [para([run(meta.time)])];
    case 'term':
      return [para([run(meta.term, { bold: true })])];
    case 'gradeLevel':
      return [para([run(meta.gradeLevel)])];
    case 'topic':
      return [para([run(partI.topic)])];
    case 'contentStandard':
      return [para([run(partI.contentStandard)])];
    case 'performanceStandard':
      return [para([run(partI.performanceStandard ?? '')])];
    case 'learningCompetency':
      return [para([run(partI.learningCompetency)])];
    case 'objectives':
      // Section 5.2: numbered 1, 2, 3 in K, S, A order.
      return partI.objectives.map((o, i) => para([run(`${i + 1}. ${o.text}`)]));
    case 'learningMaterials': {
      const list = partI.learningMaterials.join(', ');
      return [para([run(list.endsWith('.') ? list : `${list}.`)])];
    }
    case 'learningResources':
      // Section 6.10 keeps the full citation, including the URL, on the plan itself.
      return partI.learningResources.map((r) =>
        para([run(`${r.title}. ${r.publisher}. ${r.url}`, { size: 9 })]),
      );
    default:
      return [para([run('')])];
  }
}

function partITable(plan: LessonPlan): Table {
  const rows: TableRow[] = [];

  // Row 0: Date | value | Time | value | Quarter: | value
  rows.push(
    new TableRow({
      children: PART_I_STRIP.flatMap((s) => [
        labelCell(s.label, s.labelSpan, s.labelCol),
        valueCell(partIValue(s.field, plan), s.valueSpan, s.valueCol),
      ]),
    }),
  );

  // Row 1: the merged banner.
  rows.push(
    new TableRow({
      children: [
        new TableCell({
          width: { size: toTwips(7.25), type: WidthType.DXA },
          columnSpan: 9,
          shading: { type: ShadingType.CLEAR, fill: COLORS.labelFill, color: 'auto' },
          borders: cellBorders,
          margins: { top: 60, bottom: 60, left: 90, right: 90 },
          children: [para([run(PART_I_LABELS.banner, { bold: true })], { align: AlignmentType.CENTER })],
        }),
      ],
    }),
  );

  // Row 2: Grade Level and Topic.
  rows.push(
    new TableRow({
      children: PART_I_TOP.flatMap((s) => [
        labelCell(s.label, s.labelSpan, s.labelCol),
        valueCell(partIValue(s.field, plan), s.valueSpan, s.valueCol),
      ]),
    }),
  );

  // Rows 3+: label/value pairs. Performance Standard only when the toggle is on.
  for (const spec of PART_I_LABEL_ROWS) {
    if (spec.field === 'performanceStandard' && !plan.meta.flags.includePerformanceStandard) continue;
    rows.push(
      new TableRow({
        children: [
          labelCell(spec.label, spec.labelSpan, spec.labelCol),
          valueCell(partIValue(spec.field, plan), spec.valueSpan, spec.valueCol),
        ],
      }),
    );
  }

  return new Table({
    width: { size: toTwips(7.25), type: WidthType.DXA },
    columnWidths: PART_I_GRID_IN.map(toTwips),
    layout: TableLayoutType.FIXED,
    alignment: AlignmentType.CENTER, // D3: explicit centring
    borders: tableBorders,
    rows,
  });
}

/* ------------------------------------------------------------------ */
/* Part II                                                             */
/* ------------------------------------------------------------------ */

function partCell(row: Row, plan: LessonPlan): TableCell {
  const children: Child[] = [para([run(row.part, { bold: true })])];
  if (plan.meta.flags.showIlawLabels) {
    const label =
      row.part === 'Evaluate'
        ? 'Assessing Learning'
        : row.part === 'Extend'
          ? 'Ways Forward'
          : 'Learning Experience';
    children.push(para([run(`ILAW: ${label}`, { italic: true, size: 8 })], { before: 20 }));
  }
  return new TableCell({
    width: { size: colTwips(PART_II_GRID_IN, 0), type: WidthType.DXA },
    shading: { type: ShadingType.CLEAR, fill: COLORS.labelFill, color: 'auto' },
    borders: cellBorders,
    verticalAlign: VerticalAlign.TOP,
    margins: { top: 60, bottom: 60, left: 90, right: 90 },
    children,
  });
}

/** Usable width inside a Part II cell: column width minus the 0.09 in cell margins each side. */
const CELL_USABLE_IN = {
  1: PART_II_GRID_IN[1] - 0.18, // teacher
  2: PART_II_GRID_IN[2] - 0.18, // student
} as const;
const APPENDIX_USABLE_IN = 6.27;

function activityCell(blocks: Block[], plan: LessonPlan, media: Map<string, ResolvedMedia>, col: 1 | 2): TableCell {
  valueCheck(blocks, plan);
  return new TableCell({
    width: { size: colTwips(PART_II_GRID_IN, col), type: WidthType.DXA },
    borders: cellBorders,
    verticalAlign: VerticalAlign.TOP,
    margins: { top: 60, bottom: 60, left: 90, right: 90 },
    children: blocksToDocx(blocks, plan, media, CELL_USABLE_IN[col]),
  });
}

/** Guard so an empty activity cell can never be exported, which Section 9 forbids. */
function valueCheck(blocks: Block[], plan: LessonPlan): void {
  if (blocks.length === 0) {
    throw new Error(`Empty activity cell in plan "${plan.partI.topic}"; validators should have blocked this.`);
  }
}

function annotationCell(row: Row): TableCell {
  const children: Child[] = [];
  for (const a of row.annotations) {
    // D2: one canonical heading, red bold 10 pt; body upright 10 pt.
    // keepLines stops the heading splitting across a page break mid-heading ("Indicator 1 (PPST
    // 1.1.2) Content" / "Knowledge across Curriculum:"), which Gate C flagged as the worst
    // visible defect. keepNext keeps the heading with its body sentence.
    children.push(
      para([run(annotationHeading(a), { bold: true, color: COLORS.annotationRed, size: TYPE.annotation })], {
        before: 40,
        after: 20,
        keepLines: true,
        keepNext: true,
      }),
    );
    children.push(para([run(a.body, { size: TYPE.annotation })]));
  }
  return new TableCell({
    width: { size: colTwips(PART_II_GRID_IN, 3), type: WidthType.DXA },
    borders: cellBorders,
    verticalAlign: VerticalAlign.TOP,
    margins: { top: 60, bottom: 60, left: 90, right: 90 },
    children,
  });
}

function partIITable(plan: LessonPlan, media: Map<string, ResolvedMedia>): Table {
  const rows: TableRow[] = [];

  // Row 0 and row 1 both carry tableHeader. Word and LibreOffice only repeat a header block that
  // starts at the table's first row, so marking row 1 alone repeats nothing (Gate C caught this).
  rows.push(
    new TableRow({
      tableHeader: true,
      children: [
        new TableCell({
          width: { size: toTwips(7.724), type: WidthType.DXA },
          columnSpan: 4,
          shading: { type: ShadingType.CLEAR, fill: COLORS.labelFill, color: 'auto' },
          borders: cellBorders,
          margins: { top: 40, bottom: 40, left: 90, right: 90 },
          children: [para([run(PART_II_LABELS.banner, { bold: true })], { align: AlignmentType.CENTER })],
        }),
      ],
    }),
  );

  // tableHeader true so the four column labels repeat on every page, which the sample does not do.
  rows.push(
    new TableRow({
      tableHeader: true,
      children: PART_II_LABELS.headers.map(
        (h, i) =>
          new TableCell({
            width: { size: colTwips(PART_II_GRID_IN, i), type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, fill: COLORS.labelFill, color: 'auto' },
            borders: cellBorders,
            margins: { top: 40, bottom: 40, left: 90, right: 90 },
            children: [para([run(h, { bold: true })], { align: AlignmentType.CENTER })],
          }),
      ),
    }),
  );

  for (const row of plan.partII) {
    const studentBlocks =
      row.part === 'Evaluate' ? withAnswerKey(row.studentActivity, plan) : row.studentActivity;
    rows.push(
      new TableRow({
        children: [
          partCell(row, plan),
          activityCell(row.teacherActivity, plan, media, 1),
          activityCell(studentBlocks, plan, media, 2),
          annotationCell(row),
        ],
      }),
    );
  }

  return new Table({
    width: { size: toTwips(7.724), type: WidthType.DXA },
    columnWidths: PART_II_GRID_IN.map(toTwips),
    layout: TableLayoutType.FIXED,
    alignment: AlignmentType.CENTER, // D3
    borders: tableBorders,
    rows,
  });
}

/**
 * The Evaluate answer key. Section 5.5 and 6.8: it sits in the Student's activity cell under
 * "Answers:", as a numbered list aligned to the items, so it reads beside them.
 */
function withAnswerKey(blocks: Block[], plan: LessonPlan): Block[] {
  const out: Block[] = [...blocks];
  out.push({ kind: 'para', runs: [{ text: 'Answers:', bold: true }], role: 'heading' });
  plan.evaluate.items.forEach((item, i) => {
    out.push({
      kind: 'para',
      runs: [{ text: `${i + 1}. ${optionLetter(item, item.answerId)}` }],
      role: 'answer',
    });
  });
  return out;
}

/* ------------------------------------------------------------------ */
/* Signature block and appendix                                        */
/* ------------------------------------------------------------------ */

function signatureBlock(plan: LessonPlan): Child[] {
  const { meta } = plan;
  const group = (lead: string, name: string, position: string): Paragraph[] => [
    // D6: keepNext on every line holds the three blocks together.
    para([run(lead)], { before: 240, after: 40, keepNext: true }),
    para([run(name.toUpperCase(), { bold: true })], { indentLeft: convertInchesToTwip(1.6), keepNext: true }),
    para([run(position)], { indentLeft: convertInchesToTwip(1.6), keepNext: true }),
  ];
  return [
    ...group('Prepared by:', meta.teacherName, meta.teacherPosition),
    ...group('Reviewed by:', meta.reviewerName, meta.reviewerPosition),
    ...group('Observed by:', meta.observerName, meta.observerPosition),
  ];
}

function aiDeclarationBlock(plan: LessonPlan): Child[] {
  if (!plan.meta.flags.includeAiDeclaration) return [];
  const paragraphs = renderAiDeclaration(plan).split('\n\n');
  const out: Child[] = [
    para([run('Declaration of AI Use', { bold: true })], { before: 240, after: 60, keepNext: true }),
  ];
  // keepNext on every paragraph but the last holds the whole declaration on one page.
  paragraphs.forEach((blockText, i) => {
    out.push(
      para([run(blockText, { size: 10 })], {
        align: AlignmentType.JUSTIFIED,
        after: 60,
        keepNext: i < paragraphs.length - 1,
      }),
    );
  });
  return out;
}

function activitySheetAppendix(plan: LessonPlan, media: Map<string, ResolvedMedia>): Child[] {
  const out: Child[] = [
    new Paragraph({
      children: [run('Activity Sheets', { bold: true, size: 14 })],
      pageBreakBefore: true,
      spacing: { after: 120 },
    }),
    para([run('One sheet per Explore group task. Print one copy per learner in the group.', { italic: true, size: 9 })], {
      after: 160,
    }),
  ];

  plan.activitySheets.forEach((sheet, idx) => {
    out.push(
      para([run(`Activity Sheet ${idx + 1}: ${sheet.title}`, { bold: true, size: 12 })], {
        before: idx === 0 ? 0 : 240,
        after: 40,
        keepNext: true,
      }),
    );
    out.push(para([run(`${sheet.groupName}    Name: ______________________________    Date: ______________`, { size: 10 })], { after: 60 }));
    out.push(para([run(sheet.task, { size: 10 })], { after: 80 }));
    for (const b of blocksToDocx(sheet.blocks, plan, media, APPENDIX_USABLE_IN)) out.push(b);
    out.push(para([run('Guide questions:', { bold: true, size: 10 })], { before: 80, after: 20, keepNext: true }));
    sheet.guideQuestions.forEach((q, i) => {
      out.push(para([run(`${i + 1}. ${q}`, { size: 10 })], { after: 40 }));
      out.push(para([run('________________________________________________________________________', { size: 10 })], { after: 40 }));
    });
    const remaining = Math.max(0, sheet.answerLineCount - sheet.guideQuestions.length);
    for (let i = 0; i < remaining; i++) {
      out.push(para([run('________________________________________________________________________', { size: 10 })], { after: 40 }));
    }
  });

  return out;
}

/* ------------------------------------------------------------------ */
/* Build                                                               */
/* ------------------------------------------------------------------ */

export async function buildLessonPlanDocx(plan: LessonPlan, media: Map<string, ResolvedMedia>): Promise<Buffer> {
  const children: Child[] = [
    partITable(plan),
    para([run('')], { after: 120 }),
    partIITable(plan, media),
    ...aiDeclarationBlock(plan),
    ...signatureBlock(plan),
    ...activitySheetAppendix(plan, media),
  ];

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: { font: FONT, size: TYPE.body * 2 },
          paragraph: { spacing: { line: 240, after: 0 } },
        },
      },
    },
    sections: [
      {
        properties: { page: { size: { width: PAGE_W, height: PAGE_H }, margin: MARGIN } },
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}

/** Evaluate items, for the format check and the deck. */
export function evaluateAnswerLetters(items: EvalItem[]): string[] {
  return items.map((i) => optionLetter(i, i.answerId));
}
