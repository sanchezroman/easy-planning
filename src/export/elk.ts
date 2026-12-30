/**
 * ELK exporter: Emergency Learning Kit. Section 11 of the brief.
 *
 * Built from the approved lesson plan, brief and concise, for independent home learning under
 * Alternative Learning Mode.
 *
 * Format authority: ELK G9 112426.docx, measured in docs/FORMAT_EXTRACTION_REPORT.md section 6.
 * Deliberate divergences, both documented there:
 *  - the running header appears on the cover page too, as the sample does (Section 11.1 says
 *    "after the cover"; the file disagrees and the file wins, per Section 2A)
 *  - the "EMERGENCY LEARNING KIT" title is 15 pt bold 1F4E79 centred, as the sample renders it,
 *    rather than a Heading 1, because it is a title page and not a topic section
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
  PageNumber,
  Footer,
  Header,
  VerticalAlign,
  convertInchesToTwip,
} from 'docx';
import { LessonPlan, Block, EvalItem, optionLetter } from '../lib/schema';
import { ResolvedMedia } from './media';
import { COLORS } from '../config/part-i-layout';

const FONT = 'Arial';
const SERIF = 'Bookman Old Style';
const MONO = 'Consolas';

const PAGE_W = 11906;
const PAGE_H = 16838;
const MARGIN = {
  top: convertInchesToTwip(0.65),
  bottom: convertInchesToTwip(0.65),
  left: convertInchesToTwip(0.78),
  right: convertInchesToTwip(0.78),
};

const NAVY = '002060';
const H1 = COLORS.elkHeading1; // 17365D
const H2 = COLORS.elkHeading2; // 1F4E79
const BAND_A = 'F1F4F8';
const BAND_B = 'F2F6FA';

type Child = Paragraph | Table;

const noBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' } as const;
const hair = { style: BorderStyle.SINGLE, size: 4, color: 'BFC8D6' } as const;
const frameBorder = { style: BorderStyle.SINGLE, size: 12, color: '1F3864' } as const;

function run(
  text: string,
  o: { bold?: boolean; italic?: boolean; size?: number; color?: string; font?: string; caps?: boolean } = {},
): TextRun {
  return new TextRun({
    text,
    font: o.font ?? FONT,
    bold: o.bold,
    italics: o.italic,
    size: (o.size ?? 10) * 2,
    color: o.color,
    allCaps: o.caps,
  });
}

function para(
  children: TextRun[],
  o: { align?: (typeof AlignmentType)[keyof typeof AlignmentType]; after?: number; before?: number; indentLeft?: number; keepNext?: boolean } = {},
): Paragraph {
  return new Paragraph({
    children,
    alignment: o.align,
    spacing: { after: o.after ?? 80, before: o.before ?? 0 },
    indent: o.indentLeft ? { left: o.indentLeft } : undefined,
    keepNext: o.keepNext,
  });
}

/* ------------------------------------------------------------------ */
/* Headings                                                            */
/* ------------------------------------------------------------------ */

/** Heading 1: 16 pt bold 17365D, numbered and uppercase for topic sections. */
function h1(text: string, opts: { pageBreak?: boolean } = {}): Paragraph {
  return new Paragraph({
    children: [run(text.toUpperCase(), { bold: true, size: 16, color: H1 })],
    spacing: { before: 260, after: 100 },
    keepNext: true,
    pageBreakBefore: opts.pageBreak,
  });
}

/** Heading 2: 13 pt bold 1F4E79. */
function h2(text: string): Paragraph {
  return new Paragraph({
    children: [run(text, { bold: true, size: 13, color: H2 })],
    spacing: { before: 200, after: 70 },
    keepNext: true,
  });
}

/* ------------------------------------------------------------------ */
/* Tables: #1F4E79 header with white bold text, body banded            */
/* ------------------------------------------------------------------ */

