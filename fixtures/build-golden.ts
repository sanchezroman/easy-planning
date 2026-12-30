/**
 * Builds fixtures/golden-grade10-science.json for schema 1.1.0.
 *
 * This is the Grade 10 Science plan from the sample, rebuilt to the contract with every known gap
 * in Section 2A of the brief fixed:
 *   - indicators 7 and 9 are annotated (the sample never annotates them)
 *   - the Extend row has a student activity and an annotation
 *   - every spoken line is quoted, every action parenthesised, via explicit `role`
 *   - Evaluate items are ordered by option length in code, no "all of the above", two
 *     stimulus-based items, every item mapped to an objective
 *   - the activity sheets the plan promises actually exist, one per Explore group task, and
 *     they carry the same data tables the group saw (not flattened prose)
 *   - the rubric is a real table, not a bitmap
 *   - an inline image block sits in Elicit with its 7 pt source line
 *
 * Run: npx tsx fixtures/build-golden.ts
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  LessonPlan,
  LessonPlanSchema,
  Block,
  TableBlockParsed,
  Row,
  Annotation,
  EvalItem,
  PART_KEYS,
} from '../src/lib/schema';
import { validatePlan, orderOptions } from '../src/lib/validators';

const here = dirname(fileURLToPath(import.meta.url));

/* ------------------------------------------------------------------ */
/* Small builders                                                      */
/* ------------------------------------------------------------------ */

const p = (text: string, extra: Partial<Extract<Block, { kind: 'para' }>> = {}): Block => ({
  kind: 'para',
  runs: [{ text }],
  ...extra,
});
const speech = (text: string) => p(`"${text}"`, { role: 'speech' });
const action = (text: string) => p(`(${text})`, { role: 'action' });
/** A line the learner says aloud. Quoted, because every spoken student line must be quoted. */
const answer = (text: string) => p(`"${text}"`, { role: 'speech' });
/** A line the learner writes on paper rather than says. Not quoted. */
const written = (text: string) => p(text, { role: 'answer' });
const heading = (text: string) => p(text, { role: 'heading', bold: true });
const instruction = (text: string) => p(text, { role: 'instruction' });
const bold = (text: string): Block => ({ kind: 'para', runs: [{ text, bold: true }], role: 'heading' });

const ann = (n: number, code: string, name: string, body: string): Annotation => ({
  indicatorNumber: n,
  ppstCode: code,
  shortName: name,
  body,
});

/* ------------------------------------------------------------------ */
/* Media. Real, openly licensed, verified reachable (HTTP 200).        */
/* ------------------------------------------------------------------ */

const media = [
  {
    id: 'arctic-ice-shrinks',
    url: 'https://upload.wikimedia.org/wikipedia/commons/3/37/Arctic_Sea_Ice_Shrinks.jpg',
    author: 'NASA Goddard Space Flight Center Scientific Visualization Studio',
    license: 'Public domain (NASA)',
    licenseUrl: 'https://commons.wikimedia.org/wiki/File:Arctic_Sea_Ice_Shrinks.jpg',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Arctic_Sea_Ice_Shrinks.jpg',
    altText: 'Two satellite views of Arctic sea ice side by side, showing the white ice area smaller in the later year.',
    caption: 'Arctic sea ice at its yearly minimum, earlier year on the left and later year on the right.',
    longSidePx: 670,
  },
  {
    id: 'arctic-ice-comparison',
    url: 'https://upload.wikimedia.org/wikipedia/commons/b/b1/Arctic_Sea_Ice_Minimum_Comparison.png',
    author: 'Jesse Allen, NASA Earth Observatory',
    license: 'Public domain (NASA)',
    licenseUrl: 'https://commons.wikimedia.org/wiki/File:Arctic_Sea_Ice_Minimum_Comparison.png',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Arctic_Sea_Ice_Minimum_Comparison.png',
    altText: 'Comparison image of the Arctic sea ice minimum in two different years, with the smaller ice extent outlined.',
    caption: 'Arctic sea ice minimum, two years compared.',
    longSidePx: 1005,
  },
  {
    id: 'arctic-mosaic',
    url: 'https://upload.wikimedia.org/wikipedia/commons/8/8c/Mosaic_of_the_Arctic.jpg',
    author: 'NASA',
    license: 'Public domain (NASA)',
    licenseUrl: 'https://commons.wikimedia.org/wiki/File:Mosaic_of_the_Arctic.jpg',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Mosaic_of_the_Arctic.jpg',
    altText: 'Satellite mosaic of the Arctic showing white sea ice across the polar ocean.',
    caption: 'Satellite mosaic of the Arctic Ocean.',
    longSidePx: 5000,
  },
];

/* ------------------------------------------------------------------ */
/* References                                                          */
/* ------------------------------------------------------------------ */

const references = [
  {
    title: 'Evidence: How Do We Know Climate Change Is Real?',
    publisher: 'NASA Global Climate Change',
    url: 'https://climate.nasa.gov/evidence/',
    accessed: '2026-11-25',
  },
  {
    title: 'Climate Change 2021: The Physical Science Basis, Summary for Policymakers (AR6)',
    publisher: 'Intergovernmental Panel on Climate Change',
    url: 'https://www.ipcc.ch/report/ar6/wg1/chapter/summary-for-policymakers/',
    accessed: '2026-11-25',
  },
  {
    title: 'Trends in Atmospheric Carbon Dioxide, Mauna Loa',
    publisher: 'NOAA Global Monitoring Laboratory',
    url: 'https://gml.noaa.gov/ccgg/trends/',
    accessed: '2026-11-25',
  },
  {
    title: 'The Keeling Curve',
    publisher: 'Scripps Institution of Oceanography, UC San Diego',
    url: 'https://keelingcurve.ucsd.edu/',
    accessed: '2026-11-25',
  },
  {
    title: 'Climate Change: Global Temperature',
    publisher: 'NOAA Climate.gov',
    url: 'https://www.climate.gov/news-features/understanding-climate/climate-change-global-temperature',
    accessed: '2026-11-25',
  },
  {
    title: 'Grade 10 Science Learner\u2019s Material',
    publisher: 'Department of Education, Philippines',
    url: 'https://deped.gov.ph',
    accessed: '2026-11-25',
  },
];

/** Learner-facing sources for the ELK. Short, and all reachable by a parent. */
const elkReferences = [
  {
    title: 'Evidence: How Do We Know Climate Change Is Real?',
    publisher: 'NASA Global Climate Change',
    url: 'https://climate.nasa.gov/evidence/',
    accessed: '2026-11-25',
  },
  {
    title: 'Trends in Atmospheric Carbon Dioxide, Mauna Loa',
    publisher: 'NOAA Global Monitoring Laboratory',
    url: 'https://gml.noaa.gov/ccgg/trends/',
    accessed: '2026-11-25',
  },
];

/* ------------------------------------------------------------------ */
/* Part I                                                              */
/* ------------------------------------------------------------------ */

