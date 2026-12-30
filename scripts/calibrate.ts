/**
 * Calibration for the three new content checks.
 *
 * The rule from here: a validator must run clean against the golden fixture AND against every plan
 * this generator has already produced cleanly, before it is allowed to refuse anything. Those plans
 * are the calibration set. A rule that refuses one of them is wrong until proven otherwise.
 *
 * This script rebuilds the set in report-only mode (so the rules cannot poison what they are
 * measured against), then runs the three checks over fixture + set and prints a verdict.
 *
 * Usage: npx tsx scripts/calibrate.ts [--reuse]
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { LessonPlanSchema, LessonPlan } from '../src/lib/schema';
import { checkDomainFit, checkStimulusUse, checkBackReferences, CheckResult } from '../src/lib/validators';
import { generatePlan } from '../src/lib/generate';
import { CASES } from './cases.data.mjs';

// tsx does not read .env, and the generator needs the key from it.
try {
  const NL = String.fromCharCode(10);
  for (const line of readFileSync('.env', 'utf8').split(NL)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
} catch {
  console.log('NOTE: no .env found; generation will fail.');
}

// Report-only while building: the rules must not block the plans they will be judged against.
process.env.EP_SKIP_CONTENT_CHECKS = '1';

const OUT = 'out/calib';
const REUSE = process.argv.includes('--reuse');

const CHECKS: { id: string; run: (p: LessonPlan) => CheckResult }[] = [
  { id: 'content.domainFit', run: checkDomainFit },
  { id: 'content.stimulusUse', run: checkStimulusUse },
  { id: 'content.backReference', run: checkBackReferences },
];

async function planFor(id: string, inputs: Record<string, string>, decisions: unknown): Promise<LessonPlan | null> {
  const file = join(OUT, `${id}.json`);
  if (REUSE && existsSync(file)) {
    return LessonPlanSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
  }
  try {
    const res = await generatePlan({ ...(inputs as Record<string, string>), decisions } as never);
    mkdirSync(OUT, { recursive: true });
    writeFileSync(file, JSON.stringify(res.plan, null, 1));
    process.stdout.write(`${id} ok (${res.attempts} attempt(s)) `);
    return res.plan;
  } catch (err) {
    console.log(`${id} COULD NOT GENERATE: ${String(err).slice(0, 200)}`);
    return null;
  }
}

async function main() {
  const set: { name: string; plan: LessonPlan }[] = [];

  const fixturePath = 'fixtures/golden-grade10-science.json';
  if (existsSync(fixturePath)) {
    set.push({ name: 'golden fixture', plan: LessonPlanSchema.parse(JSON.parse(readFileSync(fixturePath, 'utf8'))) });
  } else {
    console.log('NOTE: fixtures/golden-grade10-science.json missing, run fixtures/build-golden.ts first.');
  }

  for (const c of CASES) {
    const p = await planFor(c.id, c.inputs, c.decisions);
    if (p) set.push({ name: c.id, plan: p });
  }

  console.log(`\nCalibration set: ${set.length} plan(s)\n`);
  console.log('plan'.padEnd(32) + CHECKS.map((c) => c.id.replace('content.', '').padStart(14)).join(''));
  let bad = 0;
  for (const { name, plan } of set) {
    const cells: string[] = [];
    for (const c of CHECKS) {
      const r = c.run(plan);
      cells.push(r.status.toUpperCase().padStart(14));
      if (r.status === 'fail') bad++;
    }
    console.log(`${name.padEnd(32)}${cells.join('')}`);
  }

  if (bad) {
    console.log('\n--- refusals against known-good plans ---');
    for (const { name, plan } of set) {
      for (const c of CHECKS) {
        const r = c.run(plan);
        if (r.status === 'fail') console.log(`\n[${name}] ${c.id}\n  ${r.detail}`);
      }
    }
    console.log(`\nCALIBRATION FAILED: ${bad} refusal(s) against known-good plans. The rules are wrong.`);
    process.exitCode = 1;
  } else {
    console.log('\nCALIBRATION PASSED: no rule refuses a known-good plan.');
  }
}

main();
