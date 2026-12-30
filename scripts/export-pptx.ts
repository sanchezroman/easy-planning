/**
 * Export the golden fixture to PPTX.
 * Usage: npx tsx scripts/export-pptx.ts [fixturePath] [outDir]
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LessonPlanSchema } from '../src/lib/schema';
import { buildDeckPptx, deckSlideCount } from '../src/export/pptx';
import { loadMedia } from '../src/export/media';
import { validatePlan } from '../src/lib/validators';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const fixturePath = process.argv[2] ?? join(root, 'fixtures', 'golden-grade10-science.json');
const outDir = process.argv[3] ?? join(root, 'out');

async function main() {
  const plan = LessonPlanSchema.parse(JSON.parse(readFileSync(fixturePath, 'utf8')));

  const report = validatePlan(plan);
  if (!report.pass) {
    console.error('Refusing to export: validators failed.');
    for (const r of report.results.filter((x) => x.status === 'fail')) console.error(`  ${r.id}: ${r.detail}`);
    process.exit(1);
  }

  mkdirSync(outDir, { recursive: true });
  const media = await loadMedia(plan, join(root, '.tmp', 'media'));
  const buf = await buildDeckPptx(plan, media);

  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const name = `PPT_G${plan.meta.gradeLevel}_${plan.meta.learningArea.replace(/\s+/g, '')}_${stamp}.pptx`;
  const path = join(outDir, name);
  writeFileSync(path, buf);

  console.log(`wrote ${path} (${(buf.length / 1024).toFixed(0)} KB)`);
  console.log(`slides: ${deckSlideCount(plan)} (authored ${plan.deck.slides.length}, evaluate expanded to ${plan.evaluate.items.length})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