const partI = {
  topic: 'Evidence of Global Warming and Climate Change',
  contentStandard:
    'Climate change and its impacts on the environment and people pose serious challenges which require solutions and action at local and global levels.',
  contentStandardStatus: 'official' as const,
  learningCompetency: 'Identify evidence of global warming and climate change.',
  keyTerms: ['carbon dioxide', 'sea ice', 'evidence'],
  objectives: [
    {
      domain: 'K' as const,
      text: 'Identify three lines of scientific evidence that global warming is happening.',
      alignedToCompetency: true,
    },
    {
      domain: 'S' as const,
      text: 'Interpret a carbon dioxide table and a temperature table to describe the direction and the rate of change.',
      alignedToCompetency: true,
    },
    {
      domain: 'A' as const,
      text: 'Write one measurable pledge that lowers greenhouse gas emissions at home or in school.',
      alignedToCompetency: true,
    },
  ],
  learningMaterials: [
    'Activity Sheets',
    'Printed data tables for the four groups',
    'Arctic sea ice photographs',
    'Manila paper',
    'Markers',
    'Ruler',
    'Rubric',
  ],
  learningResources: references,
};

/* ------------------------------------------------------------------ */
/* Tables                                                              */
/* ------------------------------------------------------------------ */

const co2Table: TableBlockParsed = {
  kind: 'table',
  renderAs: 'table',
  headers: ['Year', 'Carbon dioxide (ppm)'],
  rows: [
    ['1960', '317'],
    ['1980', '339'],
    ['2000', '369'],
    ['2020', '414'],
  ],
  widthsIn: [1.1, 1.9],
  headerFill: 'FFF2CC',
  headerTextWhite: false,
  fontSizePt: 9,
  firstColBold: true,
  caption: 'Atmospheric carbon dioxide at Mauna Loa, selected years (NOAA Global Monitoring Laboratory).',
};

const tempTable: TableBlockParsed = {
  kind: 'table',
  renderAs: 'table',
  headers: ['Decade', 'Anomaly (\u00B0C)'],
  rows: [
    ['1960 to 1969', '0.03 below average'],
    ['1980 to 1989', '0.19 above average'],
    ['2000 to 2009', '0.61 above average'],
    ['2010 to 2019', '0.95 above average'],
  ],
  widthsIn: [1.2, 1.7],
  headerFill: 'FFF2CC',
  headerTextWhite: false,
  fontSizePt: 9,
  firstColBold: true,
  caption: 'Global average surface temperature anomaly by decade (NASA GISS, as reported by NOAA Climate.gov).',
};

const rubricBlock: Block = {
  kind: 'rubric',
  heading: 'Rubric for the group presentation',
  // Four levels, not five: at 7 pt inside a 3.2 in cell, a fifth column narrowed every level to
  // about 0.4 in and LibreOffice broke words mid-syllable ("contribu|te"). Four levels keep the
  // cells wide enough to set whole words. Gate C finding 3.
  levels: [1, 2, 3, 4],
  fontSizePt: 7,
  criteria: [
    {
      name: 'Accuracy',
      descriptors: ['No value correct', 'One value correct', 'Most values correct', 'All values correct'],
    },
    {
      name: 'Evidence',
      descriptors: ['Opinion only', 'Points at table', 'Uses one number', 'Uses two numbers'],
    },
    {
      name: 'Collaboration',
      descriptors: ['One does all', 'Two work, others watch', 'Most contribute', 'All contribute'],
    },
    {
      name: 'Clarity',
      descriptors: ['Cannot be heard', 'Reads the paper', 'Explains part only', 'Explains clearly'],
    },
  ],
};

/* ------------------------------------------------------------------ */
/* Group tasks. Ordered Block[] stimulus, so a task can show an image,  */
/* then a table, then a paragraph, in any order.                        */
/* ------------------------------------------------------------------ */

const taskG1 = {
  kind: 'groupTask' as const,
  heading: 'Group 1: Reading the Carbon Dioxide Record',
  task: 'Study the table of carbon dioxide measured at Mauna Loa. Describe the direction of the change and estimate how much the value rose between 1960 and 2020.',
  blocks: [co2Table as Block],
  guideQuestions: [
    'In which year was the carbon dioxide value lowest, and what was it?',
    'By how much did the value rise from 1960 to 2020?',
    'Is the rise steady, or is it getting faster? Point to the numbers that support your answer.',
  ],
  minutes: 12,
};

const taskG2 = {
  kind: 'groupTask' as const,
  heading: 'Group 2: Reading the Temperature Record',
  task: 'Study the table of the global average temperature anomaly by decade. Say whether each decade is warmer or cooler than the 20th century average, and describe the trend.',
  blocks: [tempTable as Block],
  guideQuestions: [
    'Which decade was the warmest, and how far above the average was it?',
    'Compare the 1980s with the 2010s. How much did the anomaly change?',
    'Does the temperature record move in the same direction as the carbon dioxide record? Explain.',
  ],
  minutes: 12,
};

const taskG3 = {
  kind: 'groupTask' as const,
  heading: 'Group 3: Reading the Ice Record',
  task: 'Compare the two satellite views of Arctic sea ice. Describe what changed between the two years and connect the change to the temperature record you have just seen.',
  blocks: [{ kind: 'image' as const, mediaId: 'arctic-ice-comparison', widthIn: 2.4 } as Block],
  guideQuestions: [
    'What is the white area in both images?',
    'Describe the difference in the white area between the two images.',
    'Which of the first three records best explains the change you see, and why?',
  ],
  minutes: 12,
};

const taskG4 = {
  kind: 'groupTask' as const,
  heading: 'Group 4: Reading the Local Record',
  task: 'Read the short account of the barangay record below. List two changes the community has noticed, and say whether these changes match the global records.',
  blocks: [
    p(
      'Barangay record, as recalled by the barangay health worker and two farmers in November 2026. The rainy season used to begin in the last week of May, and now it often begins in the middle of June. The residents also report that afternoon heat in April feels stronger than it did twenty years ago, and that two wells in the barangay now run low by March instead of May.',
      { italic: true },
    ) as Block,
  ],
  guideQuestions: [
    'Which two changes does the barangay record describe?',
    'Which of these changes is about temperature, and which is about rainfall?',
    'Do these local observations agree or disagree with the global records? Quote one number to support your answer.',
  ],
  minutes: 12,
};

/* ------------------------------------------------------------------ */
/* Part II                                                             */
/* ------------------------------------------------------------------ */

