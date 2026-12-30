import { describe, expect, it } from 'vitest';
import { orderOptions } from '../src/lib/generate';

/**
 * Length ordering is mandatory (evaluate.ordering voids otherwise), but equal-length options can
 * be in any order. Alphabetical tie-breaking alone put the key on the same letter in 4 of 5 Web
 * Design items, so the tie groups rotate by a stable per-item offset.
 */
describe('option ordering', () => {
  it('keeps options shortest to longest', () => {
    const { options } = orderOptions(['bbbb', 'a', 'cccccc', 'aaa'], 0, 2);
    const lens = options.map((o) => o.text.length);
    expect(lens).toEqual([...lens].sort((a, b) => a - b));
  });

  it('spreads a tied key across letters instead of pinning it to one', () => {
    const letters: string[] = [];
    for (let item = 1; item <= 5; item++) {
      const { options, answerId } = orderOptions(['AAAA', 'BBBB', 'CCCC', 'DDDD'], 0, item);
      letters.push('ABCD'[options.findIndex((o) => o.id === answerId)]);
    }
    expect(new Set(letters).size).toBeGreaterThan(1);
  });

  it('never moves the correct answer to a different option text', () => {
    const { options, answerId } = orderOptions(['short', 'the correct answer here', 'mid one'], 1, 3);
    expect(options.find((o) => o.id === answerId)?.text).toBe('the correct answer here');
  });
});
