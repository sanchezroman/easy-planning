import { readFileSync } from 'node:fs';
import { generatePlan } from '../src/lib/generate';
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
process.env.EP_CAPTURE_DRAFT = '1';

async function main() {
  const c = CASES.find((x: { id: string }) => x.id === 'g11-core') ?? CASES[0];
  const r = await generatePlan({ ...(c.inputs as Record<string, string>), decisions: c.decisions } as never);
  console.log('captured draft from', c.id, 'attempts', r.attempts);
}

main().catch((e) => {
  console.log('capture failed:', String(e).slice(0, 300));
  process.exitCode = 1;
});