const rows: Row[] = [
  {
    part: 'Preliminary Activities',
    teacherActivity: [
      heading('1. Prayer and Greetings'),
      speech(
        'Good morning, Grade 10. Let us begin with a short moment of prayer. You may pray in the way of your own faith, or we may keep a moment of silence together.',
      ),
      speech('Thank you. Please take your seats.'),
      heading('2. Checking of Attendance'),
      speech('Class secretary, please tell us who is absent today.'),
      heading('3. Classroom Rules and Environment Check'),
      speech(
        'Please arrange your chairs, keep your phones inside your bags, and check that the floor around you is clear. We will move between group stations later, so the walkways have to stay open.',
      ),
      heading('4. Mood Check'),
      instruction('(Teacher draws three weather symbols on the board: a sun, a sun behind a cloud, and a rain cloud.)'),
      speech(
        'Point to the symbol that matches your emotional weather today. Are you sunny, partly cloudy, or rainy? There is no wrong answer.',
      ),
    ],
    studentActivity: [
      action('One learner leads the prayer. The class bows their heads or keeps silent.'),
      speech('Good morning, Ma\u2019am!'),
      action('Learners arrange their chairs, keep their phones, and check the floor around their desks.'),
      answer('Sunny, Ma\u2019am.'),
      answer('Partly cloudy, Ma\u2019am, because I am a little tired.'),
      action('Learners raise a hand or point to the symbol that matches how they feel.'),
    ],
    annotations: [
      ann(
        5,
        '2.1.2',
        'Safe and Secure Learning Environment',
        'The routines follow a fixed order the class already knows: prayer, attendance, rules, mood check. Because the sequence is predictable, learners settle quickly and the walkways stay clear for the group work later in the lesson.',
      ),
      ann(
        6,
        '2.2.2',
        'Fairness, Respect and Care',
        'The mood check gives every learner the same chance to be noticed without being singled out. A learner may answer "rainy" and the teacher accepts it without asking for a reason in front of the class.',
      ),
      ann(
        7,
        '3.2.2',
        'Learner-Centered Culture',
        'Learners answer the mood check in whichever language feels natural to them, and the teacher draws the symbols instead of using one cultural reference, so learners from different backgrounds read the same chart.',
      ),
    ],
  },
  {
    part: 'Elicit',
    teacherActivity: [
      speech(
        'Before we begin, let us look back at what we discussed last meeting. We talked about how heat is transferred and how the atmosphere keeps the Earth warm.',
      ),
      instruction('(Teacher shows the Arctic sea ice photograph.)'),
      { kind: 'image', mediaId: 'arctic-ice-shrinks', widthIn: 3.0 },
      speech('What do you notice in this photograph? What is happening to the white area?'),
      speech('Very good. Now, what do you think causes the ice to shrink?'),
      speech('That is a reasonable guess. Let us keep that idea and test it with real measurements today.'),
    ],
    studentActivity: [
      answer('The white part is the ice, Ma\u2019am, and it looks smaller than before.'),
      answer('Because the Earth is getting hotter.'),
      answer('Maybe the water is warmer now, so the ice melts faster.'),
      action('Several learners copy the question into their notebooks.'),
    ],
    annotations: [
      ann(
        3,
        '1.5.2',
        'Critical and Creative Thinking',
        'The teacher asks an open question about a photograph before giving any term. Learners compare, infer and predict instead of recalling a definition, and the second question pushes them from observation to cause.',
      ),
      ann(
        9,
        '5.3.2',
        'Timely, Accurate and Constructive Feedback',
        'Each answer is acknowledged at once and the useful part is named, as in "that is a reasonable guess". The teacher also says the idea will be tested, so learners know their thinking is being used rather than merely praised.',
      ),
    ],
  },
  {
    part: 'Engage',
    teacherActivity: [
      speech(
        'Sang bata pa ako, kon Disyembre, malamig gid ang hangin diri sa aton. (When I was a child, the air here in December was really cold.)',
      ),
      speech('Kamo, ano ang nabatyagan ninyo sa panahon subong? (You, what do you notice about the weather now?)'),
      instruction('(Teacher writes two claims on the board.)'),
      {
        kind: 'table',
        headers: ['Claim', 'What the learner says'],
        rows: [
          ['Student A', '"The Earth is getting warmer because today is very hot."'],
          ['Student B', '"The Earth is getting warmer because temperature records show a slow rise over many decades."'],
        ],
        widthsIn: [1.0, 2.3],
        headerFill: 'FFF2CC',
        headerTextWhite: false,
        fontSizePt: 9,
        firstColBold: true,
        renderAs: 'table',
      },
      speech(
        'Read the two claims on the board. Which claim is stronger, and why? Turn to your seatmate and decide in one minute.',
      ),
      speech('Who wants to explain their choice?'),
    ],
    studentActivity: [
      answer('Sa akon, mas mabaskog ang init subong kaysa sang una. (For me, the heat now is stronger than before.)'),
      answer('Student B, Ma\u2019am, because B has records and A only has one day.'),
      answer('A is not evidence, Ma\u2019am, because today could just be a hot day.'),
      action('Pairs discuss for one minute, then three learners report.'),
    ],
    annotations: [
      ann(
        4,
        '1.6.2',
        'Proficient Use of Mother Tongue, Filipino and English',
        'The teacher opens in Hiligaynon, gives the English meaning in the same breath, and then accepts answers in either language. The discussion does not stall on vocabulary, and learners hear the academic idea in both languages.',
      ),
      ann(
        7,
        '3.2.2',
        'Learner-Centered Culture',
        'The hook begins from the learners\u2019 own memory of December weather in their barangay, so the lesson starts from their lived context rather than from a textbook example set elsewhere.',
      ),
      ann(
        3,
        '1.5.2',
        'Critical and Creative Thinking',
        'Two competing claims force learners to weigh a record against a single experience and to justify the choice. That is analysis and evaluation, not recall.',
      ),
    ],
  },
  {
    part: 'Explore',
    teacherActivity: [
      instruction('Present the objectives of the day\u2019s activity.'),
      speech('Remember from our Physics lesson that heat moves from warmer to cooler objects. You will use that idea today.'),
      speech('I will hand each of you a colored strip. Keep it, and find the classmates with the same color.'),
      action('Teacher distributes the strips at random. Learners form four groups by color.'),
      taskG1,
      taskG2,
      taskG3,
      taskG4,
      instruction('(Teacher shows the rubric and reads the four criteria aloud.)'),
      rubricBlock,
      speech(
        'You have twelve minutes. Leaders, keep the group on time. Presenters, you will report for two minutes. Everyone writes on the manila paper, and every member must be able to answer one question.',
      ),
    ],
    studentActivity: [
      action('Learners move to the four stations quietly and sit with their color group.'),
      written('Group 1: The lowest value is 317 ppm in 1960, and the value in 2020 is 414 ppm, so it rose by 97 ppm.'),
      written(
        'Group 2: The 2010s were the warmest, at 0.95 degrees above the average. From the 1980s to the 2010s the anomaly rose by 0.76 degrees.',
      ),
      written(
        'Group 3: The white area is sea ice. It is smaller in the later image. Warmer air and warmer water melt the ice, so this matches the temperature record.',
      ),
      written(
        'Group 4: The rains now start later, and April heat is stronger. Both match the global records, and the wells running low by March is a sign of less water.',
      ),
      action('Each group writes its answers on manila paper and assigns a presenter.'),
    ],
    annotations: [
      ann(
        6,
        '2.2.2',
        'Fairness, Respect and Care',
        'Grouping by randomly drawn color strips means no learner chooses or avoids a partner, so every learner has the same chance to work with different classmates. Assigning four distinct roles gives each member a named part to play.',
      ),
      ann(
        2,
        '1.4.2',
        'Literacy and Numeracy Skills',
        'Every group works with a different representation: a two-column table, a table of anomalies, a pair of satellite images, and a written account. Learners read values, compute differences, and put the result into a sentence.',
      ),
      ann(
        1,
        '1.1.2',
        'Content Knowledge across Curriculum',
        'The task connects heat transfer from Physics to the carbon dioxide record in Earth Science, and Group 4 connects both to the barangay water supply, which is a community health concern.',
      ),
    ],
  },
  {
    part: 'Explain',
    teacherActivity: [
      speech('Let us hear from Group 1. You have two minutes.'),
      speech('Group 1 said the value rose by 97 ppm. Class, is that a big change for sixty years?'),
      speech('Group 2, how does your record compare with Group 1?'),
      instruction('(Teacher writes the three records on the board in one row: carbon dioxide, temperature, ice.)'),
      speech(
        'How do all four records fit together? If each record comes from a different instrument, why does the same story appear in all four?',
      ),
      speech(
        'Exactly. The instruments are different, but they are measuring one system. More carbon dioxide traps more heat, the air and the sea warm, and the ice melts.',
      ),
      speech('Group 3, your reading of the images was accurate and you named the mechanism.'),
      speech('Next time, point to the edge of the ice so the class can see what you see.'),
      speech('Group 4, you did the hardest thing well.'),
      speech('You connected a global number to water in your own barangay.'),
    ],
    studentActivity: [
      answer('Group 1: 97 ppm in sixty years, Ma\u2019am, and most of the rise happened after 1980.'),
      answer('Group 2: Our record also rises, and the rise is faster in the last twenty years.'),
      answer('All of them show the same direction, Ma\u2019am. The numbers are different but they all go up.'),
      answer('Because they are all measuring the same Earth, Ma\u2019am.'),
      action('Learners copy the three-row summary from the board into their notebooks.'),
    ],
    annotations: [
      ann(
        3,
        '1.5.2',
        'Critical and Creative Thinking',
        'The synthesis question asks learners to explain why independent instruments agree, which requires them to move from four separate observations to one mechanism rather than to repeat the four findings.',
      ),
      ann(
        9,
        '5.3.2',
        'Timely, Accurate and Constructive Feedback',
        'Feedback to Group 3 names what was accurate and then gives one specific next step, pointing to the ice edge. Feedback to Group 4 names the reasoning move the group made, so the class can copy the move rather than the answer.',
      ),
      ann(
        4,
        '1.6.2',
        'Proficient Use of Mother Tongue, Filipino and English',
        'The teacher accepts the vocabulary in either language and restates the mechanism in plain English, so learners who think in Hiligaynon can follow the scientific sentence and still hear the correct term.',
      ),
    ],
  },
  {
    part: 'Elaborate',
    teacherActivity: [
      speech(
        'As Grade 10 students in Negros Occidental, what can you do this week that actually lowers the amount of carbon dioxide released?',
      ),
      speech(
        'Write one pledge on the colored paper. It must be something you can measure, not a general promise. "I will save electricity" is a wish. "I will switch off the electric fan when I leave my room" is a pledge.',
      ),
      instruction('(Teacher points to the pledge board.)'),
      speech('Post your pledge on the board. We will check three of them next week.'),
      speech(
        'Notice that this connects to Araling Panlipunan, because communities have to decide together how to respond, and to Edukasyon sa Pagpapakatao, because caring for the environment is a choice about values.',
      ),
      speech(
        'Some families here plant bamboo and native trees along the creek banks. Ask your parents why. Bamboo holds the soil and keeps the water cool, and that is the same idea as protecting the ice, only closer to home.',
      ),
    ],
    studentActivity: [
      answer('We can turn off the lights and the fan when we leave a room, Ma\u2019am, because the power plant burns coal.'),
      answer('We can walk to school if we live near, instead of riding a tricycle.'),
      answer('We can stop burning plastic in the backyard, Ma\u2019am, because the smoke is carbon too.'),
      action('Learners write one measurable pledge on colored paper and post it on the pledge board.'),
      answer('My pledge, Ma\u2019am: I will unplug the rice cooker after lunch every day this week.'),
    ],
    annotations: [
      ann(
        8,
        '3.5.2',
        'Culturally Appropriate Strategies for Indigenous Groups',
        'The task invites learners to bring a practice from their own family and community, and the teacher gives one example from local life rather than from a distant case. Learners from indigenous families can offer their own household practice as valid evidence, and the teacher asks the class to ask their parents instead of describing the practice for them.',
      ),
      ann(
        1,
        '1.1.2',
        'Content Knowledge across Curriculum',
        'The lesson links the carbon cycle in Science to community decision making in Araling Panlipunan and to values in Edukasyon sa Pagpapakatao, and the pledge makes the link concrete rather than naming it.',
      ),
    ],
  },
  {
    part: 'Evaluate',
    teacherActivity: [
      instruction('Short formative assessment.'),
      speech('Please take out a quarter sheet of paper and answer the five items. Write the letter of the correct answer.'),
      speech('You have eight minutes. Work alone.'),
      instruction('(Teacher reads item 1 and item 2 aloud for learners who need it.)'),
    ],
    studentActivity: [
      action('Learners answer independently on paper.'),
      action('Learners write the five answers and pass the papers forward.'),
    ],
    annotations: [
      ann(
        2,
        '1.4.2',
        'Literacy and Numeracy Skills',
        'Two items require learners to read a table and compute a difference before choosing an option, so the assessment checks numeracy in a science context rather than recall of a definition.',
      ),
      ann(
        3,
        '1.5.2',
        'Critical and Creative Thinking',
        'Item 4 asks learners to judge which of two claims is supported by evidence, and item 5 asks them to apply the mechanism to a new situation, so both require reasoning beyond the text.',
      ),
      ann(
        9,
        '5.3.2',
        'Timely, Accurate and Constructive Feedback',
        'Papers are returned the same day with the item number marked and one written comment per learner, and the two most missed items are retaught at the start of the next meeting.',
      ),
    ],
  },
  {
    part: 'Extend',
    teacherActivity: [
      speech(
        'For next meeting, ask one older person in your household what the weather was like when they were your age. Write three sentences about what they remember.',
      ),
      speech('Bring your notes. We will compare your family record with the Mauna Loa record and see whether they agree.'),
      speech('You may write it in English or in Hiligaynon, as long as the meaning is clear.'),
      bold('Ways Forward'),
      instruction(
        'Learners who scored 3 or below on the assessment will join a fifteen-minute review at the start of the next meeting. They will reread the carbon dioxide table with the teacher and practise reading one value and computing one difference.',
      ),
      instruction(
        'Learners who scored 4 or 5 will take the enrichment task: find one climate adaptation project in Negros Occidental, describe what problem it solves, and present it in three minutes.',
      ),
    ],
    studentActivity: [
      action('Learners write the assignment in their notebooks.'),
      answer('Ma\u2019am, do we write it in English or in Hiligaynon?'),
      action('Learners copy the two Ways Forward options so they know which one applies to them.'),
    ],
    annotations: [
      ann(
        1,
        '1.1.2',
        'Content Knowledge across Curriculum',
        'The assignment takes the science out of the classroom and into the household record, which links the lesson to the learners\u2019 own community history and to the interview skills used in Araling Panlipunan.',
      ),
      ann(
        2,
        '1.4.2',
        'Literacy and Numeracy Skills',
        'Learners must collect a spoken account and turn it into three written sentences, and then compare that account with a numeric record next meeting, which practises both writing and data comparison.',
      ),
    ],
  },
];

