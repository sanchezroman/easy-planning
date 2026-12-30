import { describe, expect, it } from 'vitest';
import { domainOf } from '../src/config/example-domains';

/**
 * TLE is an umbrella, not a strand. Cookery, dressmaking and EIM were routed to 'ict', which told
 * the model to use code and screen layouts in a sandwich or wiring lesson. ICT is tested first so
 * "TLE - ICT" still resolves to ICT.
 */
describe('subject routing', () => {
  it('routes TLE strands away from ICT', () => {
    expect(domainOf('Cookery')).toBe('tle');
    expect(domainOf('Dressmaking')).toBe('tle');
    expect(domainOf('EIM')).toBe('tle');
    expect(domainOf('TLE')).toBe('tle');
    expect(domainOf('Home Economics')).toBe('tle');
  });

  it('still routes computer subjects to ICT', () => {
    expect(domainOf('ICT')).toBe('ict');
    expect(domainOf('TLE - ICT')).toBe('ict');
    expect(domainOf('CSS')).toBe('ict');
    expect(domainOf('HTML')).toBe('ict');
    expect(domainOf('Web Design')).toBe('ict');
    expect(domainOf('Programming Logic')).toBe('ict');
  });

  it('keeps the academic domains unchanged', () => {
    expect(domainOf('Science')).toBe('science');
    expect(domainOf('Mathematics')).toBe('mathematics');
    expect(domainOf('English')).toBe('language');
    expect(domainOf('Filipino')).toBe('language');
    expect(domainOf('Araling Panlipunan')).toBe('social-studies');
    expect(domainOf('MAPEH')).toBe('other');
  });
});