function elkTable(headers: string[], rows: string[][], widthsIn: number[], lowInk: boolean): Table {
  const widths = widthsIn.map(toT);
  return new Table({
    width: { size: widths.reduce((a, c) => a + c, 0), type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    borders: { top: hair, bottom: hair, left: hair, right: hair, insideHorizontal: hair, insideVertical: hair },
    rows: [
      new TableRow({
        tableHeader: true,
        children: headers.map(
          (h, i) =>
            new TableCell({
              width: { size: widths[i], type: WidthType.DXA },
              shading: lowInk
                ? undefined
                : { type: ShadingType.CLEAR, fill: COLORS.elkTableHeader, color: 'auto' },
              margins: { top: 60, bottom: 60, left: 80, right: 80 },
              children: [para([run(h, { bold: true, size: 9, color: lowInk ? H2 : 'FFFFFF' })], { after: 0 })],
            }),
        ),
      }),
      ...rows.map(
        (row, ri) =>
          new TableRow({
            children: row.map(
              (c, i) =>
                new TableCell({
                  width: { size: widths[i], type: WidthType.DXA },
                  shading: lowInk
                    ? undefined
                    : { type: ShadingType.CLEAR, fill: ri % 2 === 0 ? BAND_A : BAND_B, color: 'auto' },
                  margins: { top: 60, bottom: 60, left: 80, right: 80 },
                  children: c.split('\n').map((line, li) => para([run(line, { size: 9 })], { after: li === 0 ? 40 : 0 })),
                }),
            ),
          }),
      ),
    ],
  });
}

function toT(inches: number): number {
  return Math.round(inches * 1440);
}

/** A data table block rendered in ELK style, so the kit and the plan show the same numbers. */
function dataTable(block: Extract<Block, { kind: 'table' }>, lowInk: boolean): Table {
  return elkTable(block.headers, block.rows, block.widthsIn ?? block.headers.map(() => 6.6 / block.headers.length), lowInk);
}

/* ------------------------------------------------------------------ */
/* Cover                                                               */
/* ------------------------------------------------------------------ */

function cover(plan: LessonPlan, media: Map<string, ResolvedMedia>, lowInk: boolean): Child[] {
  const c = plan.elk.cover;
  const logo = plan.meta.divisionLogoMediaId ? media.get(plan.meta.divisionLogoMediaId) : undefined;
  const school = plan.meta.schoolLogoMediaId ? media.get(plan.meta.schoolLogoMediaId) : undefined;
  const art = c.mediaId ? media.get(c.mediaId) : undefined;

  const inner: Child[] = [];

  // Top strip: school logo left, program badge right, as a 2-column table so the badge can carry
  // a filled orange cell like the sample's.
  inner.push(
    new Table({
      width: { size: toT(6.2), type: WidthType.DXA },
      columnWidths: [toT(3.6), toT(2.6)],
      layout: TableLayoutType.FIXED,
      borders: {
        top: noBorder,
        bottom: noBorder,
        left: noBorder,
        right: noBorder,
        insideHorizontal: noBorder,
        insideVertical: noBorder,
      },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: toT(3.6), type: WidthType.DXA },
              margins: { top: 0, bottom: 0, left: 0, right: 0 },
              children: school?.data
                ? [
                    new Paragraph({
                      children: [
                        new ImageRun({
                          data: school.data,
                          transformation: { width: 86, height: 86 },
                          type: school.ext === '.jpg' ? 'jpg' : 'png',
                        }),
                      ],
                      spacing: { after: 0 },
                    }),
                  ]
                : [para([run('')], { after: 0 })],
            }),
            new TableCell({
              width: { size: toT(2.6), type: WidthType.DXA },
              shading: lowInk ? undefined : { type: ShadingType.CLEAR, fill: 'E87722', color: 'auto' },
              verticalAlign: VerticalAlign.CENTER,
              margins: { top: 90, bottom: 90, left: 80, right: 80 },
              children: c.programBadge
                ? [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      children: [run(c.programBadge, { bold: true, size: 26, color: lowInk ? 'E87722' : 'FFFFFF' })],
                      spacing: { after: 0 },
                    }),
                  ]
                : [para([run('')], { after: 0 })],
            }),
          ],
        }),
      ],
    }),
  );

  inner.push(para([run('')], { after: 60 }));

  // Serif title block, three centred lines, as the sample lays it out.
  inner.push(
    para([run(c.subjectGrade, { bold: true, size: 26, font: SERIF })], { align: AlignmentType.CENTER, after: 60 }),
    para([run(c.term, { bold: true, size: 20, font: SERIF })], { align: AlignmentType.CENTER, after: 60 }),
  );
  c.topicLines.forEach((line, i) => {
    inner.push(
      para([run(line, { bold: true, size: 22, font: SERIF })], {
        align: AlignmentType.CENTER,
        after: i === c.topicLines.length - 1 ? 110 : 30,
      }),
    );
  });

  // Central illustration.
  if (art?.data) {
    const ar = art.widthPx && art.heightPx ? art.heightPx / art.widthPx : 0.75;
    const w = 250;
    inner.push(
      new Paragraph({
        children: [
          new ImageRun({
            data: art.data,
            transformation: { width: w, height: Math.round(w * ar) },
            type: art.ext === '.jpg' ? 'jpg' : 'png',
          }),
        ],
        alignment: AlignmentType.CENTER,
        spacing: { after: 110 },
      }),
    );
  }

  inner.push(
    para([run('Emergency Learning Kit', { bold: true, size: 24, font: SERIF })], {
      align: AlignmentType.CENTER,
      after: 150,
    }),
  );

  // Learner identity lines, Section 11.2.
  inner.push(
    para([run('Name: ______________________________________', { size: 10 })], { after: 80 }),
    para([run('Section: ____________________     Adviser: ____________________', { size: 10 })], { after: 80 }),
    para(
      [run(`Week: __________     Learning Area: ${plan.meta.learningArea}     Grade: ${plan.meta.gradeLevel}`, { size: 10 })],
      { after: 0 },
    ),
  );

  const divisionMark: Paragraph = new Paragraph({
    children: [
      ...(logo?.data
        ? [
            new ImageRun({
              data: logo.data,
              transformation: { width: 66, height: 66 },
              type: logo.ext === '.jpg' ? 'jpg' : 'png',
            }),
          ]
        : []),
      new TextRun({
        text: logo?.data ? `   ${plan.meta.division.toUpperCase()}` : plan.meta.division.toUpperCase(),
        bold: true,
        size: 13,
        color: NAVY,
        font: FONT,
      }),
    ],
    alignment: AlignmentType.CENTER,
    spacing: { before: 60, after: 0 },
  });

  /**
   * A one-cell bordered table is the frame: robust in Word, LibreOffice and Google Docs alike.
   * Two rows, so the division mark sits at the foot of the frame instead of floating after the
   * learner lines.
   */
  return [
    new Table({
      width: { size: toT(6.71), type: WidthType.DXA },
      columnWidths: [toT(6.71)],
      layout: TableLayoutType.FIXED,
      borders: {
        top: frameBorder,
        bottom: frameBorder,
        left: frameBorder,
        right: frameBorder,
        insideHorizontal: noBorder,
        insideVertical: noBorder,
      },
      rows: [
        new TableRow({
          height: { value: toT(7.35), rule: 'atLeast' as never },
          children: [
            new TableCell({
              width: { size: toT(6.71), type: WidthType.DXA },
              margins: { top: 200, bottom: 90, left: 240, right: 240 },
              children: inner,
            }),
          ],
        }),
        new TableRow({
          height: { value: toT(0.85), rule: 'atLeast' as never },
          children: [
            new TableCell({
              width: { size: toT(6.71), type: WidthType.DXA },
              verticalAlign: VerticalAlign.BOTTOM,
              margins: { top: 40, bottom: 160, left: 240, right: 240 },
              children: [divisionMark],
            }),
          ],
        }),
      ],
    }),
  ];
}