/* ------------------------------------------------------------------ */
/* Evaluate items. Options carry stable ids; the key points at an id.   */
/* ------------------------------------------------------------------ */

const rawItems: EvalItem[] = [
  {
    id: 'E1',
    objectiveIndex: 1,
    stimulusBased: true,
    stimulus: { table: co2Table },
    stem: 'Using the table, by how much did the carbon dioxide value rise between 1960 and 2020?',
    options: [
      { id: 'o1', text: '97 ppm' },
      { id: 'o2', text: '414 ppm' },
      { id: 'o3', text: 'About 50 ppm' },
      { id: 'o4', text: 'It did not change' },
    ],
    answerId: 'o1',
  },
  {
    id: 'E2',
    objectiveIndex: 1,
    stimulusBased: true,
    stimulus: {
      text: 'A barangay record shows that the rainy season now begins in the middle of June. Twenty years ago it began in the last week of May. In the same period, the afternoon heat in April became stronger.',
    },
    stem: 'Which statement best describes what the barangay record shows?',
    options: [
      { id: 'o1', text: 'Only the temperature changed.' },
      { id: 'o2', text: 'The rains arrive later and the heat is stronger.' },
      { id: 'o3', text: 'The rains arrive earlier and the heat is weaker.' },
      { id: 'o4', text: 'Nothing in the record can be compared with the global data.' },
    ],
    answerId: 'o2',
  },
  {
    id: 'E3',
    objectiveIndex: 0,
    stimulusBased: false,
    stem: 'Which set lists three kinds of evidence that global warming is happening?',
    options: [
      { id: 'o1', text: 'One hot afternoon, one cold night, and one storm' },
      { id: 'o2', text: 'Rising carbon dioxide, rising temperature, shrinking sea ice' },
      { id: 'o3', text: 'A weather forecast, a farmer\u2019s opinion, and a photograph of clouds' },
      { id: 'o4', text: 'The number of typhoons with names, the price of rice, and the school calendar' },
    ],
    answerId: 'o2',
  },
  {
    id: 'E4',
    objectiveIndex: 0,
    stimulusBased: false,
    stem: 'A classmate says: "Global warming is not real because it rained and felt cold in our barangay today." Which response is correct?',
    options: [
      { id: 'o1', text: 'One cold day is weather, not climate.' },
      { id: 'o2', text: 'The classmate is right, because rain means the air is cool.' },
      { id: 'o3', text: 'Global warming only happens in countries far from the Philippines.' },
      { id: 'o4', text: 'The cold day proves that the whole record is wrong.' },
    ],
    answerId: 'o1',
  },
  {
    id: 'E5',
    objectiveIndex: 2,
    stimulusBased: false,
    stem: 'Which of these pledges is measurable and can actually lower carbon dioxide emissions?',
    options: [
      { id: 'o1', text: 'I will care more about the environment.' },
      { id: 'o2', text: 'I will unplug the rice cooker after lunch every school day this week.' },
      { id: 'o3', text: 'I will tell my classmates to save the Earth.' },
      { id: 'o4', text: 'I will think about climate change every morning.' },
    ],
    answerId: 'o2',
  },
];

