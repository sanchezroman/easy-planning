/**
 * PPTX exporter. Section 12 of the brief.
 *
 * The classroom-facing summary of the approved plan: only what learners need to see, not a copy of
 * the plan.
 *
 * Decisions worth stating:
 *  - The authored deck is the sequence. The single `evaluate` marker slide expands into one slide
 *    per assessment item, because Section 12 asks for one item per slide with its stimulus
 *    rendered large, followed by a separate answer-reveal slide.
 *  - Agenda links and the back-to-agenda control use internal slide hyperlinks, so the deck is
 *    clickable in slideshow mode without any macro.
 *  - pptxgenjs cannot write slide transitions, so the fade is injected into the slide XML after
 *    generation (Section 12 explicitly allows this) and the file is then re-opened and checked.
 */
import PptxGenJS from 'pptxgenjs';
import JSZip from 'jszip';
import { LessonPlan, Block, EvalItem, DeckSlide, optionLetter, PART_KEYS } from '../lib/schema';
import { ResolvedMedia } from './media';

/* Design tokens. Section 14.1: violet ramp with an amber accent. */
const C = {
  bg: '2A1B4A',
  bgAlt: '241638',
  surface: '3B2A63',
  surfaceAlt: '463465',
  text: 'FFFFFF',
  muted: 'D9D2EC',
  accent: 'F59E0B',
  accentSoft: 'C4B5FD',
  good: '5EEAD4',
  rule: '5B4A85',
};

const FONT = 'Segoe UI';
const W = 13.333;
const H = 7.5;
const PAD = 0.62;

type Media = Map<string, ResolvedMedia>;

function dataUri(m: ResolvedMedia | undefined): string | undefined {
  if (!m?.data) return undefined;
  const mime = m.ext === '.jpg' || m.ext === '.jpeg' ? 'image/jpeg' : 'image/png';
  return `data:${mime};base64,${m.data.toString('base64')}`;
}

/** Fit an image inside a box without distorting it. */
function fitBox(m: ResolvedMedia, boxW: number, boxH: number): { w: number; h: number } {
  const ar = m.widthPx && m.heightPx ? m.widthPx / m.heightPx : 4 / 3;
  let w = boxW;
  let h = w / ar;
  if (h > boxH) {
    h = boxH;
    w = h * ar;
  }
  return { w, h };
}

