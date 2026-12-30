import { describe, it, expect } from 'vitest';
import { parseKeyTerms } from '../src/lib/generate';

/**
 * Both strings are the real concepts fields from scripts/cases.data.mjs.
 *
 * The failure was not the drift check reading too literally: it was this parse turning a guidance
 * sentence into key terms. "evidence. The Mauna Loa record" cannot appear in any lesson.
 */
describe('key terms parsing', () => {
  it('does not turn a guidance sentence into a term (g10-science)', () => {
    const terms = parseKeyTerms(
      'carbon dioxide, sea ice, evidence. The Mauna Loa record, the global temperature table, and the Arctic photographs.',
    );
    expect(terms).toEqual(['carbon dioxide', 'sea ice', 'evidence']);
    for (const t of terms) {
      expect(t).not.toMatch(/\./);
      expect(t.toLowerCase().startsWith('and ')).toBe(false);
    }
  });

  it('keeps the term that sat in front of the guidance sentence (g9-ict)', () => {
    const terms = parseKeyTerms(
      'font-family, font-size, font-weight, line-height, readability. Use the school website mock-up on paper.',
    );
    // The old comma-only split produced "readability. Use the school website mock-up on paper", which
    // exceeded 40 characters and was dropped — losing a real term without saying so.
    expect(terms).toContain('readability');
    expect(terms).toHaveLength(5);
  });

  it('leaves a plain comma list alone', () => {
    expect(parseKeyTerms('function, relation, domain, range, piecewise function')).toEqual([
      'function',
      'relation',
      'domain',
      'range',
      'piecewise function',
    ]);
  });
});
