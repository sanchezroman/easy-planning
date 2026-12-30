/**
 * Guard probe. Forces balanceOptions to fire against the real model and prints what it writes.
 *
 * This exists because the guard's threshold equals the prompt's spread constraint, so in normal
 * operation it never fires: rewrites 0 on every case. That makes it the one component in the
 * system whose output has never been read by anyone. A unit test covers the control flow; only
 * this shows whether the distractor it writes is a different wrong statement or the old one padded.
 *
 * Scratch run. Changes no source, writes no artifact.
 *   npx tsx scripts/guard-probe.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { balanceOptions } from '../src/lib/generate';

const NL = String.fromCharCode(10);

try {
  for (const line of readFileSync('.env', 'utf8').split(NL)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
} catch {
  console.log('no .env');
}

const MODEL = process.env.LLM_MODEL ?? 'gpt-6-luna';
const BASE = process.env.LLM_BASE_URL ?? 'https://api.openai.com/v1';

async function realCall(system: string, user: string): Promise<string> {
  const res = await fetch(BASE.replace(/\/$/, '') + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + process.env.LLM_API_KEY },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });
  if (!res.ok) throw new Error('model call ' + res.status + ': ' + (await res.text()).slice(0, 200));
  const json = await res.json();
  return String(json.choices?.[0]?.message?.content ?? '');
}

async function main() {
  // Untyped on purpose: generatePlan parses this through DraftSchema itself.
  const draft = JSON.parse(readFileSync(join(process.cwd(), 'fixtures/draft-sample.json'), 'utf8')) as any;

  // Create the gap by SHORTENING the three distractors, never by padding the key. Padding the key
  // put my own filler phrase into the prompt and the model echoed it back, which made the previous
  // probe's output unreadable as evidence.
  const before: { item: number; key: string; distractors: string[] }[] = [];
  for (let i = 0; i < 3 && i < draft.evaluate.length; i++) {
    const e = draft.evaluate[i];
    const opts = e.options.map((o: string) => o.trim());
    const key = opts[e.answerIndex];
    before.push({ item: i, key, distractors: opts.filter((_: string, j: number) => j !== e.answerIndex) });
    const cut = Math.max(8, key.length - 15);
    e.options = e.options.map((o: string, j: number) => (j === e.answerIndex ? o : o.slice(0, cut)));
  }

  // Call the guard directly. It is no longer wired into generatePlan, so a probe that drove
  // generation would silently observe nothing -- which is exactly the class of bug this file exists
  // to notice.
  const ask = async (system: string, user: string) => ({
    content: await realCall(system, user),
    usage: undefined,
  });

  try {
    const res = await balanceOptions(draft, process.env.LLM_API_KEY ?? '', BASE, MODEL, ask as never);
    console.log('rewrites:', res.rewrites.length);
    for (const r of res.rewrites) {
      const b = before.find((x) => x.item === r.item);
      console.log(NL + 'ITEM ' + r.item + '  applied=' + r.applied + '  keyLen=' + r.keyLen);
      console.log('  reason       : ' + (r.reason ?? '(none)'));
      console.log('  key          : ' + (b ? b.key : '?'));
      console.log('  before       : ' + (b ? b.distractors.join('  |  ') : '?'));
      console.log('  AFTER        : ' + r.distractors.join('  |  '));
      const lens = r.distractors.map((d) => d.length);
      console.log('  lengths      : ' + lens.join(', ') + ' (target ' + r.keyLen + ' +/- 3)');
    }
  } catch (err) {
    console.log('probe failed:', String(err).slice(0, 400));
  }
}

main();
