/**
 * COT indicator sets, keyed by school year and career stage. Section 10.
 *
 * STATUS OF THIS DATA, stated plainly and shown in the admin UI:
 *
 *  - The nine indicator CODES and SHORT NAMES are corroborated. The sample lesson plan annotates
 *    against exactly this numbering and maps it identically (1 = 1.1.2, 2 = 1.4.2, 3 = 1.5.2,
 *    4 = 1.6.2, 5 = 2.1.2, 6 = 2.2.2, 8 = 3.5.2). DM 089, s. 2025 lists Annex E-1 "COT-Full
 *    Rubric (Levels 1-9)" as the authoritative source.
 *
 *  - The FULL WORDING is `unverified`. Annex E-1 is not published on the deped.gov.ph page for
 *    DM 089, which links only the 25-page memorandum; the copies located elsewhere are
 *    third-party re-uploads and were not used. See docs/POLICY_SOURCES.md section 5.1.
 *
 *  - The SCHOOL-YEAR MEMBERSHIP of this set is `unverified`. DM 089's body tables appear to
 *    assign different indicator columns to different school years, and appear to cap a single
 *    classroom observation at six indicators rather than nine. That would make a nine-indicator
 *    default wrong even though the nine codes are right. The flag is carried separately from the
 *    wording flag so that an admin clearing the wording flag does not silently clear this one.
 *
 * Until an admin confirms both flags against the official annex, the UI must not claim DepEd
 * endorsement of the set, and must show the badge described in `verificationNote`.
 */

export type WordingStatus = 'verified' | 'unverified';

export interface CotIndicator {
  number: number;
  ppstCode: string;
  shortName: string;
  /** Full official wording. Unverified until an admin confirms against Annex E-1. */
  wording: string;
  wordingStatus: WordingStatus;
  /** Whether this indicator is foregrounded by default for the Teacher I-III set. */
  defaultSelected: boolean;
  /** Where the sample lesson plan demonstrates it, if it does. */
  sampleRowsWithIndicator: string[];
}

export const COT_SET_META = {
  schoolYear: '2026-2027',
  careerStage: 'Teacher I-III',
  source:
    'DM 089, s. 2025, Annex E-1 "COT-Full Rubric (Levels 1-9)" and Annex E-2 "COT-Rating Sheet"',
  sourceUrl:
    'https://www.deped.gov.ph/2025/10/01/october-1-2025-dm-089-s-2025-guidelines-on-the-multi-year-performance-management-and-evaluation-system-for-teachers-from-school-years-2025-2026-to-2027-2028/',
  wordingStatus: 'unverified' as WordingStatus,
  setMembershipStatus: 'unverified' as const,
  verificationNote:
    'Verify the wording AND the school-year set against DM 089 Annex E-1 and the indicator tables in the memorandum body. The nine codes are corroborated by the sample lesson plan, but the set membership and the number of indicators in a single observation are not.',
} as const;

/**
 * The nine indicators. Short names are the ones the sample lesson plan uses in its annotation
 * headings, normalised. `wording` is the brief's text pending verification.
 */
export const COT_INDICATORS: CotIndicator[] = [
  {
    number: 1,
    ppstCode: '1.1.2',
    shortName: 'Content Knowledge across Curriculum',
    wording:
      'Apply knowledge of content within and across curriculum teaching areas.',
    wordingStatus: 'unverified',
    defaultSelected: true,
    sampleRowsWithIndicator: ['Explore', 'Elaborate'],
  },
  {
    number: 2,
    ppstCode: '1.4.2',
    shortName: 'Literacy and Numeracy Skills',
    wording:
      'Use a range of teaching strategies that enhance learner achievement in literacy and numeracy skills.',
    wordingStatus: 'unverified',
    defaultSelected: true,
    sampleRowsWithIndicator: ['Explore', 'Evaluate'],
  },
  {
    number: 3,
    ppstCode: '1.5.2',
    shortName: 'Critical and Creative Thinking',
    wording:
      'Apply a range of teaching strategies to develop critical and creative thinking, as well as other higher-order thinking skills.',
    wordingStatus: 'unverified',
    defaultSelected: true,
    sampleRowsWithIndicator: ['Elicit', 'Engage', 'Explain'],
  },
  {
    number: 4,
    ppstCode: '1.6.2',
    shortName: 'Proficient Use of Mother Tongue, Filipino and English',
    wording:
      'Display proficient use of Mother Tongue, Filipino and English to facilitate teaching and learning.',
    wordingStatus: 'unverified',
    defaultSelected: true,
    sampleRowsWithIndicator: ['Explain', 'Explore'],
  },
  {
    number: 5,
    ppstCode: '2.1.2',
    shortName: 'Safe and Secure Learning Environment',
    wording:
      'Establish safe and secure learning environments to enhance learning through the consistent implementation of policies, guidelines and procedures.',
    wordingStatus: 'unverified',
    defaultSelected: true,
    sampleRowsWithIndicator: ['Preliminary Activities'],
  },
  {
    number: 6,
    ppstCode: '2.2.2',
    shortName: 'Fairness, Respect and Care',
    wording:
      'Maintain learning environments that promote fairness, respect and care to encourage learning.',
    wordingStatus: 'unverified',
    defaultSelected: true,
    sampleRowsWithIndicator: ['Preliminary Activities', 'Engage', 'Explore'],
  },
  {
    number: 7,
    ppstCode: '3.2.2',
    shortName: 'Learner-Centered Culture',
    wording:
      'Establish a learner-centered culture by using teaching strategies that respond to learners\u2019 linguistic, cultural, socio-economic and religious backgrounds.',
    wordingStatus: 'unverified',
    defaultSelected: true,
    // Never annotated in the sample. Section 2A requires every generated plan to annotate it.
    sampleRowsWithIndicator: [],
  },
  {
    number: 8,
    ppstCode: '3.5.2',
    shortName: 'Culturally Appropriate Strategies for Indigenous Groups',
    wording:
      'Adapt and use culturally appropriate teaching strategies to address the needs of learners from indigenous groups.',
    wordingStatus: 'unverified',
    defaultSelected: true,
    sampleRowsWithIndicator: ['Elaborate'],
  },
  {
    number: 9,
    ppstCode: '5.3.2',
    shortName: 'Timely, Accurate and Constructive Feedback',
    wording:
      'Use strategies for providing timely, accurate and constructive feedback to improve learner performance.',
    wordingStatus: 'unverified',
    defaultSelected: true,
    // Never annotated in the sample. Section 2A requires every generated plan to annotate it.
    sampleRowsWithIndicator: [],
  },
];

/** Placement defaults from Section 6.6. The generator may vary these; coverage is what is checked. */
export const DEFAULT_PLACEMENT: Record<string, number[]> = {
  'Preliminary Activities': [2, 6, 7],
  Elicit: [3, 9],
  Engage: [4, 7, 3],
  Explore: [6, 2, 1],
  Explain: [3, 9, 4],
  Elaborate: [8, 1],
  Evaluate: [2, 3, 9],
  Extend: [1, 2],
};

export function indicatorByCode(code: string): CotIndicator | undefined {
  return COT_INDICATORS.find((i) => i.ppstCode === code);
}

export function indicatorByNumber(n: number): CotIndicator | undefined {
  return COT_INDICATORS.find((i) => i.number === n);
}

export function defaultSelectedNumbers(): number[] {
  return COT_INDICATORS.filter((i) => i.defaultSelected).map((i) => i.number);
}
