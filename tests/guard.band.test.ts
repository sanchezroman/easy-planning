import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { balanceOptions } from '../src/lib/generate';

const raw = JSON.parse(readFileSync(join(process.cwd(), 'fixtures/draft-sample.json'), 'utf8'));

// Shorten item 0's distractors so the key beats them by ~15 characters and the guard must fire.
const draft = JSON.parse(JSON.stringify(raw));
const item = draft.evaluate[0];
const keyIdx: number = item.answerIndex;
const keyText: string = item.options[keyIdx];
const cut = (o: string) => o.slice(0, Math.max(8, keyText.length - 15));
const originals: string[] = item.options.filter((_: string, j: number) => j !== keyIdx).map(cut);
item.options = item.options.map((o: string, j: number) => (j === keyIdx ? o : cut(o)));

// Ten characters beyond the KEY, which is what "out of band" means. Building it from the shortened
// distractor produced key length - 1: a one-character difference the band rightly accepts.
const outOfBand = originals.map((d: string) => d + 'z'.repeat(Math.max(0, keyText.length + 10 - d.length)));

const fakeAsk = async (_system: string, user: string) => {
  if (user.includes('REPLACE the three distractors')) {
    return { content: JSON.stringify({ fixes: [{ item: 0, distractors: outOfBand }] }), usage: undefined };
  }
  return { content: JSON.stringify(draft), usage: undefined };
};

describe('length band enforcement', () => {
  // Called directly. balanceOptions is no longer wired into generatePlan, so this is the only place
  // the count-parity and band rules still run -- which is why the call site removal kept the
  // function exported rather than deleting it.
  it('rejects a rewrite 10 characters out of band and keeps the drafted distractors', async () => {
    const { draft: after, rewrites } = await balanceOptions(
      draft as never,
      'test-key',
      'http://localhost',
      'test-model',
      fakeAsk as never,
    );

    const kept = after.evaluate[0].options.filter((_: string, j: number) => j !== keyIdx);
    for (const bad of outOfBand) expect(kept).not.toContain(bad);
    expect(kept).toEqual(originals);

    const rec = rewrites.find((r) => r.item === 0);
    expect(rec).toBeDefined();
    expect(rec!.applied).toBe(false);
    expect(rec!.reason).toMatch(/length band/);
    expect(rec!.before).toEqual(originals);
  }, 20000);
});