/* ------------------------------------------------------------------ */
/* Sections                                                            */
/* ------------------------------------------------------------------ */

function guideSection(plan: LessonPlan): Child[] {
  const out: Child[] = [h1('Guide for Parents and Facilitators', { pageBreak: true })];
  plan.elk.guideForFacilitators.forEach((step, i) => {
    out.push(para([run(`${i + 1}. ${step}`, { size: 10 })], { indentLeft: convertInchesToTwip(0.18), after: 60 }));
  });
  if (plan.elk.guideInMotherTongue.length) {
    out.push(h2(`Sa mga Ginikanan (${plan.meta.motherTongue})`));
    plan.elk.guideInMotherTongue.forEach((line) => {
      out.push(para([run(line, { size: 10, italic: true })], { indentLeft: convertInchesToTwip(0.18), after: 40 }));
    });
  }
  return out;
}

function titlePage(plan: LessonPlan, lowInk: boolean): Child[] {
  const out: Child[] = [
    new Paragraph({
      children: [run('EMERGENCY LEARNING KIT', { bold: true, size: 15, color: H2 })],
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
      pageBreakBefore: true,
    }),
    h2('Learning Competency'),
    para([run(plan.partI.learningCompetency, { size: 10 })], { after: 120 }),
    h2('What I Need to Know'),
  ];
  plan.elk.whatINeedToKnow.forEach((b) => {
    out.push(para([run(`\u2022  ${b}`, { size: 10 })], { indentLeft: convertInchesToTwip(0.18), after: 50 }));
  });
  out.push(h2('Learning Objectives (KSA)'));
  const k = plan.elk.ksaTable;
  out.push(
    elkTable(
      ['Knowledge (Cognitive)', 'Skill (Psychomotor)', 'Attitude (Affective)'],
      [[k.knowledge.join('\n'), k.skill.join('\n'), k.attitude.join('\n')]],
      [2.25, 2.25, 2.21],
      lowInk,
    ),
  );
  return out;
}

