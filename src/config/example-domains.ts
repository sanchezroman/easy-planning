/**
 * Example domains. The structural half of the contamination fix.
 *
 * A lesson's worked examples have to come from the teacher's own subject and grade. The Grade 1
 * Mother Tongue case reached for price comparison, number lines and find-the-error arithmetic
 * because the prompt's examples were money-shaped regardless of subject, and nothing in code
 * refused it. Instructions do not hold; this does. `checkDomainFit` fails generation when a subject
 * uses an example it cannot own.
 */
export type Domain = 'language' | 'mathematics' | 'science' | 'social-studies' | 'ict' | 'tle' | 'other';

export function domainOf(learningArea: string): Domain {
  const a = learningArea.toLowerCase();
  if (/mother tongue|english|filipino|reading|language|literature|komunikasyon|pagbasa/.test(a)) return 'language';
  if (/math|algebra|geometry|calculus|statistics|trigonometry|arithmetic/.test(a)) return 'mathematics';
  if (/science|biology|chemistry|physics|earth|anatomy|research/.test(a)) return 'science';
  // ICT and TLE before social studies: "Home Economics" contains "economics", which the
  // social-studies rule would otherwise claim.
  // ICT before TLE: "TLE - ICT" is an ICT lesson, while plain "TLE" is not. Cookery, dressmaking
  // and EIM used to fall into 'ict' because they were TLE strands, which told the model to use
  // code and screen layouts in a sandwich or wiring lesson.
  if (/ict|computer|programming|coding|css|html|web design|web development|java|python/.test(a)) return 'ict';
  if (/cookery|dressmaking|beauty|bread|pastry|housekeeping|eim|welding|carpentry|plumbing|tle|tvl|home economics|industrial arts/.test(a)) return 'tle';
  if (/araling|social|history|economics|geography|ap\b/.test(a)) return 'social-studies';
  return 'other';
}

/**
 * What each domain must NOT reach for.
 *
 * For a numerate subject the problem is not the token type. Money and tables are perfectly
 * mathematical. The problem is whether the SCENARIO belongs to the competency being taught: a lesson
 * on place value that runs on canteen prices has imported a comparison task, and a lesson on
 * functions that runs on a fare table is fine only if the function is what is being taught. So the
 * mathematics rules forbid framings from other subjects, not numbers.
 */
export const FORBIDDEN: Record<Domain, { pattern: RegExp; why: string }[]> = {
  language: [
    { pattern: /\u20b1|PHP\s?\d|\bpeso\b/i, why: 'money amounts' },
    { pattern: /number line/i, why: 'number lines' },
    { pattern: /\b(price|presyo|fare|plete|per kilo|kilo)\b/i, why: 'price or fare comparison' },
    { pattern: /\b(absolute value|place value)\b/i, why: 'place-value arithmetic' },
    { pattern: /\b(percent|graph|table of figures)\b/i, why: 'data handling' },
  ],
  mathematics: [
    // Not a token list: these are framings that carry a different subject's task with them.
    { pattern: /\b(stanza|essay|character in the story|plot of the story|narrator)\b/i, why: 'literary framing' },
    { pattern: /\b(revolution|colonial|treaty|barangay council|ordinance)\b/i, why: 'historical or civic framing' },
    { pattern: /\b(photosynthesis|ecosystem|organ system|cell membrane)\b/i, why: 'biological framing' },
  ],
  science: [
    // A number line is NOT contamination in science: plotting temperatures, masses or readings on a
    // line is ordinary data work, and the Grade 10 Science case was refused for doing exactly that.
    { pattern: /\b(stanza|essay|character in the story|narrator|literary analysis)\b/i, why: 'literary framing' },
    { pattern: /\b(revolution|colonial|treaty|ordinance)\b/i, why: 'historical or civic framing' },
  ],
  'social-studies': [
    // Only unambiguous mathematics apparatus. "Number" alone is ordinary English and must not trip
    // this: a social-studies lesson may say "a number of families" all day.
    { pattern: /\bnumber line\b|\babsolute value\b|\bplace value\b|\bbundle sticks?\b/i, why: 'mathematics apparatus' },
    { pattern: /\b(solve for x|simplify the expression|factor the polynomial)\b/i, why: 'algebra exercises' },
  ],
  ict: [
    { pattern: /\b(stanza|essay|character in the story)\b/i, why: 'literary framing' },
  ],
  tle: [
    // Cookery, dressmaking and the industrial-arts strands are not computer lessons. Only the
    // unambiguous literary frame is foreign here; tools, ingredients and procedures are its own.
    { pattern: /\b(stanza|essay|character in the story|narrator)\b/i, why: 'literary framing' },
  ],
  other: [],
};

/** Guidance the prompt shows the model, derived from the same table the gate enforces. */
export function exampleGuidance(learningArea: string, gradeLevel: string): string {
  const d = domainOf(learningArea);
  const g = Number(gradeLevel) || 0;
  const forbidden = FORBIDDEN[d];
  if (d === 'language') {
    return [
      `This is a LANGUAGE lesson at Grade ${gradeLevel}. Worked examples must be language: a heard`,
      'sentence, a spoken answer, a short text, a word, a picture prompt, a story character, a name.',
      g <= 3
        ? 'At this grade the examples are SPOKEN and heard, not read: one short sentence, one idea, no numbers above ten, no money, no graphs.'
        : 'At this grade the examples are short written texts and spoken exchanges.',
      `Never reach for ${forbidden.map((f) => f.why).join(', ')}. Those belong to another subject.`,
    ].join(' ');
  }
  if (d === 'mathematics') {
    return [
      `This is a MATHEMATICS lesson at Grade ${gradeLevel}. Worked examples must be quantities,`,
      'measurements, shapes, tables of figures or money, at the magnitudes this grade handles.',
      g <= 3
        ? 'At this grade keep every amount at four digits or fewer and keep the arithmetic to one step.'
        : 'At this grade multi-step work is allowed, but every step must be shown.',
    ].join(' ');
  }
  if (d === 'science') {
    return [
      `This is a SCIENCE lesson at Grade ${gradeLevel}. Worked examples must be observations,`,
      'measurements with units, records, specimens, photographs or experimental results. Money may',
      'appear only as a cost, never as the object of study.',
    ].join(' ');
  }
  if (d === 'social-studies') {
    return [
      `This is a SOCIAL STUDIES lesson at Grade ${gradeLevel}. Worked examples must be events,`,
      'documents, news reports, maps, people, communities or policies.',
    ].join(' ');
  }
  if (d === 'ict') {
    return [
      `This is an ICT lesson at Grade ${gradeLevel}. Worked examples must be code, markup, screen`,
      'layouts, files, units or devices.',
    ].join(' ');
  }
  if (d === 'tle') {
    return [
      `This is a TLE lesson at Grade ${gradeLevel}. Worked examples must be the tools, equipment,`,
      'ingredients, materials, procedures and safety practices of the strand being taught.',
    ].join(' ');
  }
  return `Worked examples must come from ${learningArea} at Grade ${gradeLevel}, not from another subject.`;
}