const evaluateItems = rawItems.map(orderOptions);

/* ------------------------------------------------------------------ */
/* Activity sheets: paired to group tasks by index, same stimulus       */
/* ------------------------------------------------------------------ */

const activitySheets = [
  {
    groupTaskIndex: 0,
    groupName: 'Group 1',
    title: 'Reading the Carbon Dioxide Record',
    task: taskG1.task,
    blocks: [co2Table as Block],
    guideQuestions: [
      'In which year was the carbon dioxide value lowest, and what was that value?',
      'By how much did the value rise from 1960 to 2020? Show your subtraction.',
      'Is the rise steady, or is it getting faster? Cite two intervals to support your answer.',
      'Write one sentence that tells an adult what this table shows.',
    ],
    answerLineCount: 10,
  },
  {
    groupTaskIndex: 1,
    groupName: 'Group 2',
    title: 'Reading the Temperature Record',
    task: taskG2.task,
    blocks: [tempTable as Block],
    guideQuestions: [
      'Which decade was the warmest, and how far above the average was it?',
      'Compare the 1980s with the 2010s. How much did the anomaly change?',
      'Does the temperature record move in the same direction as the carbon dioxide record?',
      'Which decade would you call the turning point, and why?',
    ],
    answerLineCount: 10,
  },
  {
    groupTaskIndex: 2,
    groupName: 'Group 3',
    title: 'Reading the Ice Record',
    task: taskG3.task,
    blocks: [{ kind: 'image' as const, mediaId: 'arctic-ice-comparison', widthIn: 2.6 } as Block],
    guideQuestions: [
      'What is the white area in both images?',
      'Describe the difference in the white area between the two images.',
      'Which of the first three records best explains the change you see, and why?',
      'If the white area keeps shrinking, what will happen to the dark water underneath it?',
    ],
    answerLineCount: 10,
  },
  {
    groupTaskIndex: 3,
    groupName: 'Group 4',
    title: 'Reading the Local Record',
    task: taskG4.task,
    blocks: taskG4.blocks,
    guideQuestions: [
      'Which two changes does the barangay record describe?',
      'Which change is about temperature, and which is about rainfall?',
      'Do these observations agree with the global records? Quote one number to support your answer.',
      'What is one question you would ask the barangay health worker next?',
    ],
    answerLineCount: 10,
  },
];

/* ------------------------------------------------------------------ */
/* ELK                                                                 */
/* ------------------------------------------------------------------ */

const elkAssessmentRaw: EvalItem[] = [
  {
    id: 'K1',
    objectiveIndex: 0,
    stimulusBased: false,
    stem: 'Which of these is evidence that the Earth is warming?',
    options: [
      { id: 'o1', text: 'One hot afternoon' },
      { id: 'o2', text: 'A one-day typhoon' },
      { id: 'o3', text: 'A temperature record that rises over many decades' },
      { id: 'o4', text: 'A cold night in January' },
    ],
    answerId: 'o3',
  },
  {
    id: 'K2',
    objectiveIndex: 1,
    stimulusBased: true,
    stimulus: { text: 'The carbon dioxide value was 317 ppm in 1960 and 414 ppm in 2020.' },
    stem: 'By how much did the value rise?',
    options: [
      { id: 'o1', text: '97 ppm' },
      { id: 'o2', text: '414 ppm' },
      { id: 'o3', text: '317 ppm' },
      { id: 'o4', text: '731 ppm' },
    ],
    answerId: 'o1',
  },
  {
    id: 'K3',
    objectiveIndex: 2,
    stimulusBased: false,
    stem: 'Which action can you do at home this week to lower carbon dioxide emissions?',
    options: [
      { id: 'o1', text: 'Unplug the rice cooker after lunch each day' },
      { id: 'o2', text: 'Think about the environment' },
      { id: 'o3', text: 'Tell other people to save the Earth' },
      { id: 'o4', text: 'Wait for the government to act' },
    ],
    answerId: 'o1',
  },
];

const elkAssessment = elkAssessmentRaw.map(orderOptions);

