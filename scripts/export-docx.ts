/**
 * Export the golden fixture to DOCX.
 * Usage: npx tsx scripts/export-docx.ts [fixturePath] [outDir]
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LessonPlanSchema } from '../src/lib/schema';
import { buildLessonPlanDocx } from '../src/export/docx';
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
  const missing = [...media.values()].filter((m) => m.error);
  if (missing.length) {
    console.warn(`  ${missing.length} media asset(s) could not be fetched and will render as placeholders:`, missing.map((m) => m.id).join(', '));
  }

  const buf = await buildLessonPlanDocx(plan, media);
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const name = `LP_G${plan.meta.gradeLevel}_${plan.meta.learningArea.replace(/\s+/g, '')}_${stamp}.docx`;
  const path = join(outDir, name);
  writeFileSync(path, buf);

  console.log(`wrote ${path} (${(buf.length / 1024).toFixed(0)} KB)`);
  console.log(`media embedded: ${[...media.values()].filter((m) => m.data).length}/${media.size}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
