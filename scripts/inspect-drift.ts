import { readFileSync } from 'node:fs';
import { generatePlan } from '../src/lib/generate';
import { validatePlan } from '../src/lib/validators';
import { CASES } from './cases.data.mjs';

for (const line of readFileSync('.env', 'utf8').split('\n')) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m) process.env[m[1]] = m[2].trim();
}
process.env.LLM_API_KEY = process.env.LLM_API_KEY ?? 'stub';

async function main() {
  const file = process.argv[2];
  const raw = readFileSync(file, 'utf8');
  const c = CASES.find((x: { id: string }) => x.id === 'g9-ict') ?? CASES[0];
  const res = await generatePlan(
    { ...c.inputs, decisions: c.decisions } as never,
    {
      callModel: (async () => ({ content: raw, usage: undefined })) as never,
      validatePlan: (() => ({ results: [], pass: true, clean: true, failed: 0, warned: 0 })) as never,
      verifyReferences: (async (refs: { title: string; publisher: string; url: string }[]) => ({
        kept: refs.map((r) => ({ ...r, accessed: '2026-11-26' })),
        dropped: [],
      })) as never,
    },
  );
  const plan = res.plan as never as { partI: { keyTerms: string[] } };
  console.log('keyTerms:', plan.partI.keyTerms);
  const rep = validatePlan(res.plan);
  for (const r of rep.results) {
    if (r.id === 'consistency.drift' || r.id === 'consistency.structure') {
      console.log(r.id, r.status, '|', String(r.detail).slice(0, 400));
    }
  }
}
main();