const elk = {
  cover: {
    subjectGrade: 'Science 10',
    term: '2nd term',
    topicLines: ['Evidence of Global Warming', 'and Climate Change'],
    programBadge: 'STE',
    mediaId: 'arctic-mosaic',
  },
  guideForFacilitators: [
    'Set a quiet place where the learner can work for about forty minutes without interruption.',
    'Read the Guide for Parents aloud once, then let the learner read the lesson on their own.',
    'Prepare the materials listed at the start of the lesson: paper, pencil, ruler and the printed tables.',
    'Let the learner answer the Guided Activity before checking the Answer Key at the back.',
    'Check the Assessment only after the learner has finished, and mark the items together.',
    'Remove the Answer Key page before giving the kit to the learner.',
    'Write the score on the cover and return the kit to the adviser on the date given.',
    'If the learner is stuck for more than ten minutes, read the question aloud and ask what the table shows.',
  ],
  guideInMotherTongue: [
    'Maghanda sang papel, lapis, kag ruler. (Prepare paper, pencil and ruler.)',
    'Basaha anay ang leksyon, tapos sabton ang mga pamangkot. (Read the lesson first, then answer the questions.)',
    'Indi pagtan-awa ang Answer Key samtang nagasabat. (Do not look at the Answer Key while answering.)',
    'Kon indi masabtan, basaha sing mabaskog ang pamangkot. (If it is not clear, read the question aloud.)',
  ],
  whatINeedToKnow: [
    'Identify three lines of scientific evidence that the Earth is warming.',
    'Read a carbon dioxide table and a temperature table and describe the change.',
    'Write one measurable pledge that lowers carbon dioxide emissions.',
  ],
  ksaTable: {
    knowledge: [
      'Name the three lines of evidence for global warming.',
      'State what carbon dioxide, temperature anomaly and sea ice extent mean.',
    ],
    skill: [
      'Read values from a two-column table.',
      'Compute a difference between two values.',
      'Describe a trend in one sentence.',
    ],
    attitude: [
      'Take responsibility for one measurable personal action.',
      'Show care for the community water supply and the local environment.',
    ],
  },
  reviewWarmups: [
    'In one sentence, what does the atmosphere do to keep the Earth warm?',
    'What is the difference between weather and climate?',
    'Which gas is released when coal and oil are burned?',
    'Name one thing your family does that uses electricity every day.',
  ],
  lessonProper: [
    {
      heading: '1. Evidence of Global Warming: Three Records',
      paragraphs: [
        'Scientists do not rely on how one day feels. They read long records from instruments. Three of those records are shown in this kit: the amount of carbon dioxide in the air, the global average temperature, and the extent of sea ice in the Arctic.',
        'All three records point in the same direction. Carbon dioxide rises, temperature rises, and sea ice shrinks. Because the instruments are different and the records are collected in different places, agreement among them is strong evidence.',
      ],
      tableBlock: co2Table,
      mediaId: 'arctic-mosaic',
    },
    {
      heading: '2. Carbon Dioxide and the Blanket',
      paragraphs: [
        'Carbon dioxide lets sunlight pass through the air, but it slows the escape of heat from the ground. More carbon dioxide means the heat stays longer, so the air and the sea become warmer.',
        'The Mauna Loa record began in 1958 and is the longest continuous measurement of carbon dioxide in the world. In 1960 it read 317 parts per million. In 2020 it read 414 parts per million.',
      ],
    },
    {
      heading: '3. Temperature and Sea Ice',
      paragraphs: [
        'The global average temperature is compared with the average of the whole 20th century. A value above zero means warmer than that average. The 2010s were about 0.95 degrees Celsius above it.',
        'Sea ice in the Arctic shrinks in summer and grows back in winter. Satellite images taken at the end of summer show that the smallest yearly extent has become smaller over the decades.',
      ],
      tableBlock: tempTable,
    },
    {
      heading: '4. Reading a Formula and a Unit',
      paragraphs: [
        'The unit ppm means parts per million. A value of 414 ppm means that in every million molecules of air, 414 are carbon dioxide.',
        'To find a change, subtract the earlier value from the later value. The formula is written below.',
      ],
      codeBlock: 'change = later value - earlier value\n\n414 ppm - 317 ppm = 97 ppm',
    },
  ],
  readingPassage: {
    title: 'The Well That Runs Low',
    paragraphs: [
      'In a barangay in Negros Occidental, the rains used to arrive in the last week of May. Farmers planted rice soon after. In the last ten years the rains have often arrived in the middle of June, and the planting has moved with them.',
      'Two wells in the same barangay used to last until May. Now they run low by March. The barangay health worker says the families have started to store water in drums during the afternoon rain.',
      'The farmers do not use the words carbon dioxide or temperature anomaly. They describe what they see. When their account is placed beside the Mauna Loa record and the satellite images, the local story and the global record agree: the air is warmer, the rains are less predictable, and the water is harder to keep.',
      'Scientists call this pattern climate change. The barangay calls it a harder season. Both are describing the same system.',
    ],
    mediaId: 'arctic-ice-shrinks',
  },
  guidedActivity: {
    title: 'Guided Activity: Read the Record, Then Answer',
    steps: [
      'Read the carbon dioxide table in section 1. Find the value for 1960 and write it on the line.',
      'Find the value for 2020 and write it beside the first value.',
      'Subtract the smaller value from the larger value. Show your subtraction.',
      'Look at the temperature table. Write the decade with the highest anomaly.',
      'Write one sentence that compares the carbon dioxide record with the temperature record.',
      'Choose one action from the pledge list and write why it lowers carbon dioxide.',
    ],
    answerLineCount: 14,
  },
  whatsMore: {
    title: "What's More: Practise on Your Own",
    items: [
      'A table shows 320 ppm in 1965 and 400 ppm in 2015. Compute the change.',
      'A table shows an anomaly of 0.20 in one decade and 0.80 in the next. Which decade was warmer, and by how much?',
      'Write two sentences explaining why a single cold day does not disprove global warming.',
      'List two actions in your house that use electricity, and one way to use less of it.',
    ],
  },
  assessment: elkAssessment,
  answerKey: elkAssessment.map((i) => ({ id: i.id, answerId: i.answerId })),
  references: elkReferences,
};

/* ------------------------------------------------------------------ */
/* Deck                                                                */
/* ------------------------------------------------------------------ */

