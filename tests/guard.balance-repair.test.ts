import { describe, expect, it } from 'vitest';
import { balanceOptions } from '../src/lib/generate';

/**
 * The gate fails when the correct answer is the strictly longest option in more than 40% of items,
 * because length-ordering then lands every key in the same slot. balanceOptions is called from the
 * retry loop with margin 0 and requireNotLongest set, so it must fire on a one-character excess and
 * must leave the key untouched.
 */
describe('balanceOptions repair path', () => {
  const draft = {
    evaluate: [
      {
        stem: 'Which instrument belongs to the gamelan?',
        options: ['Gong', 'Ken', 'Bon', 'Sul'],
        answerIndex: 0,
      },
    ],
  } as never;

  it('fires on a one-character excess and never moves the key', async () => {
    const calls: string[] = [];
    const stub = async (_system: string, user: string) => {
      calls.push(user);
      return {
        content: JSON.stringify({ fixes: [{ item: 0, distractors: ['Kendang', 'Suling', 'Bonang'] }] }),
        usage: undefined,
      };
    };

    const { draft: after, rewrites } = await balanceOptions(draft, 'k', 'b', 'm', stub as never, 0, true);
    const item = (after as { evaluate: { options: string[]; answerIndex: number }[] }).evaluate[0];

    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('the key must not be the longest option');
    expect(rewrites).toHaveLength(1);
    expect(rewrites[0].applied).toBe(true);
    expect(item.options[item.answerIndex]).toBe('Gong');

    const distractors = item.options.filter((_, j) => j !== item.answerIndex);
    expect(Math.max(...distractors.map((d) => d.length))).toBeGreaterThanOrEqual('Gong'.length);
  });

  it('does not fire when the excess is below the default margin', async () => {
    const stub = async () => {
      throw new Error('the model must not be called');
    };
    const { rewrites } = await balanceOptions(draft, 'k', 'b', 'm', stub as never);
    expect(rewrites).toHaveLength(0);
  });
});
