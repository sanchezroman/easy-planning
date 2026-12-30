/**
 * Replay a saved draft through assembly and run the REAL validators on the result.
 *
 * The draft capture writes one file per refused attempt, so a failure that could not be reproduced
 * from a fixture can now be replayed exactly. validatePlan is stubbed during generation only so the
 * loop returns on the first attempt; the report printed below is the real one.
 *
 *   npx tsx scripts/replay-draft.ts out/drafts/<file>.json [...]
 */
import { readFileSync } from 'node:fs';
import { generatePlan } from '../src/lib/generate';
import { validatePlan } from '../src/lib/validators';
import { CASES } from './cases.data.mjs';

const NL = String.fromCharCode(10);
try {
  for (const line of readFileSync('.env', 'utf8').split(NL)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
} catch {
  console.log('no .env');
}
process.env.LLM_API_KEY = process.env.LLM_API_KEY ?? 'unused';

async function main() {
  const caseId = process.env.REPLAY_CASE ?? 'g1-mt';
  const c = (CASES as { id: string; inputs: Record<string, string>; decisions: unknown }[]).find(
    (x) => x.id === caseId,
  );
  if (!c) throw new Error('no such case: ' + caseId);
  const input = { ...c.inputs, decisions: c.decisions } as never;

  for (const f of process.argv.slice(2)) {
    const raw = readFileSync(f, 'utf8');
    console.log(NL + '=== ' + f + ' ===');
    try {
      const res = await generatePlan(input, {
        callModel: (async () => ({ content: raw, usage: undefined })) as never,
        validatePlan: (() => ({ results: [], pass: true, clean: true, failed: 0, warned: 0 })) as never,
        verifyReferences: (async (refs: { title: string; publisher: string; url: string }[]) => ({
          kept: refs.map((r) => ({ ...r, accessed: '2026-11-26' })),
          dropped: [] as string[],
        })) as never,
      });

      const report = validatePlan(res.plan);
      for (const r of report.results) {
        if (r.id.startsWith('language.')) {
          console.log('  ' + r.id + '  ' + r.status + '  | ' + String(r.detail).slice(0, 320));
        }
      }
      const rec = res.plan.language.motherTongueLines;
      console.log('  recorded lines: ' + rec.length);
      for (const l of rec) console.log('    [' + l.row + '] ' + l.text.slice(0, 90));

      // Ground truth: what the assembled rows actually say, so a "missing" line can be located
      // rather than assumed absent.
      const flat = (blocks: { runs?: { text: string }[]; task?: string; heading?: string }[]) =>
        blocks.map((b) => (b.runs ?? []).map((r) => r.text).join('') || b.task || b.heading || '').join(' | ');
      for (const row of res.plan.partII) {
        const t = flat(row.teacherActivity as never);
        const s = flat(row.studentActivity as never);
        if (/sin-o|ako si|pila ka/i.test(t + s) || row.part === 'Engage') {
          console.log('  ROW ' + row.part);
          console.log('    teacher: ' + t.slice(0, 200));
          console.log('    student: ' + s.slice(0, 200));
        }
      }
    } catch (err) {
      console.log('  replay threw: ' + String(err).slice(0, 260));
    }
  }
}

main();