const deck = {
  agendaSlideId: 'agenda',
  slides: [
    {
      id: 'title',
      section: 'title' as const,
      title: 'Evidence of Global Warming and Climate Change',
      bullets: ['Science 10', '2nd term', 'Grade 10'],
      speakerNotes: 'Welcome the class. Say that today they will read four records and decide for themselves whether the Earth is warming.',
      mediaId: 'arctic-mosaic',
      tracesTo: 'Preliminary Activities' as const,
    },
    {
      id: 'objectives',
      section: 'objectives' as const,
      title: 'What we will be able to do',
      bullets: [
        'Name three kinds of evidence that the Earth is warming.',
        'Read a carbon dioxide table and a temperature table.',
        'Write one measurable pledge that lowers carbon dioxide.',
      ],
      speakerNotes: 'Read each objective aloud. Tell learners that the assessment at the end matches these three.',
      tracesTo: 'Preliminary Activities' as const,
    },
    {
      id: 'agenda',
      section: 'agenda' as const,
      title: 'Our route today',
      bullets: ['Recall', 'Two claims', 'Four group records', 'Report and connect', 'Pledge', 'Short check'],
      agendaLinks: [
        { label: 'Recall', targetSlideId: 'recap' },
        { label: 'Two claims', targetSlideId: 'engage' },
        { label: 'Four group records', targetSlideId: 'explore-1' },
        { label: 'Report and connect', targetSlideId: 'explain-1' },
        { label: 'Pledge', targetSlideId: 'elaborate' },
        { label: 'Short check', targetSlideId: 'evaluate' },
      ],
      speakerNotes: 'Every item is a link. Use the back button on each section slide to return here.',
    },
    {
      id: 'mood',
      section: 'mood' as const,
      title: 'Emotional weather check',
      bullets: ['Sunny', 'Partly cloudy', 'Rainy'],
      speakerNotes: 'Ask learners to point to the symbol that matches how they feel. Accept every answer without asking for a reason.',
      tracesTo: 'Preliminary Activities' as const,
    },
    {
      id: 'recap',
      section: 'recap' as const,
      title: 'Last meeting: heat moves and the air holds it',
      bullets: ['Heat moves from hot to cold.', 'The atmosphere slows the escape of heat.', 'Carbon dioxide is part of that atmosphere.'],
      speakerNotes: 'Ask two learners to restate the previous lesson in one sentence each.',
      tracesTo: 'Elicit' as const,
    },
    {
      id: 'engage',
      section: 'engage' as const,
      title: 'Two claims: which one is stronger?',
      bullets: ['A: The Earth is warming because today is hot.', 'B: The Earth is warming because records rise over decades.', 'Decide with your seatmate in one minute.'],
      speakerNotes: 'Open in Hiligaynon: Sang bata pa ako, malamig gid ang hangin kon Disyembre. Ask what learners notice now.',
      mediaId: 'arctic-ice-shrinks',
      tracesTo: 'Engage' as const,
    },
    {
      id: 'explore-1',
      section: 'explore' as const,
      title: 'Group 1: Carbon dioxide record',
      bullets: ['Read the table', 'Find the change from 1960 to 2020', 'Say whether the rise is steady or faster'],
      groupIndex: 0,
      tableBlock: co2Table,
      speakerNotes: 'Twelve minutes for all groups. Group 1 has the longest record and should finish first.',
      tracesTo: 'Explore' as const,
    },
    {
      id: 'explore-2',
      section: 'explore' as const,
      title: 'Group 2: Temperature record',
      bullets: ['Read the anomaly by decade', 'Compare the 1980s with the 2010s', 'Name the warmest decade'],
      groupIndex: 1,
      tableBlock: tempTable,
      speakerNotes: 'Watch for learners who read "0.03 below" as a positive number. Ask them to say the words aloud.',
      tracesTo: 'Explore' as const,
    },
    {
      id: 'explore-3',
      section: 'explore' as const,
      title: 'Group 3: Ice record',
      bullets: ['Identify the white area', 'Describe the change', 'Connect it to the temperature record'],
      groupIndex: 2,
      speakerNotes: 'Ask the presenter to point to the ice edge on the image, not just describe it.',
      mediaId: 'arctic-ice-comparison',
      tracesTo: 'Explore' as const,
    },
    {
      id: 'explore-4',
      section: 'explore' as const,
      title: 'Group 4: Barangay record',
      bullets: ['Rains arrive later', 'April heat is stronger', 'Two wells run low earlier'],
      groupIndex: 3,
      speakerNotes: 'This group works with words, not numbers. Ask them to quote one number from another group to support their answer.',
      tracesTo: 'Explore' as const,
    },
    {
      id: 'explain-1',
      section: 'explain' as const,
      title: 'One system, three instruments',
      bullets: ['Carbon dioxide rises.', 'Temperature rises.', 'Sea ice shrinks.', 'Different instruments, same direction.'],
      speakerNotes: 'Ask: why does agreement between different instruments matter? Draw out that one broken instrument could be wrong, but three cannot agree by accident.',
      tracesTo: 'Explain' as const,
    },
    {
      id: 'explain-2',
      section: 'explain' as const,
      title: 'Why carbon dioxide matters',
      bullets: ['It lets sunlight in.', 'It slows heat leaving.', 'More of it means more heat held.'],
      speakerNotes: 'Use the blanket comparison. Ask learners to explain the blanket in their own words.',
      tracesTo: 'Explain' as const,
    },
    {
      id: 'elaborate',
      section: 'elaborate' as const,
      title: 'Your pledge must be measurable',
      bullets: ['"I will save electricity" is a wish.', '"I will unplug the rice cooker after lunch" is a pledge.', 'Post it on the board. We check three next week.'],
      speakerNotes: 'Mention that some families plant bamboo along creek banks to hold the soil and cool the water. Ask learners to ask their parents why.',
      tracesTo: 'Elaborate' as const,
    },
    {
      id: 'evaluate',
      section: 'evaluate' as const,
      title: 'Short check: five items',
      bullets: ['Quarter sheet of paper', 'Eight minutes', 'Work alone', 'Write the letter only'],
      speakerNotes: 'Read items 1 and 2 aloud for learners who need it. Collect the papers.',
      tracesTo: 'Evaluate' as const,
    },
    {
      id: 'answer',
      section: 'answer' as const,
      title: 'Answer key',
      bullets: evaluateItems.map((i, idx) => `${i.id}: ${'ABCD'[idx === -1 ? 0 : i.options.findIndex((o) => o.id === i.answerId)]}`),
      speakerNotes: 'Reveal only after all papers are collected. Reteach the two most missed items next meeting.',
      tracesTo: 'Evaluate' as const,
    },
    {
      id: 'extend',
      section: 'extend' as const,
      title: 'Assignment',
      bullets: [
        'Ask one older person what the weather was like when they were your age.',
        'Write three sentences about what they remember.',
        'We will compare it with the Mauna Loa record.',
      ],
      speakerNotes: 'Accept the assignment in Hiligaynon or English, as long as the meaning is clear.',
      tracesTo: 'Extend' as const,
    },
    {
      id: 'closing',
      section: 'closing' as const,
      title: 'Sources',
      bullets: [
        'NASA Global Climate Change, Evidence',
        'NOAA Global Monitoring Laboratory, Mauna Loa CO2',
        'Scripps Institution of Oceanography, The Keeling Curve',
        'IPCC AR6, Summary for Policymakers',
      ],
      speakerNotes: 'Tell learners where each number in the lesson came from. Every claim in the plan traces to one of these.',
      tracesTo: 'Extend' as const,
    },
  ],
};

/* ------------------------------------------------------------------ */
/* Assemble                                                            */
/* ------------------------------------------------------------------ */