function bodySections(plan: LessonPlan, media: Map<string, ResolvedMedia>, lowInk: boolean): Child[] {
  const out: Child[] = [];

  // Review / prior knowledge
  out.push(h1('Review and Prior Knowledge'));
  out.push(para([run('Answer these before you read the lesson.', { size: 10, italic: true })], { after: 100 }));
  plan.elk.reviewWarmups.forEach((q, i) => {
    out.push(para([run(`${i + 1}. ${q}`, { size: 10 })], { indentLeft: convertInchesToTwip(0.18), after: 40 }));
    out.push(
      para([run('______________________________________________________________', { size: 10 })], {
        indentLeft: convertInchesToTwip(0.18),
        after: 70,
      }),
    );
  });

  // Lesson proper, numbered topic sections
  for (const section of plan.elk.lessonProper) {
    out.push(h1(section.heading));
    for (const t of section.paragraphs) out.push(para([run(t, { size: 10 })], { after: 90 }));
    if (section.tableBlock) out.push(dataTable(section.tableBlock, lowInk));
    if (section.codeBlock) {
      // Section 11.1: Consolas 9 pt on a light panel.
      out.push(
        new Table({
          width: { size: toT(6.6), type: WidthType.DXA },
          columnWidths: [toT(6.6)],
          layout: TableLayoutType.FIXED,
          borders: { top: hair, bottom: hair, left: hair, right: hair, insideHorizontal: noBorder, insideVertical: noBorder },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: toT(6.6), type: WidthType.DXA },
                  shading: lowInk ? undefined : { type: ShadingType.CLEAR, fill: BAND_B, color: 'auto' },
                  margins: { top: 100, bottom: 100, left: 120, right: 120 },
                  children: section.codeBlock
                    .split('\n')
                    .map((line) => para([run(line, { size: 9, font: MONO })], { after: 0 })),
                }),
              ],
            }),
          ],
        }),
      );
    }
    if (section.mediaId) {
      const m = media.get(section.mediaId);
      if (m?.data) {
        const ar = m.widthPx && m.heightPx ? m.heightPx / m.widthPx : 0.75;
        const w = 300;
        out.push(
          new Paragraph({
            children: [
              new ImageRun({ data: m.data, transformation: { width: w, height: Math.round(w * ar) }, type: m.ext === '.jpg' ? 'jpg' : 'png' }),
            ],
            alignment: AlignmentType.CENTER,
            spacing: { before: 100, after: 40 },
          }),
        );
        const item = plan.media.find((x) => x.id === section.mediaId);
        if (item) out.push(para([run(item.sourceUrl, { size: 7 })], { align: AlignmentType.CENTER, after: 100 }));
      }
    }
  }

  // Reading passage
  out.push(h1(`Reading: ${plan.elk.readingPassage.title}`));
  if (plan.elk.readingPassage.mediaId) {
    const m = media.get(plan.elk.readingPassage.mediaId);
    if (m?.data) {
      const ar = m.widthPx && m.heightPx ? m.heightPx / m.widthPx : 0.75;
      const w = 280;
      out.push(
        new Paragraph({
          children: [new ImageRun({ data: m.data, transformation: { width: w, height: Math.round(w * ar) }, type: m.ext === '.jpg' ? 'jpg' : 'png' })],
          alignment: AlignmentType.CENTER,
          spacing: { before: 60, after: 100 },
        }),
      );
    }
  }
  for (const t of plan.elk.readingPassage.paragraphs) out.push(para([run(t, { size: 10 })], { after: 90 }));

  // Guided activity
  out.push(h1('Guided Activity'));
  out.push(para([run(plan.elk.guidedActivity.title, { bold: true, size: 11 })], { after: 80 }));
  plan.elk.guidedActivity.steps.forEach((s, i) => {
    out.push(para([run(`${i + 1}. ${s}`, { size: 10 })], { indentLeft: convertInchesToTwip(0.18), after: 40 }));
    out.push(
      para([run('______________________________________________________________', { size: 10 })], {
        indentLeft: convertInchesToTwip(0.18),
        after: 60,
      }),
    );
  });

  // What's More
  out.push(h1(plan.elk.whatsMore.title));
  plan.elk.whatsMore.items.forEach((s, i) => {
    out.push(para([run(`${i + 1}. ${s}`, { size: 10 })], { indentLeft: convertInchesToTwip(0.18), after: 40 }));
    out.push(
      para([run('______________________________________________________________', { size: 10 })], {
        indentLeft: convertInchesToTwip(0.18),
        after: 60,
      }),
    );
  });

  // Assessment
  out.push(h1('Assessment'));
  out.push(para([run('Write the letter of the correct answer on the line before each number.', { size: 10, italic: true })], { after: 100 }));
  plan.elk.assessment.forEach((item, i) => {
    if (item.stimulus?.text) {
      out.push(para([run(`Read this: ${item.stimulus.text}`, { size: 10, italic: true })], { indentLeft: convertInchesToTwip(0.18), after: 50 }));
    }
    out.push(para([run(`${i + 1}. ${item.stem}`, { size: 10 })], { indentLeft: convertInchesToTwip(0.18), after: 40 }));
    item.options.forEach((o, oi) => {
      out.push(
        para([run(`${'ABCD'[oi]}.  ${o.text}`, { size: 10 })], {
          indentLeft: convertInchesToTwip(0.42),
          after: 20,
        }),
      );
    });
    out.push(para([run('')], { after: 60 }));
  });

  return out;
}

