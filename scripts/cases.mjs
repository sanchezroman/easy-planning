/**
 * Section 16 test harness. For each case: generate a plan, export all three files, and record the
 * validator result. Rendering and page checks are done afterwards by cases_check.py.
 *
 * Usage: node scripts/cases.mjs [id ...]   (no ids = all)
 */
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const BASE = 'http://127.0.0.1:3100';
const OUT = 'out/cases';

import { CASES } from './cases.data.mjs';

const ids = process.argv.slice(2);
const wanted = ids.length ? CASES.filter((c) => ids.includes(c.id)) : CASES;
mkdirSync(OUT, { recursive: true });
const summary = [];

for (const c of wanted) {
  const dir = join(OUT, c.id);
  mkdirSync(dir, { recursive: true });
  const started = Date.now();
  process.stdout.write(`${c.id} generate ... `);

  const gen = await fetch(`${BASE}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ inputs: c.inputs, decisions: c.decisions }),
  });
  const genBody = await gen.json();
  if (!gen.ok) {
    console.log(`FAILED ${gen.status}: ${(genBody.detail || genBody.error || '').slice(0, 300)}`);
    summary.push({ id: c.id, ok: false, status: gen.status, error: (genBody.detail || genBody.error || '').slice(0, 400) });
    continue;
  }
  const plan = genBody.plan;
  /**
   * The teacher's review tick is set before validating. Without it every plan fails review.sections,
   * which is the teacher's step and not a defect in the draft, so the gate would refuse everything
   * and measure nothing.
   */
  const keys = ['partI', 'Preliminary Activities', 'Elicit', 'Engage', 'Explore', 'Explain', 'Elaborate', 'Evaluate', 'Extend', 'appendix'];
  plan.review = { sections: keys.map((k) => ({ key: k, label: k === 'partI' ? 'Part I' : k === 'appendix' ? 'Activity Sheets' : k, reviewed: true })) };
  writeFileSync(join(dir, 'plan.json'), JSON.stringify(plan, null, 1));

  // THE GATE. The plan is validated on the server, by the same validators the export route uses,
  // and a single failed check stops the export. Nothing below this point runs for a failing plan.
  const valRes = await fetch(`${BASE}/api/validate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ plan }),
  });
  const report = await valRes.json().catch(() => ({ failed: -1, results: [] }));
  const failing = (report.results ?? []).filter((r) => r.status === 'fail').map((r) => r.id);
  const attemptLog = genBody.attemptLog ?? [];
  const balanceRewrites = genBody.balanceRewrites ?? [];
  const attempts = genBody.attempts ?? 1;

  // Persist the whole picture per case: every check, every discarded attempt and what refused it.
  writeFileSync(
    join(dir, 'checks.json'),
    JSON.stringify({ id: c.id, attempts, attemptLog, balanceRewrites, passed: report.passed, warned: report.warned, failed: report.failed, results: report.results ?? [] }, null, 1),
  );

  process.stdout.write(`ok ${Math.round((Date.now() - started) / 1000)}s `);
  if (!valRes.ok || report.failed !== 0) {
    const why = report.failed === -1 ? `validator returned ${valRes.status}` : `${report.failed} check(s) failed: ${failing.join(', ')}`;
    console.log(`REFUSED, not exported -- ${why}`);
    summary.push({ id: c.id, ok: false, refused: true, failing, attempts, attemptLog, checks: report, plan: join(dir, 'plan.json') });
    writeFileSync(join(OUT, 'summary.json'), JSON.stringify(summary, null, 1));
    continue;
  }
  process.stdout.write(`(${report.passed}p/${report.warned}w) export ... `);

  const files = {};
  for (const fmt of ['docx', 'pptx', 'elk']) {
    const r = await fetch(`${BASE}/api/export`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ plan, format: fmt }),
    });
    if (!r.ok) {
      files[fmt] = { ok: false, status: r.status, detail: (await r.text()).slice(0, 300) };
      continue;
    }
    const buf = Buffer.from(await r.arrayBuffer());
    const name = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') || '')?.[1] ?? `${c.id}.${fmt}`;
    writeFileSync(join(dir, name), buf);
    files[fmt] = { ok: true, name, kb: Math.round(buf.length / 1024) };
  }
  console.log('done');
  summary.push({
    id: c.id,
    ok: true,
    attempts,
    attemptLog,
    balanceRewrites,
    checks: { passed: report.passed, warned: report.warned, failed: report.failed },
    files,
    plan: join(dir, 'plan.json'),
  });
  writeFileSync(join(OUT, 'summary.json'), JSON.stringify(summary, null, 1));
}

writeFileSync(join(OUT, 'summary.json'), JSON.stringify(summary, null, 1));
console.log('\n--- SUMMARY ---');
let refused = 0;
for (const s of summary) {
  if (!s.ok && !s.refused) { console.log(`${s.id}: FAILED ${s.status} ${s.error}`); continue; }
  if (s.refused) { refused++; console.log(`${s.id}: REFUSED -- ${(s.failing || []).join(', ')}`); continue; }
  const f = Object.entries(s.files).filter(([, v]) => v.ok).map(([k, v]) => `${k} ${v.kb}KB`).join(', ');
  const fought = (s.attemptLog ?? []).length;
  const rw = (s.balanceRewrites ?? []).length;
  console.log(`${s.id}: ${s.checks.passed}p/${s.checks.warned}w/${s.checks.failed}f | rewrites ${rw} | attempts ${s.attempts}${fought ? ` (fought: ${(s.attemptLog ?? []).map((a) => a.refusedBy.join('+')).join(' -> ')})` : ''} | ${f}`);
}
const bad = summary.filter((s) => !s.ok).length;
console.log(`\n${summary.length} case(s): ${summary.length - bad} exported, ${refused} refused by the gate, ${bad - refused} failed to generate`);
// Non-zero when anything did not make it through, so a caller cannot mistake a refused run for a pass.
process.exitCode = bad > 0 ? 1 : 0;