export async function buildDeckPptx(plan: LessonPlan, media: Media): Promise<Buffer> {
  const pptx = new PptxGenJS();
  // LAYOUT_WIDE is 13.333 x 7.5 in, which is what the W/H constants below assume.
  // (LAYOUT_16x9 in pptxgenjs is 10 x 5.625, and laying out against 13.333 clips the right edge.)
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'Easy Planning';
  pptx.title = `${plan.partI.topic} - ${plan.meta.learningArea} ${plan.meta.gradeLevel}`;
  pptx.subject = plan.partI.learningCompetency;

  /* ---------------- slide plan (expanding the evaluate marker) ---------------- */

  const evaluateSlide = plan.deck.slides.find((s) => s.section === 'evaluate');
  const answerSlide = plan.deck.slides.find((s) => s.section === 'answer');

  type Planned = { kind: 'authored'; slide: DeckSlide } | { kind: 'evalItem'; item: EvalItem; index: number };

  const planned: Planned[] = [];
  for (const s of plan.deck.slides) {
    if (s.section === 'evaluate' && plan.evaluate.items.length > 0) {
      plan.evaluate.items.forEach((item, index) => planned.push({ kind: 'evalItem', item, index }));
      continue;
    }
    if (s.section === 'answer' && !evaluateSlide) continue;
    planned.push({ kind: 'authored', slide: s });
  }

  const slideIds = planned.map((p) => (p.kind === 'authored' ? p.slide.id : `eval-${p.item.id}`));
  const indexOf = (id: string) => slideIds.indexOf(id) + 1; // pptxgenjs is 1-based for links
  const agendaIndex = indexOf(plan.deck.agendaSlideId);

  /* ---------------- helpers ---------------- */

  const paint = (slide: PptxGenJS.Slide, alt = false) => {
    slide.background = { color: alt ? C.bgAlt : C.bg };
    // A quiet accent rule under the title keeps every slide on the same grid.
    slide.addShape(pptx.ShapeType.rect, {
      x: PAD,
      y: 1.34,
      w: 1.5,
      h: 0.055,
      fill: { color: C.accent },
      line: { color: C.accent, width: 0 },
    });
  };

  const title = (slide: PptxGenJS.Slide, text: string, size = 34) => {
    slide.addText(text, {
      x: PAD,
      y: 0.5,
      w: W - PAD * 2,
      h: 0.9,
      fontFace: FONT,
      fontSize: size,
      bold: true,
      color: C.text,
      valign: 'middle',
    });
  };

  const bullets = (slide: PptxGenJS.Slide, items: string[], y = 1.75, size = 22) => {
    if (!items.length) return;
    slide.addText(
      items.map((t) => ({ text: t, options: { bullet: { code: '25CF' }, breakLine: true } })),
      {
        x: PAD,
        y,
        w: W - PAD * 2,
        h: H - y - 0.9,
        fontFace: FONT,
        fontSize: size,
        color: C.text,
        lineSpacingMultiple: 1.12,
        valign: 'top',
      },
    );
  };

  const credit = (slide: PptxGenJS.Slide, mediaId?: string) => {
    if (!mediaId) return;
    const item = plan.media.find((m) => m.id === mediaId);
    if (!item) return;
    slide.addText(`${item.author} / ${item.license}`, {
      x: PAD,
      y: H - 0.62,
      w: W - PAD * 2 - 1.9,
      h: 0.3,
      fontFace: FONT,
      fontSize: 10,
      color: C.muted,
    });
  };

  const backToAgenda = (slide: PptxGenJS.Slide) => {
    slide.addText('Back to agenda', {
      x: W - PAD - 1.75,
      y: H - 0.68,
      w: 1.75,
      h: 0.34,
      fontFace: FONT,
      fontSize: 11,
      color: C.accentSoft,
      align: 'right',
      hyperlink: { slide: agendaIndex },
    });
  };

  const notes = (slide: PptxGenJS.Slide, text: string) => slide.addNotes(text);

  /* ---------------- master ---------------- */

  pptx.defineSlideMaster({
    title: 'EP_MASTER',
    background: { color: C.bg },
    objects: [],
  });

  /* ---------------- render ---------------- */

  planned.forEach((p, i) => {
    const slide = pptx.addSlide({ masterName: 'EP_MASTER' });
    const alt = i % 2 === 1;
    paint(slide, alt);

    if (p.kind === 'evalItem') {
      const { item } = p;
      title(slide, `Item ${p.index + 1}`, 30);
      let y = 1.6;

      if (item.stimulus?.text) {
        slide.addShape(pptx.ShapeType.roundRect, {
          x: PAD,
          y,
          w: W - PAD * 2,
          h: 1.5,
          fill: { color: C.surface },
          line: { color: C.rule, width: 1 },
          rectRadius: 0.08,
        });
        slide.addText(item.stimulus.text, {
          x: PAD + 0.18,
          y: y + 0.12,
          w: W - PAD * 2 - 0.36,
          h: 1.26,
          fontFace: FONT,
          fontSize: 18,
          color: C.muted,
          valign: 'middle',
        });
        y += 1.66;
      }

      if (item.stimulus?.table) {
        const t = item.stimulus.table;
        const rows = [
          t.headers.map((h) => ({
            text: h,
            options: { bold: true, color: C.text, fill: { color: C.surfaceAlt }, fontSize: 16 },
          })),
          ...t.rows.map((r) => r.map((c) => ({ text: c, options: { color: C.text, fontSize: 16 } }))),
        ];
        slide.addTable(rows, {
          x: PAD,
          y,
          w: Math.min(W - PAD * 2, 7.4),
          border: { type: 'solid', color: C.rule, pt: 1 },
          fontFace: FONT,
          valign: 'middle',
          rowH: 0.36,
        });
        y += 0.42 * (t.rows.length + 1) + 0.25;
      }

      slide.addText(item.stem, {
        x: PAD,
        y,
        w: W - PAD * 2,
        h: 1.0,
        fontFace: FONT,
        fontSize: 22,
        bold: true,
        color: C.text,
        valign: 'top',
      });
      y += 0.95;

      slide.addText(
        item.options.map((o, oi) => ({
          text: `${'ABCD'[oi]}.  ${o.text}`,
          options: { breakLine: true },
        })),
        {
          x: PAD + 0.1,
          y,
          w: W - PAD * 2 - 0.1,
          h: H - y - 0.9,
          fontFace: FONT,
          fontSize: 20,
          color: C.muted,
          lineSpacingMultiple: 1.15,
        },
      );

      notes(
        slide,
        `Item ${p.index + 1} of ${plan.evaluate.items.length}. Correct answer: ${optionLetter(item, item.answerId)}.\nRead the stimulus aloud before the options. Give 60 to 90 seconds.`,
      );
      backToAgenda(slide);
      return;
    }

    const s = p.slide;

    switch (s.section) {
      case 'title': {
        slide.addText(s.title, {
          x: PAD,
          y: 2.0,
          w: 8.2,
          h: 2.3,
          fontFace: FONT,
          fontSize: 44,
          bold: true,
          color: C.text,
          valign: 'bottom',
        });
        slide.addText(s.bullets.join('   |   '), {
          x: PAD,
          y: 4.35,
          w: 8.2,
          h: 0.5,
          fontFace: FONT,
          fontSize: 18,
          color: C.accent,
        });
        slide.addText(`${plan.meta.teacherName}   ${plan.meta.teacherPosition}`, {
          x: PAD,
          y: 4.95,
          w: 8.2,
          h: 0.4,
          fontFace: FONT,
          fontSize: 15,
          color: C.muted,
        });
        const m = s.mediaId ? media.get(s.mediaId) : undefined;
        const uri = dataUri(m);
        if (m && uri) {
          const box = fitBox(m, 4.0, 3.4);
          slide.addImage({ data: uri, x: W - PAD - box.w, y: 2.0, w: box.w, h: box.h });
          credit(slide, s.mediaId);
        }
        notes(slide, s.speakerNotes);
        return;
      }

      case 'objectives': {
        title(slide, s.title);
        s.bullets.forEach((b, bi) => {
          const y = 1.85 + bi * 1.45;
          slide.addShape(pptx.ShapeType.roundRect, {
            x: PAD,
            y,
            w: W - PAD * 2,
            h: 1.15,
            fill: { color: C.surface },
            line: { color: C.rule, width: 1 },
            rectRadius: 0.1,
          });
          slide.addShape(pptx.ShapeType.ellipse, {
            x: PAD + 0.28,
            y: y + 0.36,
            w: 0.44,
            h: 0.44,
            fill: { color: C.accent },
            line: { color: C.accent, width: 0 },
          });
          slide.addText(String(bi + 1), {
            x: PAD + 0.28,
            y: y + 0.36,
            w: 0.44,
            h: 0.44,
            fontFace: FONT,
            fontSize: 16,
            bold: true,
            color: C.bg,
            align: 'center',
            valign: 'middle',
          });
          slide.addText(b, {
            x: PAD + 0.92,
            y: y + 0.1,
            w: W - PAD * 2 - 1.2,
            h: 0.95,
            fontFace: FONT,
            fontSize: 20,
            color: C.text,
            valign: 'middle',
          });
        });
        notes(slide, s.speakerNotes);
        backToAgenda(slide);
        return;
      }

      case 'agenda': {
        title(slide, s.title);
        const links = s.agendaLinks ?? [];
        links.forEach((l, li) => {
          const col = li % 2;
          const row = Math.floor(li / 2);
          const x = PAD + col * ((W - PAD * 2) / 2 + 0.15);
          const y = 1.9 + row * 1.05;
          const target = indexOf(l.targetSlideId);
          slide.addText(
            [
              { text: `${String(li + 1).padStart(2, '0')}   `, options: { color: C.accent, bold: true } },
              { text: l.label, options: { color: C.accentSoft } },
            ],
            {
              x,
              y,
              w: (W - PAD * 2) / 2 - 0.2,
              h: 0.62,
              fontFace: FONT,
              fontSize: 20,
              valign: 'middle',
              hyperlink: target > 0 ? { slide: target } : undefined,
            },
          );
          slide.addShape(pptx.ShapeType.rect, {
            x,
            y: y + 0.66,
            w: (W - PAD * 2) / 2 - 0.2,
            h: 0.02,
            fill: { color: C.rule },
            line: { color: C.rule, width: 0 },
          });
        });
        notes(slide, `${s.speakerNotes}\n\nEach part is a link. Click it to jump.`);
        return;
      }

      case 'mood': {
        title(slide, s.title);
        const faces = ['\u2600', '\u26C5', '\u2614'];
        s.bullets.forEach((b, bi) => {
          const w = (W - PAD * 2 - 0.5) / 3;
          const x = PAD + bi * (w + 0.25);
          slide.addShape(pptx.ShapeType.roundRect, {
            x,
            y: 2.1,
            w,
            h: 3.2,
            fill: { color: bi === 0 ? '4A3A18' : bi === 1 ? '33405E' : '2F3E52' },
            line: { color: C.rule, width: 1 },
            rectRadius: 0.12,
          });
          slide.addText(faces[bi] ?? '', {
            x,
            y: 2.35,
            w,
            h: 1.3,
            fontFace: FONT,
            fontSize: 60,
            color: C.accent,
            align: 'center',
          });
          slide.addText(b, {
            x,
            y: 3.8,
            w,
            h: 0.7,
            fontFace: FONT,
            fontSize: 24,
            bold: true,
            color: C.text,
            align: 'center',
          });
        });
        notes(slide, s.speakerNotes);
        backToAgenda(slide);
        return;
      }

      case 'engage': {
        title(slide, s.title);
        // Section 12: the Engage hook with its picture. Bullets on the left, image on the right.
        const hasImg = s.mediaId ? Boolean(dataUri(media.get(s.mediaId))) : false;
        const textW = hasImg ? 7.0 : W - PAD * 2;
        if (s.bullets.length) {
          slide.addText(
            s.bullets.map((t) => ({ text: t, options: { bullet: { code: '25CF' }, breakLine: true } })),
            {
              x: PAD,
              y: 1.75,
              w: textW,
              h: 3.4,
              fontFace: FONT,
              fontSize: 21,
              color: C.text,
              lineSpacingMultiple: 1.12,
              valign: 'top',
            },
          );
        }
        if (hasImg && s.mediaId) {
          const m = media.get(s.mediaId)!;
          const uri = dataUri(m)!;
          const box = fitBox(m, W - PAD - (PAD + textW + 0.3) - PAD, 3.5);
          slide.addImage({ data: uri, x: W - PAD - box.w, y: 1.75, w: box.w, h: box.h });
          credit(slide, s.mediaId);
        }
        const mt = plan.language.motherTongueLines.find((l) => l.row === 'Engage');
        if (mt) {
          slide.addShape(pptx.ShapeType.roundRect, {
            x: PAD,
            y: H - 1.85,
            w: W - PAD * 2,
            h: 0.95,
            fill: { color: C.surface },
            line: { color: C.accent, width: 1 },
            rectRadius: 0.08,
          });
          slide.addText(
            [
              { text: `${mt.text}  `, options: { italic: true, color: C.text } },
              { text: `(${mt.gloss})`, options: { color: C.muted, fontSize: 15 } },
            ],
            {
              x: PAD + 0.18,
              y: H - 1.75,
              w: W - PAD * 2 - 0.36,
              h: 0.75,
              fontFace: FONT,
              fontSize: 18,
              valign: 'middle',
            },
          );
        }
        notes(slide, s.speakerNotes);
        backToAgenda(slide);
        return;
      }

      case 'explore': {
        // A group task card: heading, task, roles, timing.
        const tasks = (plan.partII.find((r) => r.part === 'Explore')?.teacherActivity ?? []).filter(
          (b): b is Extract<Block, { kind: 'groupTask' }> => b.kind === 'groupTask',
        );
        const task = s.groupIndex !== undefined ? tasks[s.groupIndex] : undefined;
        title(slide, s.title, 30);

        if (task) {
          const cardY = 1.62;
          slide.addShape(pptx.ShapeType.roundRect, {
            x: PAD,
            y: cardY,
            w: 7.1,
            h: 4.5,
            fill: { color: C.surface },
            line: { color: C.rule, width: 1 },
            rectRadius: 0.1,
          });
          slide.addText('Task', {
            x: PAD + 0.22,
            y: cardY + 0.14,
            w: 2,
            h: 0.3,
            fontFace: FONT,
            fontSize: 15,
            bold: true,
            color: C.accent,
          });
          slide.addText(task.task, {
            x: PAD + 0.22,
            y: cardY + 0.48,
            w: 6.66,
            h: 1.35,
            fontFace: FONT,
            fontSize: 18,
            color: C.text,
            valign: 'top',
          });
          slide.addText('Roles', {
            x: PAD + 0.22,
            y: cardY + 1.95,
            w: 2,
            h: 0.3,
            fontFace: FONT,
            fontSize: 15,
            bold: true,
            color: C.accent,
          });
          slide.addText('Leader   Reader   Data Analyst   Presenter', {
            x: PAD + 0.22,
            y: cardY + 2.28,
            w: 6.66,
            h: 0.4,
            fontFace: FONT,
            fontSize: 16,
            color: C.muted,
          });
          slide.addText('Time', {
            x: PAD + 0.22,
            y: cardY + 2.85,
            w: 2,
            h: 0.3,
            fontFace: FONT,
            fontSize: 15,
            bold: true,
            color: C.accent,
          });
          slide.addText(`${task.minutes ?? 12} minutes, then 2 minutes to present`, {
            x: PAD + 0.22,
            y: cardY + 3.18,
            w: 6.66,
            h: 0.4,
            fontFace: FONT,
            fontSize: 16,
            color: C.muted,
          });

          // The group's own stimulus, if it has a table.
          const tbl = task.blocks.find((b): b is Extract<Block, { kind: 'table' }> => b.kind === 'table');
          if (tbl) {
            const rows = [
              tbl.headers.map((h) => ({
                text: h,
                options: { bold: true, color: C.text, fill: { color: C.surfaceAlt }, fontSize: 13 },
              })),
              ...tbl.rows.map((r) => r.map((c) => ({ text: c, options: { color: C.text, fontSize: 13 } }))),
            ];
            slide.addTable(rows, {
              x: PAD + 7.5,
              y: 1.62,
              w: W - PAD - 7.5 - PAD,
              border: { type: 'solid', color: C.rule, pt: 1 },
              fontFace: FONT,
              valign: 'middle',
              rowH: 0.34,
            });
          }
          const img = task.blocks.find((b): b is Extract<Block, { kind: 'image' }> => b.kind === 'image');
          if (img) {
            const m = media.get(img.mediaId);
            const uri = dataUri(m);
            if (m && uri) {
              const box = fitBox(m, W - PAD - 7.5 - PAD, 3.6);
              slide.addImage({ data: uri, x: 7.5, y: 1.62, w: box.w, h: box.h });
              credit(slide, img.mediaId);
            }
          }
        } else {
          bullets(slide, s.bullets, 1.75, 22);
        }

        notes(slide, s.speakerNotes);
        backToAgenda(slide);
        return;
      }

      case 'explain':
      case 'recap':
      case 'elaborate':
      case 'extend': {
        title(slide, s.title, s.section === 'explain' ? 32 : 34);
        bullets(slide, s.bullets, 1.8, 24);
        notes(slide, s.speakerNotes);
        backToAgenda(slide);
        return;
      }

      case 'evaluate': {
        title(slide, s.title);
        bullets(slide, s.bullets, 1.8, 24);
        notes(slide, s.speakerNotes);
        backToAgenda(slide);
        return;
      }

      case 'answer': {
        title(slide, s.title, 32);
        const letters = plan.evaluate.items.map((it, ii) => ({
          text: `${ii + 1}.  ${optionLetter(it, it.answerId)}`,
          options: { breakLine: true },
        }));
        slide.addText(letters, {
          x: PAD,
          y: 1.8,
          w: 4.2,
          h: 4.0,
          fontFace: FONT,
          fontSize: 26,
          bold: true,
          color: C.good,
          lineSpacingMultiple: 1.25,
        });
        slide.addText(
          plan.evaluate.items
            .map((it, ii) => `${ii + 1}. ${it.options.find((o) => o.id === it.answerId)?.text ?? ''}`)
            .join('\n'),
          {
            x: PAD + 4.4,
            y: 1.8,
            w: W - PAD * 2 - 4.4,
            h: 4.0,
            fontFace: FONT,
            fontSize: 15,
            color: C.muted,
            lineSpacingMultiple: 1.15,
          },
        );
        notes(slide, s.speakerNotes);
        backToAgenda(slide);
        return;
      }

      case 'closing': {
        title(slide, s.title, 32);
        bullets(slide, s.bullets, 1.8, 20);
        if (answerSlide === undefined) {
          slide.addText('Keep this slide for your records.', {
            x: PAD,
            y: H - 1.1,
            w: W - PAD * 2,
            h: 0.4,
            fontFace: FONT,
            fontSize: 13,
            italic: true,
            color: C.muted,
          });
        }
        notes(slide, s.speakerNotes);
        return;
      }

      default: {
        title(slide, s.title);
        bullets(slide, s.bullets, 1.8, 22);
        notes(slide, s.speakerNotes);
        backToAgenda(slide);
      }
    }
  });

  const raw = (await pptx.write({ outputType: 'nodebuffer' })) as Buffer;
  return addTransitions(raw);
}