function answerKeyPage(plan: LessonPlan): Child[] {
  return [
    new Paragraph({
      children: [run('ANSWER KEY', { bold: true, size: 16, color: H1 })],
      pageBreakBefore: true,
      spacing: { after: 80 },
    }),
    para([run('Remove this page before giving the kit to the learner.', { size: 9, italic: true, color: '9A3412' })], {
      after: 160,
    }),
    ...plan.elk.assessment.map((item, i) =>
      para(
        [
          run(`${i + 1}. `, { bold: true, size: 11 }),
          run(optionLetter(item, item.answerId), { bold: true, size: 11, color: H2 }),
          run(`     ${item.options.find((o) => o.id === item.answerId)?.text ?? ''}`, { size: 10, color: '555555' }),
        ],
        { after: 80 },
      ),
    ),
  ];
}

function referencesPage(plan: LessonPlan): Child[] {
  const out: Child[] = [h1('References', { pageBreak: true })];
  plan.elk.references.forEach((r) => {
    out.push(para([run(`${r.title}. ${r.publisher}.`, { size: 10 })], { after: 20 }));
    out.push(para([run(`${r.url}  (accessed ${r.accessed})`, { size: 9, color: '1F4E79' })], { after: 100 }));
  });
  return out;
}

/* ------------------------------------------------------------------ */
/* Build                                                               */
/* ------------------------------------------------------------------ */

export async function buildElkDocx(plan: LessonPlan, media: Map<string, ResolvedMedia>): Promise<Buffer> {
  const lowInk = plan.meta.flags.lowInkMode;

  const header = new Header({
    children: [
      // Section 11.1, and the file puts this on the cover page too.
      para([run('Department of Education', { size: 9 })], { after: 0 }),
      para([run(plan.meta.division.toUpperCase(), { bold: true, size: 9, color: NAVY })], { after: 0 }),
      para([run('Emergency Learning Kit', { bold: true, size: 9 })], { after: 0 }),
    ],
  });

  const footer = new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 18 })],
      }),
    ],
  });

  const children: Child[] = [
    ...cover(plan, media, lowInk),
    ...guideSection(plan),
    ...titlePage(plan, lowInk),
    ...bodySections(plan, media, lowInk),
    // References come before the answer key so the key can be the final, tear-off page.
    ...referencesPage(plan),
    ...answerKeyPage(plan),
  ];

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: { font: FONT, size: 20 },
          paragraph: { spacing: { line: 264, after: 80 } },
        },
      },
    },
    sections: [
      {
        properties: {
          page: { size: { width: PAGE_W, height: PAGE_H }, margin: MARGIN },
        },
        headers: { default: header },
        footers: { default: footer },
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}
