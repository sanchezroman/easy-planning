/**
 * Export the golden fixture to the Emergency Learning Kit .docx.
 * Usage: npx tsx scripts/export-elk.ts [fixturePath] [outDir]
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LessonPlanSchema } from '../src/lib/schema';
import { buildElkDocx } from '../src/export/elk';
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
  const buf = await buildElkDocx(plan, media);

  const stamped = `${String(new Date().getMonth() + 1).padStart(2, '0')}${String(new Date().getDate()).padStart(2, '0')}${String(new Date().getFullYear()).slice(2)}`;
  const name = `ELK_G${plan.meta.gradeLevel}_${stamped}.docx`;
  const path = join(outDir, name);
  writeFileSync(path, buf);

  console.log(`wrote ${path} (${(buf.length / 1024).toFixed(0)} KB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