// Deliberately unannotated: this literal is the schema INPUT, and LessonPlanSchema.parse below
// fills every default. Annotating it as LessonPlan would force this file to spell out values the
// schema already defaults, and would drift from the contract the moment a default changed.
const plan = {
  schemaVersion: '1.2.0',
  meta: {
    schoolName: 'Negros Occidental National High School',
    division: 'Division of Negros Occidental',
    region: 'Region VI, Western Visayas',
    teacherName: 'Mary Rose T. Escalante',
    teacherPosition: 'Teacher III',
    reviewerName: 'Gemmabeth N. Gicole',
    reviewerPosition: 'Master Teacher I',
    observerName: 'Sharon S. Villagracia',
    observerPosition: 'OIC, Science Department',
    gradeLevel: '10',
    section: 'Rizal',
    learningArea: 'Science',
    term: '2nd term',
    week: 5,
    day: 2,
    date: 'Nov. 20, 2026',
    time: '10:30 to 11:20 AM',
    durationMinutes: 50,
    schoolYear: '2026-2027',
    motherTongue: 'Hiligaynon',
    flags: {
      includePerformanceStandard: false,
      showIlawLabels: false,
      includeAiDeclaration: true,
      includeImages: true,
      includeRubrics: true,
      includeCharts: true,
      includeVideoLinks: true,
      lowInkMode: false,
    },
    aiDeclaration: {
      tool: 'Easy Planning (drafting assistant)',
      reason:
        'drafting the learning objectives, the Explore activity options and the English of this lesson plan, all of which I reviewed and confirmed',
      activityDescription:
        'proposing objectives, proposing the group activity options I chose from, and writing the teacher and learner script, the annotations and the assessment items',
      purposes: ['lesson planning', 'content generation', 'assessment item drafting', 'providing feedback'],
      prompts: [
        'Draft three KSA objectives for G10 Science competency "Identify evidence of global warming and climate change".',
        'Propose three Explore activities for a 50-minute Grade 10 Science class with no projector.',
        'Draft the teacher script for an Explore group task on the Mauna Loa carbon dioxide table, Grade 10, twelve minutes, four roles.',
        'Draft three annotation sentences linking random color-strip grouping to PPST 2.2.2 for this lesson',
      ],
    },
  },
  inputs: {
    learnerLevel: 'Approaching Proficiency',
    classSize: 42,
    learnerNeeds: {
      indigenousLearners: true,
      learnersWithDisabilities: false,
      emergingLiteracy: false,
      emergingNumeracy: true,
      multilingual: true,
    },
    availableResources: {
      projector: false,
      internet: false,
      printing: true,
      reliableElectricity: true,
    },
    contextNotes:
      'Barangay in southern Negros Occidental. Rice and sugarcane farming. Rains arrive later than they did twenty years ago and two wells run low by March.',
    voiceSampleRef: 'uploads/teacher-past-plan-2026-08.docx',
  },
  partI,
  partII: rows,
  language: {
    motherTongueLines: [
      {
        text: 'Sang bata pa ako, kon Disyembre, malamig gid ang hangin diri sa aton.',
        gloss: 'When I was a child, the air here in December was really cold.',
        row: 'Engage' as const,
        verified: false,
        source: 'Draft wording, pending teacher verification against config/mother-tongue/hiligaynon.json',
      },
      {
        text: 'Kamo, ano ang nabatyagan ninyo sa panahon subong?',
        gloss: 'You, what do you notice about the weather now?',
        row: 'Engage' as const,
        verified: false,
      },
      {
        text: 'Sa akon, mas mabaskog ang init subong kaysa sang una.',
        gloss: 'For me, the heat now is stronger than before.',
        row: 'Engage' as const,
        verified: false,
      },
    ],
    ipConnection: {
      text: 'Some families here plant bamboo and native trees along the creek banks. Ask your parents why. Bamboo holds the soil and keeps the water cool, and that is the same idea as protecting the ice, only closer to home.',
      sourceRef: 'Teacher contextualization notes, November 2026',
      row: 'Elaborate' as const,
      respectsCommunity: true,
    },
    feedbackStrategies: [
      { text: 'That is a reasonable guess. Let us keep that idea and test it with real measurements today.', row: 'Elicit' as const },
      { text: 'Group 3, your reading of the images was accurate and you named the mechanism.', row: 'Explain' as const },
      { text: 'Group 4, you did the hardest thing well.', row: 'Explain' as const },
    ],
    crossCurricular: [
      {
        area: 'Araling Panlipunan',
        text: 'Notice that this connects to Araling Panlipunan, because communities have to decide together how to respond',
        row: 'Elaborate' as const,
      },
      {
        area: 'Physics',
        text: 'Remember from our Physics lesson that heat moves from warmer to cooler objects.',
        row: 'Explore' as const,
      },
    ],
  },
  claims: [
    {
      text: 'Carbon dioxide at Mauna Loa was 317 ppm in 1960 and 414 ppm in 2020.',
      sourceUrl: 'https://gml.noaa.gov/ccgg/trends/',
      row: 'Explore' as const,
    },
    {
      text: 'The 2010s were about 0.95 degrees Celsius above the 20th century average.',
      sourceUrl: 'https://www.climate.gov/news-features/understanding-climate/climate-change-global-temperature',
      row: 'Explore' as const,
    },
    {
      text: 'Three independent records, carbon dioxide, temperature and sea ice, all point in the same direction.',
      sourceUrl: 'https://climate.nasa.gov/evidence/',
      row: 'Explain' as const,
    },
  ],
  evaluate: {
    instruction: 'Read each item. Write the letter of the correct answer on your quarter sheet of paper.',
    items: evaluateItems,
  },
  activitySheets,
  media,
  references,
  decisions: {
    // Production scope. DO 016 par.25(a) reserves these five decisions to the teacher, so every
    // record carries the teacher's own words. Nothing here was accepted from a model draft.
    objectives: {
      source: 'teacher-authored',
      teacherInput:
        'K: identify three lines of evidence that global warming is happening. S: interpret a carbon dioxide record and a temperature table. A: state one thing their household can do.',
      finalText: 'partI.objectives, three items in KSA order',
      editedAt: '2026-11-25T09:10:00+08:00',
    },
    concepts: {
      source: 'teacher-authored',
      teacherInput:
        'carbon dioxide, sea ice, evidence. The three records are the Mauna Loa carbon dioxide curve, the global temperature table, and the Arctic sea-ice photographs.',
      finalText: 'partI.keyTerms and the four Explore records',
      editedAt: '2026-11-25T09:11:00+08:00',
    },
    strategies: {
      source: 'model-drafted-teacher-edited',
      teacherInput: 'swap Group 2 to the temperature table and cut station time to twelve minutes',
      finalText: 'Explore and Explain rows',
      editedAt: '2026-11-25T09:12:00+08:00',
    },
    assessmentForm: {
      source: 'teacher-authored',
      teacherInput:
        'five multiple choice items, two with a short data stimulus, answer key written on the board after papers are collected',
      finalText: 'evaluate.items',
      editedAt: '2026-11-25T09:13:00+08:00',
    },
    contextualization: {
      source: 'teacher-authored',
      teacherInput:
        'Use the barangay water supply and the later rains, and the bamboo planted along creek banks. Ask learners to bring their own household practice.',
      finalText: 'inputs.contextNotes and language.ipConnection',
      editedAt: '2026-11-25T09:13:30+08:00',
    },
    lockedAt: '2026-11-25T09:14:00+08:00',
  },
  review: {
    sections: [
      { key: 'partI', label: 'Part I', reviewed: true, reviewedAt: '2026-11-25T09:40:00+08:00' },
      ...PART_KEYS.map((k) => ({
        key: k,
        label: k,
        reviewed: true,
        reviewedAt: '2026-11-25T09:41:00+08:00',
      })),
      { key: 'appendix', label: 'Activity Sheets', reviewed: true, reviewedAt: '2026-11-25T09:42:00+08:00' },
    ],
  },
  elk,
  deck,
  provenance: {
    generatedAt: '2026-11-25T09:30:00+08:00',
    model: 'golden-fixture',
    pipelineVersion: '1.2.0',
  },
};

/* ------------------------------------------------------------------ */
/* Validate, then write                                                */
/* ------------------------------------------------------------------ */

const parsed = LessonPlanSchema.safeParse(plan);
if (!parsed.success) {
  console.error('SCHEMA FAILED');
  for (const issue of parsed.error.issues.slice(0, 25)) {
    console.error(`  ${issue.path.join('.')}: ${issue.message}`);
  }
  process.exit(1);
}

const report = validatePlan(parsed.data);
for (const r of report.results) {
  const mark = r.status === 'pass' ? 'PASS' : r.status === 'warn' ? 'WARN' : 'FAIL';
  console.log(`[${mark}] ${r.id.padEnd(26)} ${r.detail}`);
}
console.log(`\n${report.pass ? 'ALL CHECKS PASS' : `${report.failed} failed`}${report.warned ? `, ${report.warned} warning(s)` : ''}`);

const outPath = join(here, 'golden-grade10-science.json');
writeFileSync(outPath, JSON.stringify(parsed.data, null, 2) + '\n', 'utf8');
console.log(`wrote ${outPath}`);

if (!report.pass) process.exit(1);