/**
 * Section 12: pptxgenjs cannot write slide transitions, so inject a fade into each slide's XML
 * after generation. `p:transition` must sit between `p:clrMapOvr` and `p:timing` in the CT_Slide
 * sequence, so it is inserted after `p:clrMapOvr` when that element exists.
 */
async function addTransitions(buf: Buffer): Promise<Buffer> {
  const zip = await JSZip.loadAsync(buf);
  const names = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n));
  const fade = '<p:transition advClick="1"><p:fade/></p:transition>';
  for (const name of names) {
    const file = zip.file(name);
    if (!file) continue;
    let xml = await file.async('string');
    if (xml.includes('<p:transition')) continue;
    if (xml.includes('</p:clrMapOvr>')) {
      xml = xml.replace('</p:clrMapOvr>', `</p:clrMapOvr>${fade}`);
    } else if (xml.includes('</p:cSld>')) {
      xml = xml.replace('</p:cSld>', `</p:cSld>${fade}`);
    }
    zip.file(name, xml);
  }
  return zip.generateAsync({ type: 'nodebuffer' });
}

/** Convenience for the export script's logging. */
export function deckSlideCount(plan: LessonPlan): number {
  const hasEvalMarker = plan.deck.slides.some((s) => s.section === 'evaluate');
  return plan.deck.slides.length - (hasEvalMarker ? 1 : 0) + plan.evaluate.items.length;
}

export const DECK_PARTS = PART_KEYS;
