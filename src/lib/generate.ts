import { mkdirSync, writeFileSync } from 'node:fs';
/**
 * Live generation. Section 8.2 flow: the model drafts, the teacher confirms.
 *
 * The division of labour here is deliberate. The model is asked for CONTENT only: sentences, tasks,
 * question stems, descriptors. Every structural thing, every id, every quotation mark, every
 * annotation heading, the deck outline and the activity sheets, is assembled in code. That is why
 * a generated plan passes the same 24 validators as the hand-built golden fixture: the model
 * cannot get the scaffolding wrong because it is never asked to produce it.
 */
import { z } from 'zod';
import {
  LessonPlan,
  LessonPlanSchema,
  PART_KEYS,
  PartKey,
  Annotation,
  Block,
  EvalItem,
  Row,
  Reference,
} from './schema';
import { COT_INDICATORS } from '../config/cot-indicators';
import { exampleGuidance } from '../config/example-domains';
import { validatePlan, severityOf, CheckResult, Severity, mtLineNorm } from './validators';

/* ------------------------------------------------------------------ */
/* What the model is asked for                                          */
/* ------------------------------------------------------------------ */

const LineSchema = z.object({
  kind: z.enum(['speech', 'action', 'heading', 'numbered', 'answer']),
  text: z.string().optional(),
  items: z.array(z.string()).optional(),
});

const DraftSchema = z.object({
  topic: z.string(),
  contentStandard: z.string(),
  performanceStandard: z.string().optional(),
  learningCompetency: z.string(),
  keyTerms: z.array(z.string()).min(3).max(6),
  objectives: z.array(z.object({ domain: z.enum(['K', 'S', 'A']), text: z.string() })).length(3),
  materials: z.array(z.string()).min(4).max(9),
  indicators: z.array(z.number().int()).min(3).max(9),
  /**
   * The Engage stage as typed prompt/reply PAIRS. This is the guarantee the parallel `rows` arrays
   * cannot express: exactly two learner replies, each authored against its own prompt. Optional so
   * drafts saved before this field still parse and replay through the legacy arrays.
   */
  engagePairs: z
    .array(z.object({ prompt: z.string().min(3), reply: z.string().min(1) }))
    .length(2)
    .optional(),
  rows: z
    .array(
      z.object({
        part: z.string(),
        teacher: z.array(LineSchema).min(1),
        // Engage may leave its learner list empty because `engagePairs` owns those lines. Every
        // other row still gets its learner content from the prompt; the plan contract catches an
        // empty row at assembly.
        student: z.array(LineSchema).min(0),
        annotations: z.array(z.object({ indicatorNumber: z.number().int(), body: z.string() })).min(1),
      }),
    )
    .length(8),
  motherTongue: z
    .array(z.object({ text: z.string(), gloss: z.string(), role: z.enum(['prompt', 'answer']) }))
    .length(3),
  ipConnection: z.object({ text: z.string(), sourceRef: z.string() }),
  feedback: z.array(z.object({ text: z.string(), row: z.string() })).min(2),
  crossCurricular: z.array(z.object({ area: z.string(), text: z.string(), row: z.string() })).min(1),
  groupTasks: z
    .array(
      z.object({
        name: z.string(),
        task: z.string(),
        minutes: z.number().int(),
        guideQuestions: z.array(z.string()).min(2).max(4),
      }),
    )
    .length(4),
  rubric: z.array(z.object({ name: z.string(), descriptors: z.array(z.string()).length(4) })).length(4),
  evaluate: z
    .array(
      z.object({
        objectiveIndex: z.number().int().min(0).max(2),
        stem: z.string(),
        options: z.array(z.string()).length(4),
        answerIndex: z.number().int().min(0).max(3),
        stimulusText: z.string().optional(),
      }),
    )
    .min(4)
    .max(6),
  recapBullets: z.array(z.string()).min(2).max(4),
  engageBullets: z.array(z.string()).min(2).max(4),
  explainBullets: z.array(z.string()).min(4).max(6),
  elaborateBullets: z.array(z.string()).min(2).max(4),
  extendBullets: z.array(z.string()).min(2).max(4),
  deckNotes: z.array(z.object({ section: z.string(), notes: z.string() })).min(8),
  elk: z.object({
    whatINeedToKnow: z.array(z.string()).length(3),
    reviewWarmups: z.array(z.string()).min(3).max(5),
    readingTitle: z.string(),
    readingParagraphs: z.array(z.string()).min(2).max(4),
    guidedTitle: z.string(),
    guidedSteps: z.array(z.string()).min(3).max(6),
    whatsMoreTitle: z.string(),
    whatsMore: z.array(z.string()).min(3).max(5),
    /**
     * Short heading for the kit's "what this means" section, in the language the kit is written in.
     * Optional so drafts saved before this field still parse; assembly falls back to English only
     * when the model did not supply one.
     */
    explainHeading: z.string().optional(),
  }),
  references: z.array(z.object({ title: z.string(), publisher: z.string(), url: z.string() })).min(2).max(6),
  claims: z.array(z.object({ text: z.string(), sourceUrl: z.string() })).min(1).max(4),
});

export type Draft = z.infer<typeof DraftSchema>;

/* ------------------------------------------------------------------ */
/* Prompt                                                               */
/* ------------------------------------------------------------------ */

const VOICE_RULES = `
WRITE LIKE A FILIPINO DEPED TEACHER, NOT LIKE AN AI.

Good: "Class, look at the two strips of paper. Which one is warmer? Raise your hand."
Bad: "Students will engage in an exploration of thermal conductivity concepts."

Rules:
- The teacher column is what she SAYS and DOES, in order, line by line. Spoken lines are plain
  sentences; she addresses the class as "Class", "Ma'am" is what learners call her, and she uses
  "Sige", "Very good", "Alright", "Go", "Try again".
- Real teacher talk is not one uniform shape. In every row the spoken lines must RANGE in length:
  at least one line over twenty words, and at least two under five words. Uniform shortness reads
  as stage directions just as badly as uniform length did.
- The long line must be an EXPLANATION or a SYNTHESIS LIST. It must never be a question stem you
  already asked, restated in longer words.
- Short lines are allowed, but not as a template. At most TWO lines in the whole lesson may have
  the shape "Sige, <Name>, <verb>." No row may contain two short commands in a row.
- A reaction under five words ("Sakto.", "Tama.", "Go on.") must have an antecedent: put it
  immediately AFTER the learner turn it responds to, never before the question that produced it.
  A confirmation with nothing above it is the single most mechanical tell in the document.
- Never say "we will", "before we talk about", "one consistent idea", or "nonnegative" out loud.
  That is plan register, not classroom register. Say "it cannot be negative, it is a distance".
- The values turn belongs to the TEACHER, never to a learner. A learner line must never contain a
  sentence beginning "We should…" or any statement about why the class ought to behave a certain
  way. Learners answer about the subject, not about the lesson's moral.
- Write every line in STRICT CHRONOLOGICAL ORDER, the order it happens in the room. The stage
  direction that shows or hands out the material comes BEFORE the question about it. Never put an
  action line after the answers it made possible.
- Never repeat a question you have already asked. Never state the numeric answer a learner has just
  given. Confirm it in under six words: "Sakto, +4." / "Tama, 4 units." not a full restatement.
- At most ONE confirmation per learner answer. Two short confirmations in a row is a structural
  defect: the second has nothing left to confirm.
- Use "Very good" at most ONCE in the whole lesson. Do not praise and specify in the same breath.
- Never add a key-terms LIST to any row, and never drop a bare term into a learner column as a label.
  But every key term the teacher selected must still be USED, by name, in at least one sentence of
  Part II. A lesson that never says "readability" cannot claim to teach it. Listing and using are
  different acts; the ban is on listing.
- Never state the same quoted sentence twice in one column. A confirmation comes only AFTER the
  work that produced the answer, never before it and never twice.
- No semicolons inside quoted speech. Use a full stop and a new sentence.
- Spell out counts under ten in speech: "the two fares", not "the 2 fares".
- Groups or pairs must AGREE between the two columns of the same row. If the teacher column says
  groups, the learner column must not say pairs.
- Do not reuse the same mother-tongue question in two different phases. Each phase that uses the
  mother tongue gets its own question.
- At most ONE learner line per phase may end in "Ma'am". At least one learner answer per phase must
  be a full reason with "because", two to four sentences long, the way a real Grade 7 group reports.
- Every phase needs at least one affective or management line: thanks, encouragement, or a
  turn-taking instruction ("Make sure everyone gets a turn."). Vary the wording. Do not strip
  praise out.
- Explain MUST close the loop on Explore. Open with group reporting ("Let us hear from Group 1."),
  ask one synthesis question that needs all four groups' findings, then end with a values turn on
  what this means for them and their place.
- The student column is what learners DO and SAY: raising hands, writing, reporting, answering.
  Never write what the teacher does there, and never write a rationale about the lesson there.
- Vary the student answers. Different groups answer at different lengths and shapes: one a bare
  fragment, one a run-on, one just the numbers. Do not give four groups the same comma-delimited
  schema, and do not make one of them a perfect textbook sentence either.
- Name real, local things from THAT subject: the barangay, the school canteen, the creek, the
  weather that week. No generic "real-world examples", and nothing borrowed from another subject.
- Code-switch the way a Negrense classroom actually does. At least one mother-tongue line must mix
  Hiligaynon and English in the same sentence, the way a learner in this class actually speaks.
  A mother-tongue answer must respond to a prompt that has already been asked in this part or an
  earlier one. Do not answer a question that has not been asked.
- FEEDBACK must not follow one template. Do not write "affirm X, then direct Y" more than once.
  The two or more feedback lines must differ in shape: one bare praise, one question, one short
  redirect. Short and warm beats complete and instructive.
- THE REGISTER FIELDS ARE SPOKEN TOO. "ipConnection.text", "feedback[].text" and
  "crossCurricular[].text" are lines the teacher says out loud to the class, not documentation
  about the lesson. Write them in her voice, in the same register as the rows. Never write
  "The X connects Y with Z" or any sentence about the lesson in the third person.
- NO em dashes anywhere. Use a comma or a full stop. NO en dashes either: write a numeric range
  with a plain hyphen (zones 1-2), and use a comma for a prose aside.
- Keep the four options in every item within a few characters of each other in length. The gap
  between the longest and shortest option should stay under about eight characters. If the correct
  answer needs a qualifier to be right, give every distractor a qualifier of comparable length
  instead of writing a bare distractor. Rewrite a distractor, never extend it: a padded wrong
  statement satisfies a length target and teaches nothing. A long key beside three short distractors gives the answer
  away by shape alone, and the ordering step then puts it last every time.
- The five assessment items must reach every objective a written item can assess: at least one
  item for each knowledge objective and at least one for each skill objective, and objectiveIndex
  must name the objective that item actually tests. Five different questions about the same
  objective are still five items on one objective and they leave the skill unassessed. The
  affective objective may go unassessed, because it is judged by observation.
- Never use: "delve", "leverage", "foster", "holistic", "robust", "seamless", "it is important to
  note", "in today's world", "as an AI", "empower", "unlock", "sample", "practice figures",
  "for illustration only", "before the next voice", "your assigned groups", "the next voice".
  If you want a management line, write what a teacher says: "One at a time." / "Hulat anay." /
  "Make sure everyone gets a turn."
- NEVER write a disclaimer about whether a figure is real. Do not say "these are sample figures",
  "not an official fare", "for practice only". A teacher picks a number and uses it.
- Write money and numerals as symbols and digits everywhere, including inside spoken lines:
  ₱13, ₱11, ₱50 per kilo, -4, 0, +4. Use the peso sign, not the word PHP. Never spell a number
  out as a word.
- Never restate an objective in the activity columns. No third-person educationese like "learners
  compare prices while separating the direction of a difference from its size". If you need a
  heading, write it as a heading.
- Vary the student answers. Different groups answer at different lengths: one a bare fragment,
  one a full sentence, one just the numbers. Do not give four groups the same comma-delimited
  schema.
- Objectives start with a measurable verb and name what the learner will do. Never "understand".
- Annotations are one sentence each, and each one POINTS AT something specific that happens in
  that row. Not "the teacher used collaborative learning" but "Group 3 argued about which decade
  was warmest until the leader read the table aloud".
`;

function promptFor(input: GenerateInput, indicators: string): { system: string; user: string } {
  const system = `You are a Filipino DepEd lesson-plan writer. You write in the register of a
Teacher III in a public secondary school in Negros Occidental. You are drafting a lesson under the
ILAW framework and the 7E instructional model (Elicit, Engage, Explore, Explain, Elaborate,
Evaluate, Extend). A DepEd Master Teacher will read your output during a classroom observation, so
it has to sound like a person, be specific to this class, and be honest about what happens in fifty
minutes.

WORKED EXAMPLES AND CONTEXTS. ${exampleGuidance(input.learningArea, input.gradeLevel)}
A ${input.learningArea} lesson must not reach into another subject for its examples. If an example
would not appear in a ${input.learningArea} class at Grade ${input.gradeLevel}, do not use it.
${VOICE_RULES}
You always reply with a single JSON object and nothing else.`;

  /**
   * Scope rules that depend on the class in front of the teacher, not on the subject. They are
   * separate from VOICE_RULES because they are conditional: a Grade 1 Mother Tongue lesson and a
   * Grade 10 Science lesson cannot share a register rule.
   *
   * Gate findings this closes:
   *  - G1 MT Explore task 4 was an error-correction demand ("find the mistake and fix it"), a
   *    Grade 3+ cognitive demand wearing Grade 1 language.
   *  - A Grade 1 learner line drifted into adult reflection about "my life".
   *  - Two English scaffolding stubs appeared inside an all-Hiligaynon lesson.
   */
  const youngLearners = /^\s*(1|2)\b/.test(input.gradeLevel);
  const motherTongueLesson = /mother\s*tongue/i.test(input.learningArea);
  const contextRules = [
    youngLearners
      ? '- This is a Grade 1-2 class. Learner lines are short, concrete, child-sized sentences. No learner line may reflect on "my life", draw a life lesson, or speak in an adult register. A six-year-old answers about the thing in front of them.'
      : '',
    motherTongueLesson
      ? `- This is a Mother Tongue lesson. Every teacher and learner line is written in ${input.motherTongue}. English appears only in the objectives, the annotations and recorded glosses. Never put an English scaffolding line inside an all-Mother-Tongue lesson.`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  /**
   * Task variety is also grade-scoped. The generic rule asked for "find the error in a worked
   * example" at every grade, which is how a Grade 1 lesson ended up auditing a faulty sentence.
   */
  const taskVariety = youngLearners
    ? 'At least one task must ask for something different in kind: continue a pattern, sort or match cards, or draw and label. Do NOT ask Grade 1-2 learners to find an error in a worked example; auditing a faulty sentence is a Grade 3+ demand.'
    : 'At least one task must ask for something different in kind: continue a plot, find the error in a worked example, or compare two cards and say which is wrong.';

  const user = `Draft a Grade ${input.gradeLevel} ${input.learningArea} lesson.

School: ${input.schoolName}
Division: ${input.division}
Teacher: ${input.teacherName}, ${input.teacherPosition}
Section: ${input.section}
Class size: ${input.classSize}
Learner level: ${input.learnerLevel}
Competency code: ${input.competencyCode}
Mother tongue: ${input.motherTongue}
Teacher's contextualization note, in her own words: "${input.contextNotes}"
Date: ${input.date}

Use this competency and build the lesson around it. If the note above names a local thing, the
lesson MUST use it in the Explore or Elaborate part.

THE TEACHER HAS ALREADY MADE THESE DECISIONS. DO 016 s. 2026 par.25(a) reserves them to her, so you
must NOT redefine, improve or replace any of them. Your job is to write the prose that carries them
out, which par.25(b) permits. Copy the wording below into the plan where it belongs.

Topic, chosen by the teacher: "${input.topic}"
Learning competency, written by the teacher: "${input.competencyText}"
Objectives, written by the teacher:
  K: ${input.decisions.objectives.knowledge}
  S: ${input.decisions.objectives.skills}
  A: ${input.decisions.objectives.attitude}
Key concepts the teacher selected: ${input.decisions.concepts}
Strategies the teacher chose: ${input.decisions.strategies}
Assessment form the teacher chose: ${input.decisions.assessmentForm}
Teacher's context, in her own words: "${input.contextNotes}"

Return the teacher's three objective sentences VERBATIM in "objectives", her key terms VERBATIM in
"keyTerms", and her topic and competency VERBATIM in "topic" and "learningCompetency". Do not
paraphrase them. Every row you write must be an enactment of HER decisions, not a new plan.

Return JSON with exactly these keys:
{
 "topic": string,
 "contentStandard": string,
 "performanceStandard": string,
 "learningCompetency": string,
 "keyTerms": string[3-6],
 "objectives": [{"domain":"K"|"S"|"A","text":string}] exactly 3, K then S then A,
 "materials": string[4-9],
 "indicators": number[3-6]  (choose from ${indicators}),
 "engagePairs": [{"prompt":string,"reply":string}] exactly 2,
 "rows": [{"part":string, "teacher":Line[], "student":Line[], "annotations":[{"indicatorNumber":number,"body":string}]}] exactly 8,
 "motherTongue": [{"text":string,"gloss":string,"role":"prompt"|"answer"}] exactly 3, all in ${input.motherTongue}, at least one "prompt";
 "ipConnection": {"text":string,"sourceRef":string},
 "feedback": [{"text":string,"row":string}] min 2,
 "crossCurricular": [{"area":string,"text":string,"row":string}] min 1,
 "groupTasks": [{"name":string,"task":string,"minutes":number,"guideQuestions":string[2-4]}] exactly 4,
 "rubric": [{"name":string,"descriptors":string[4]}] exactly 4 criteria, 4 levels each, short observable phrases,
 "evaluate": [{"objectiveIndex":0-2,"stem":string,"options":string[4],"answerIndex":0-3,"stimulusText":string}] 5 items that TOGETHER reach every assessable objective -- at least one item per knowledge objective and per skill objective, with objectiveIndex naming the objective that item actually tests,
 "recapBullets": string[2-4],
 "engageBullets": string[2-4],
 "explainBullets": string[4-6],
 "elaborateBullets": string[2-4],
 "extendBullets": string[2-4],
 "deckNotes": [{"section":string,"notes":string}] at least 8, one per deck section,
 "elk": {"whatINeedToKnow":string[3],"reviewWarmups":string[3-5],"readingTitle":string,"readingParagraphs":string[2-4],"guidedTitle":string,"guidedSteps":string[3-6],"whatsMoreTitle":string,"whatsMore":string[3-5],"explainHeading":string},
 "references": [{"title":string,"publisher":string,"url":string}] 2-6 REAL urls that exist,
 "claims": [{"text":string,"sourceUrl":string}] 1-4, each sourceUrl MUST be one of your references
}

Hard requirements:
${contextRules}
- Annotate EVERY indicator from 1 to 9 at least once across the eight rows. Eight rows and nine
  indicators means at least one row carries two annotations. Every number you annotate must also
  appear in "indicators".
- The classroom has NO projector, NO television, NO internet and NO smart board. Materials must be
  things the teacher can carry, print or write: manila paper, markers, chalk, printed tables,
  number cards, rulers. Never list a device the school does not have.
- Use every key term you list somewhere in the teacher or student lines, in those words, AND
  somewhere in the ELK: in "whatINeedToKnow", in the reading paragraphs, or in a lessonProper
  paragraph. The kit is checked term by term, and one term missing from the kit refuses the export.
- The four group tasks must NOT share a sentence frame. Different verbs alone is not variety. At
  least one group must work a decrease and one an increase, and ${taskVariety} If all four tasks are
  the same arithmetic with a different commodity, rewrite them.
- A card's name must describe the task it actually asks for. Call a card "continue" only when it
  extends a plot or sequence the class has already begun; a there-and-back pair is not a
  continuation, and a card that checks a statement is an error check, not a continuation.
- The five assessment items must NOT share a stem frame. All five asking the same question with
  different numbers is a template: use at least three different stem shapes across the five
  (identify, represent or draw, compare, explain why, find and fix), and do not send every item to
  one objective. At least one item must test each knowledge objective and each skill objective.
- At least TWO of the five assessment items must be stimulus-based: give each a short table, chart,
  set of readings or a worked record in "stimulusText", and make the stem refer to it. The export
  refuses a plan with zero stimulus-based items.
- If a stem names a table, chart, graph, figure, record or readings, the item's "stimulusText" MUST
  carry that table or record's data in readable text. If there is no such stimulus, the stem must
  not mention one. A learner told to "read the table" must find a table on the page.
- The ELK is written for ONE learner at home, with no teacher and no group work. Address the learner
  as "you". Never say "Group 1", "Group 2" or "your group"; turn every group task into a solo
  instruction. Define the lesson's central skill in "whatINeedToKnow" in plain words BEFORE the
  learner is asked to use it, including how the value is computed when the lesson computes one.
  When a step asks the learner to draw a number line, give the scale and the range. The first guided
  step says what to prepare, in plain words (paper, pencil, ruler). The "explainHeading" is a short
  heading in the same language as the rest of the kit, not a sentence. Say what to do
  when stuck: reread the worked example, check the answer key, or try the warm up again.
- "rows" must be in this exact order and use these exact "part" strings:
  ${PART_KEYS.map((p) => `"${p}"`).join(', ')}
- EACH ROW HAS A FIXED SHAPE. The number of lines and their kinds differ per part, on purpose, so
  no two rows read as the same template. Follow the beat sheet exactly: do not add or drop a line.
  Preliminary Activities: 3 beats, action, short speech, action.
  Elicit: 2 beats, one recall question that ends in a question mark, then one confirmation that
    follows the learner's answer. The student column must carry the answer the confirmation
    responds to. Two bare confirmations with no question is a structural defect. Elicit may not
    mention groups, presenters or stations: they do not exist yet.
  Engage: 4 beats, action showing the material, one hook question of 25 words or fewer, then
    exactly TWO learner lines. Return the two prompt/reply pairs in "engagePairs", one reply per
    prompt, in order. Put only the material action in the Engage row's teacher list and leave that
    row's student list EMPTY: the pair list owns those lines. Each learner line must answer a
    question actually asked in this row. No learner line may state a generalisation, a rule, or a
    both-sides comparison ("pareho", "the same on both sides"): that synthesis belongs to Explain.
    Engage may not mention groups, presenters or stations either, and it may not re-ask the Elicit
    question.
  Explore: 5 beats in THIS ORDER: action distributing, one instruction, one grouping instruction,
    one time call ("You have 12 minutes"), then the monitoring action LAST ("Circulates among the
    groups..."). The monitoring action goes after the time call, never before it. DO NOT write the
    group tasks in this row. The four group tasks are supplied separately in "groupTasks" and
    inserted automatically between the time call and the monitoring line. Writing them again here
    prints every task twice, which is the worst defect this document can have. The learner column
    in Explore records one raw finding per group, saying what that group found; it is not a speech
    and must not be labelled as a report ("Group N reports"). Write it as a NOTE: a value, a mark,
    or a short correction, not a full spoken sentence. Explain is the first time the finding is
    spoken in a full sentence; do not repeat the Explore note as another spoken answer. The
    reporting happens once, in Explain. Stage directions alone are not learner output.
  Explain: the teacher column has one call for reports, then ONE SHORT INVITATION PER GROUP that
    asks for that group's finding, then one synthesis question, one board-summary action, one
    closing definition. The teacher column must NEVER contain a group's answer, a value, or a
    learner's line: the findings belong to the STUDENT column only. A group answer or value inside
    the teacher column is a structural defect, because the reader cannot tell who is speaking.
    In the student column the four findings must differ in shape: one a bare value, one a full
    sentence with "because", one just the numbers, one a correction that states the right value and
    why it is right. No finding may be a question. Four lines beginning "Group N finding:" is the
    template this rule exists to prevent. The closing definition is the LAST teacher line in
    Explain: no question may follow it. Praise or a confirmation appears only immediately after a
    learner line, never before the first report. Write one invitation per group and then ONE
    synthesis question, not four separate recall questions.
  Elaborate: 3 beats, one application question, one learner-work action, one sharing invitation.
  Evaluate: 2 beats, one instruction, one silent-work action.
  Extend: 2 beats, one assignment, one clarification question.
  If two rows end up with the same number of lines and the same shape, you have ignored this and
  the plan will read as a template.
- USE ONE SET OF FIGURES FOR THE WHOLE LESSON. The amounts shown in Engage must be the same amounts
  the groups work with in Explore. Never introduce a second fare pair or a second price pair.
- A hook question is 25 words at most. If it needs more, ask two questions instead.
- The synthesis question asks how the group work TOGETHER shows the idea. Refer to the work as a
  whole; do not re-list every task, card or group name. Do NOT use an example from another subject,
  and never splice a group's label into the sentence.
- In EVERY row, the teacher column holds only what she says and does. Never place a learner's
  answer, value or question in the teacher column, and never repeat a learner line there. A learner
  line appears exactly once in the whole document: never in the teacher column, and never repeated
  in another row. If a confirmation has no learner answer above it, the student column is missing
  that answer.
- In Explain, every learner line must answer a question the teacher actually asked. A group may not
  volunteer a question back unless the teacher's preceding line invited it, and if a learner asks
  something the teacher must answer it in her next line.
- A turn-taking instruction belongs in Explore only. Never open Engage or Explain with one.
- One short, unhedged praise line per Engage and per Explain. "Thank you, that was clear." Nothing
  longer.
- Name the place once, where it does work. Do not keep re-planting "in Himamaylan" as a flag.
- Every row needs at least one annotation. Annotate only the indicators you chose.
- "teacher" lines use kind "speech" for what she says, "action" for what she does, "heading" for a
  sub-heading like "Group 1: Reading the Map", "numbered" with "items" for a numbered list.
- "student" lines use kind "answer" for written work, "speech" for what a learner says, "action"
  for what learners do. Do not put quotation marks in any text; the renderer adds them.
- The correct option must NOT always be the longest. Vary answerIndex across 0,1,2,3.
- references: only URLs you are certain exist. Prefer deped.gov.ph, noaa.gov, nasa.gov,
  wikipedia.org, britannica.com. Do not invent deep links.`;

  return { system, user };
}

/* ------------------------------------------------------------------ */
/* Assembly helpers                                                     */
/* ------------------------------------------------------------------ */

/** A text block. The contract stores punctuation in the run text, so quotes live here. */
const para = (text: string, extra: Partial<Extract<Block, { kind: 'para' }>> = {}): Block => ({
  kind: 'para',
  runs: [{ text }],
  ...extra,
});

/**
 * A row must not END with a bare confirmation. The model writes the reaction after the closing
 * definition or the final action, where it responds to nothing: in a two-column plan there is no
 * learner turn at that point. Code owns structure, so the trailing reaction is removed here.
 *
 * Only short praise or redirect lines are eligible. A closing sentence, even one that begins with
 * thanks, is longer than seven words and is never touched.
 */
export function stripTrailingConfirmations(blocks: Block[]): Block[] {
  const confirmation = /^["“']?(sakto|tama|very good|good|good job|thank you|thanks|try again|check|sige|go on|correct|that'?s right|right)\b/i;
  const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
  const out = [...blocks];
  while (out.length > 1) {
    const last = out[out.length - 1];
    if (last.kind !== 'para' || (last as { role?: string }).role !== 'speech') break;
    const text = last.runs.map((r) => r.text).join('').trim();
    if (!confirmation.test(text) || words(text) > 7) break;
    out.pop();
  }
  return out;
}

/**
 * Drop a shorter speech line whose whole text is contained in a longer line of the same column.
 * The model writes an instruction, then repeats each of its sentences as separate lines (Gate D run
 * 18: the Evaluate instruction and its two sentences). Exact dedupe cannot see that; the content is
 * not lost by removing the shorter copy because the longer line still carries it.
 */
export function dropContainedLines(blocks: Block[]): Block[] {
  const textOf = (b: Block) =>
    b.kind === 'para' && (b as { role?: string }).role !== 'action'
      ? mtLineNorm(b.runs.map((r) => r.text).join(''))
      : '';
  const texts = blocks.map(textOf);
  return blocks.filter((b, i) => {
    const t = texts[i];
    if (!t || t.length < 10) return true;
    return !texts.some((other, j) => j !== i && other.length > t.length && other.includes(t));
  });
}

/**
 * Recorded feedback strategies for the plan. Two entries in the SAME row are not two strategies:
 * `language.feedback` requires at least two distinct rows, so this pads until two rows are covered,
 * using a real teacher line from the row it records. An earlier version stopped at two ENTRIES,
 * which let two Evaluate records exhaust the loop and fail the check with `1 row`.
 */
export function feedbackStrategiesFor(
  feedback: Draft['feedback'],
  rows: Row[],
): { text: string; row: PartKey }[] {
  const floor = 10;
  const lineText = (b: Block) =>
    (b as { runs?: { text: string }[] }).runs?.map((r) => r.text).join('').trim() ??
    (b as { task?: string }).task?.trim() ??
    '';
  const rowText = (part: PartKey) => {
    const row = rows.find((r) => r.part === part);
    if (!row) return '';
    return mtLineNorm([...row.teacherActivity, ...row.studentActivity].map(lineText).join(' '));
  };
  /**
   * A record may only name a line that SURVIVED assembly. The final cleanup drops trailing
   * confirmations and contained duplicates, so a draft feedback line can be gone by the time the
   * plan is built; recording it anyway fails `language.feedback` on a sentence the reader cannot
   * find (Gate D run 19, Elicit).
   */
  const kept = feedback
    .filter((f) => {
      if (f.text.trim().length < floor) return false;
      const part = normalisePart(f.row);
      return rowText(part).includes(mtLineNorm(f.text));
    })
    .map((f) => ({ text: f.text.trim(), row: normalisePart(f.row) }));
  const covered = () => new Set(kept.map((k) => k.row)).size;
  const cue = /sakto|tama|try again|very good|good|why|check|recount|again|next step/i;
  for (const rowObj of rows) {
    if (covered() >= 2) break;
    if (kept.some((k) => k.row === rowObj.part)) continue;
    const candidates = rowObj.teacherActivity.map(lineText).filter((t) => t.length >= floor);
    const line = candidates.find((t) => cue.test(t)) ?? candidates[0];
    if (line) kept.push({ text: line, row: rowObj.part });
  }
  return kept.slice(0, 4);
}

/** Drop a repeated identical paragraph from one column, keeping the first occurrence. */
function dedupe(blocks: Block[]): Block[] {
  const seen = new Set<string>();
  const out: Block[] = [];
  for (const b of blocks) {
    if (b.kind === 'para') {
      const key = b.runs.map((r) => r.text).join('').trim().toLowerCase();
      if (key && seen.has(key)) continue;
      if (key) seen.add(key);
    }
    out.push(b);
  }
  return out.length ? out : blocks;
}

function toBlocks(lines: Draft['rows'][number]['teacher'], side: 'teacher' | 'student'): Block[] {
  const out: Block[] = [];
  for (const l of lines) {
    if (l.kind === 'numbered') {
      // One paragraph per item, each flagged as a numbered list entry.
      for (const item of (l.items ?? []).map((x) => x.trim()).filter(Boolean)) {
        out.push(para(item, { list: 'numbered' }));
      }
      continue;
    }
    const text = (l.text ?? '').trim();
    if (!text) continue;
    // Strip any quotes or brackets the model added. This function owns the punctuation, so a
    // speech line can never fail the quotation validator and an action line is always bracketed.
    const bare = text.replace(/^["\u201c'(\[]+/, '').replace(/["\u201d')\]]+$/, '').trim();
    if (!bare) continue;
    if (l.kind === 'speech') out.push(para(`"${bare}"`, { role: 'speech' }));
    else if (l.kind === 'action') out.push(para(`(${bare})`, { role: 'action' }));
    else if (l.kind === 'heading') out.push(para(bare, { role: 'heading', bold: true }));
    else out.push(para(bare, { role: 'answer' }));
  }
  return out.length ? out : [para('(The class works on the task.)', { role: 'action' })];
}

function annotation(draftAnn: { indicatorNumber: number; body: string }): Annotation {
  const ind = COT_INDICATORS.find((i) => i.number === draftAnn.indicatorNumber) ?? COT_INDICATORS[0];
  return {
    indicatorNumber: ind.number,
    ppstCode: ind.ppstCode,
    shortName: ind.shortName,
    body: draftAnn.body.trim(),
  };
}

function normalisePart(p: string): PartKey {
  const exact = PART_KEYS.find((k) => k.toLowerCase() === p.trim().toLowerCase());
  return exact ?? 'Engage';
}

/**
 * Order the options shortest to longest, as Section 6.8 requires, breaking exact ties
 * alphabetically.
 *
 * A hash ordering was tried and reverted: `evaluate.ordering` enforces 6.8 and failed every item,
 * so generation could never complete. The consequence of length ordering is that the key clusters
 * on the longest option, which is why `evaluate.balance` warns rather than blocks.
 */
export function orderOptions(opts: string[], answerIndex: number, seed = 0): { options: { id: string; text: string }[]; answerId: string } {
  const withIds = opts.map((text, i) => ({ id: `o${i + 1}`, text: text.trim(), correct: i === answerIndex }));
  const sorted = [...withIds].sort((a, b) => a.text.length - b.text.length || a.text.localeCompare(b.text));
  /**
   * Equal-length options are indistinguishable by the ordering rule, so their relative order
   * carries no information. Sorting them alphabetically alone made the key land on the same letter
   * in 4 of 5 items on a Web Design draft (all keys tied at the same length). Rotating each
   * equal-length group by a stable per-item offset spreads the key without changing any text and
   * without breaking the shortest-to-longest order.
   */
  const ordered: typeof sorted = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i + 1;
    while (j < sorted.length && sorted[j].text.length === sorted[i].text.length) j++;
    const group = sorted.slice(i, j);
    const shift = group.length > 1 ? (((seed % group.length) + group.length) % group.length) : 0;
    ordered.push(...group.slice(shift), ...group.slice(0, shift));
    i = j;
  }
  return {
    options: ordered.map(({ id, text }) => ({ id, text })),
    answerId: ordered.find((o) => o.correct)?.id ?? ordered[0].id,
  };
}

/* ------------------------------------------------------------------ */
/* Deck                                                                 */
/* ------------------------------------------------------------------ */

function buildDeck(d: Draft, plan: { gradeLevel: string; learningArea: string; teacherName: string; teacherPosition: string }) {
  const notes = (section: string, fallback: string) =>
    d.deckNotes.find((n) => n.section.toLowerCase().includes(section.toLowerCase()))?.notes ?? fallback;

  const slides: LessonPlan['deck']['slides'] = [];
  type SlideIn = Omit<LessonPlan['deck']['slides'][number], 'showBackToAgenda'>;
  const push = (s: SlideIn) => {
    slides.push({ showBackToAgenda: s.section !== 'agenda', ...s });
    return s.id;
  };

  push({
    id: 's01',
    section: 'title',
    title: d.topic,
    bullets: [`${plan.learningArea} ${plan.gradeLevel}`, plan.teacherName],
    speakerNotes:
      notes('title', `Say the topic and what the class will be able to do by the end. ` +
        `Introduce yourself as ${plan.teacherName}, ${plan.teacherPosition}.`),
    tracesTo: 'Preliminary Activities',
  });

  push({
    id: 's02',
    section: 'objectives',
    title: 'What we will be able to do',
    bullets: d.objectives.map((o) => o.text),
    speakerNotes: notes('objectives', 'Read each objective. Point at the verb. Tell them these are what you will check at the end.'),
    tracesTo: 'Elicit',
  });

  const agendaId = push({
    id: 's03',
    section: 'agenda',
    title: 'Our route today',
    bullets: [],
    agendaLinks: [
      { label: 'Recall', targetSlideId: 's05' },
      { label: 'Hook', targetSlideId: 's06' },
      { label: 'Group work', targetSlideId: 's07' },
      { label: 'Explanation', targetSlideId: 's11' },
      { label: 'Application', targetSlideId: 's13' },
      { label: 'Quiz', targetSlideId: 's14' },
      { label: 'Assignment', targetSlideId: 's16' },
    ],
    speakerNotes: 'Every part is a link. Click to jump, and use "Back to agenda" to come back.',
  });

  push({
    id: 's04',
    section: 'mood',
    title: 'Emotional weather check',
    bullets: ['Sunny', 'Cloudy', 'Rainy'],
    speakerNotes: notes('mood', 'Ask each learner to show sun, cloud or rain with their hand. Do not force anyone to explain.'),
    tracesTo: 'Preliminary Activities',
  });

  push({
    id: 's05',
    section: 'recap',
    title: 'Last meeting',
    bullets: d.recapBullets,
    speakerNotes: notes('recap', 'Ask two learners to recall the previous lesson before you tell them.'),
    tracesTo: 'Elicit',
  });

  push({
    id: 's06',
    section: 'engage',
    title: 'Look at this',
    bullets: d.engageBullets,
    speakerNotes: notes('engage', 'Give them fifteen seconds to look before anyone speaks. Then take three answers.'),
    tracesTo: 'Engage',
  });

  d.groupTasks.forEach((g, i) => {
    push({
      id: `s0${7 + i}`,
      section: 'explore',
      title: g.name,
      bullets: [],
      groupIndex: i,
      speakerNotes: notes('explore', `${g.task} ${g.minutes} minutes, then two minutes to report.`),
      tracesTo: 'Explore',
    });
  });

  const explain = d.explainBullets;
  const half = Math.ceil(explain.length / 2);
  push({
    id: 's11',
    section: 'explain',
    title: 'What we found',
    bullets: explain.slice(0, half),
    speakerNotes: notes('explain', 'One idea per slide. Ask a learner to restate each point in their own words.'),
    tracesTo: 'Explain',
  });
  push({
    id: 's12',
    section: 'explain',
    title: 'Why it matters',
    bullets: explain.slice(half),
    speakerNotes: notes('explain', 'Connect the idea to the barangay. Keep it to three sentences.'),
    tracesTo: 'Explain',
  });

  push({
    id: 's13',
    section: 'elaborate',
    title: 'Your own application',
    bullets: d.elaborateBullets,
    speakerNotes: notes('elaborate', 'They write one sentence. Circulate and read three aloud, with permission.'),
    tracesTo: 'Elaborate',
  });

  push({
    id: 's14',
    section: 'evaluate',
    title: 'Quick check',
    bullets: [`${d.evaluate.length} items`, 'Answer on your paper', 'No talking'],
    speakerNotes: notes('evaluate', 'Read each item aloud once. Sixty seconds per item. Collect the papers.'),
    tracesTo: 'Evaluate',
  });

  push({
    id: 's15',
    section: 'answer',
    title: 'Answer key',
    bullets: [],
    speakerNotes: 'Reveal only after papers are collected. Ask one learner per item to explain why.',
    tracesTo: 'Evaluate',
  });

  push({
    id: 's16',
    section: 'extend',
    title: 'Assignment',
    bullets: d.extendBullets,
    speakerNotes: notes('extend', 'Give the assignment in one sentence. Write it on the board.'),
    tracesTo: 'Extend',
  });

  push({
    id: 's17',
    section: 'closing',
    title: 'Sources',
    bullets: d.references.slice(0, 4).map((r) => `${r.publisher}: ${r.title}`),
    speakerNotes: 'Keep this slide for your records. It is not shown to the class during the quiz.',
    tracesTo: 'Extend',
  });

  return { slides, agendaSlideId: agendaId };
}

/* ------------------------------------------------------------------ */
/* Assemble                                                             */
/* ------------------------------------------------------------------ */

export interface GenerateInput {
  teacherName: string;
  teacherPosition: string;
  schoolName: string;
  division: string;
  schoolYear: string;
  gradeLevel: string;
  learningArea: string;
  section: string;
  competencyCode: string;
  learnerLevel: string;
  classSize: string;
  motherTongue: string;
  contextNotes: string;
  date: string;
  time: string;
  reviewerName: string;
  reviewerPosition: string;
  observerName: string;
  observerPosition: string;
  /**
   * The teacher's own decisions. DO 016 par.25(a) reserves these to the teacher, so they arrive
   * already made and the model is told to draft prose around them, never to redefine them.
   */
  topic: string;
  competencyText: string;
  decisions: {
    objectives: { knowledge: string; skills: string; attitude: string };
    concepts: string;
    strategies: string;
    assessmentForm: string;
  };
}

export function assemblePlan(draft: Draft, input: GenerateInput, references: Reference[], claims: { text: string; sourceUrl: string }[]): LessonPlan {
  /**
   * The teacher's decisions, taken verbatim. The model never sees these as things to improve: the
   * prompt hands them over as fixed inputs, and the assembler writes them into the plan unchanged.
   * `checkDecisionOwnership` then proves every one carries the teacher's own words.
   */
  const objectives = [
    { domain: 'K' as const, text: input.decisions.objectives.knowledge.trim() },
    { domain: 'S' as const, text: input.decisions.objectives.skills.trim() },
    { domain: 'A' as const, text: input.decisions.objectives.attitude.trim() },
  ];
  const now = new Date().toISOString();
  const teacherTerms = parseKeyTerms(input.decisions.concepts);
  // Materials the teacher said she does not have must not appear in the list.
  const materials = draft.materials
    .filter((m) => !/projector|television|\bTV\b|smart ?board|screen/i.test(m))
    .slice(0, 9);
  if (materials.length === 0) materials.push('Manila paper', 'Markers');

  const rows: Row[] = draft.rows.map((r) => ({
    part: normalisePart(r.part),
    // Dedupe: a repeated identical line in one column is the most mechanical tell there is, and it
    // costs nothing to remove here rather than hope the model never repeats itself.
    teacherActivity: stripTrailingConfirmations(dedupe(toBlocks(r.teacher, 'teacher'))),
    studentActivity: dedupe(toBlocks(r.student, 'student')),
    annotations: r.annotations.map(annotation),
  }));

  const rowFor = (part: PartKey) => rows.find((r) => r.part === part);

  /**
   * Engage is built from typed pairs when the draft carries them. The two parallel arrays cannot
   * express "two replies, each answering its own prompt"; `engagePairs` can, and Zod enforces
   * exactly two. The material action stays from the draft row; the prompts and replies come from
   * the pairs in order. Legacy drafts without the field keep the old path.
   */
  if (draft.engagePairs?.length) {
    const engageRow = rowFor('Engage');
    if (engageRow) {
      const actions = engageRow.teacherActivity.filter(
        (b) => !(b.kind === 'para' && (b as { role?: string }).role === 'speech'),
      );
      engageRow.teacherActivity = [
        ...actions,
        ...draft.engagePairs.map((p) =>
          para(`"${p.prompt.trim().replace(/^["“]|["”]$/g, '')}"`, { role: 'speech' }),
        ),
      ];
      engageRow.studentActivity = draft.engagePairs.map((p) =>
        para(`"${p.reply.trim().replace(/^["“]|["”]$/g, '')}"`, { role: 'speech' }),
      );
    }
  }

  /**
   * The validators require the language evidence to appear IN the rows, not only in the evidence
   * register. Rather than hope the model duplicates its own sentences, the assembler places them:
   * the mother tongue prompts go into Engage, the IP connection into Elaborate, and each feedback
   * and cross-curricular line into the row it names.
   */
  const explore = rowFor('Explore');
  if (explore) {
    /**
     * Gate D run 9, finding S9-1: the group tasks were appended after the teacher's monitoring
     * action and time call, so the column read "hand out cards, form groups, circulate, 14
     * minutes" and only then gave the tasks. Tasks are now spliced in after the last thing the
     * teacher says and before any trailing stage direction, which is the order a room runs in.
     */
    let insertAt = explore.teacherActivity.length;
    for (let i = explore.teacherActivity.length - 1; i >= 0; i--) {
      const b = explore.teacherActivity[i];
      if (b.kind === 'para' && b.role === 'speech') {
        insertAt = i + 1;
        break;
      }
    }
    const taskBlocks: Block[] = draft.groupTasks.map((g) => ({
      kind: 'groupTask' as const,
      heading: g.name,
      task: g.task,
      minutes: g.minutes,
      blocks: [
        para('Read the task with your group, then answer the guide questions on your activity sheet.', {
          role: 'instruction',
        }),
      ],
      guideQuestions: g.guideQuestions,
    }));
    explore.teacherActivity.splice(insertAt, 0, ...taskBlocks);
  }

  const engage = rowFor('Engage');
  /**
   * Gate D caught this on the sixth pass: the assembler appended all three mother-tongue lines to
   * Engage while the model had already placed the same sentences in its own rows, so every
   * Hiligaynon line printed twice in the document. Now each line is located where the model
   * actually used it, and only a line that appears nowhere is injected.
   */
  /** Fold case, punctuation and spacing so a line is recognised however the model punctuated it. */
  // One implementation, shared with `checkMotherTonguePlacement`. Two normalisers answering the
  // same question is how a line could be "placed" to the writer and "missing" to the checker.
  const mtNorm = mtLineNorm;
  const blockMt = (b: Block) =>
    mtNorm((b as { runs?: { text: string }[] }).runs?.map((x) => x.text).join('') ?? '');
  const columnText = (r: Row) =>
    mtNorm(
      [...r.teacherActivity, ...r.studentActivity]
        .map((b) => {
          const any = b as { runs?: { text: string }[]; task?: string; heading?: string };
          return [any.runs?.map((x) => x.text).join('') ?? '', any.task ?? '', any.heading ?? ''].join(' ');
        })
        .join(' '),
    );

  /**
   * MOVES, NEVER DELETES. Every mother-tongue line has to end up somewhere in the document: either
   * where the model already used it, or injected into Engage. Gate D run 6 found the assembler
   * printing all of them twice; Gate D run 7 warned that the opposite fault, de-duplicating by
   * dropping, would leave a Negros Occidental plan with a single Hiligaynon sentence. Neither can
   * happen now, and `checkMotherTonguePlacement` fails generation if either does.
   */
  const placedRows: (PartKey | undefined)[] = draft.motherTongue.map(() => undefined);
  const unplaced: number[] = [];

  draft.motherTongue.forEach((m, i) => {
    const needle = mtNorm(m.text);
    const host = needle ? rows.find((r) => columnText(r).includes(needle)) : undefined;
    if (host) placedRows[i] = host.part;
    else unplaced.push(i);
  });

  // A line the model never used is injected rather than discarded: prompts to the teacher, answers
  // to the learners.
  for (const i of unplaced) {
    const m = draft.motherTongue[i];
    const home = engage ?? rows[0];
    const bucket = m.role === 'answer' ? home.studentActivity : home.teacherActivity;
    bucket.push(para(`"${m.text.trim()}"`, { role: 'speech' }));
    placedRows[i] = home.part;
  }

  // The plan must carry at least one mother-tongue line in Engage. If every line landed elsewhere,
  // MOVE one there: take it out of its own row and put it in Engage. Nothing is deleted.
  if (engage && !placedRows.includes('Engage')) {
    const i = 0;
    const needle = mtNorm(draft.motherTongue[i].text);
    for (const r of rows) {
      r.teacherActivity = r.teacherActivity.filter((b) => !blockMt(b).includes(needle));
      r.studentActivity = r.studentActivity.filter((b) => !blockMt(b).includes(needle));
      // Moving a line out must never empty a column: the contract floors both at one block, and
      // Section 16's first case failed exactly here when the only learner line was the one moved.
      if (r.teacherActivity.length === 0) {
        r.teacherActivity = [para('(The teacher sets the task and waits.)', { role: 'action' })];
      }
      if (r.studentActivity.length === 0) {
        r.studentActivity = [para('(The class works on the task.)', { role: 'action' })];
      }
    }
    engage.teacherActivity.push(para(`"${draft.motherTongue[i].text.trim()}"`, { role: 'speech' }));
    placedRows[i] = 'Engage';
  }

  /**
   * Gate D run 8, finding S3: an answer was placed in an earlier part than the prompt it answered,
   * so a learner replied to a question nobody had asked yet. Placing each line is not enough; it
   * has to be answerable where it sits. An answer that lands before its prompt is MOVED forward to
   * the prompt's row, never deleted.
   */
  const rowIndex = (part: PartKey) => PART_KEYS.indexOf(part);
  const promptIdx = draft.motherTongue.findIndex((m) => m.role !== 'answer');
  if (promptIdx >= 0) {
    draft.motherTongue.forEach((m, i) => {
      if (m.role !== 'answer') return;
      const at = placedRows[i];
      const promptAt = placedRows[promptIdx];
      if (!at || !promptAt) return;
      if (rowIndex(at) >= rowIndex(promptAt)) return;
      const needle = mtNorm(m.text);
      for (const r of rows) {
        r.teacherActivity = r.teacherActivity.filter((b) => !blockMt(b).includes(needle));
        r.studentActivity = r.studentActivity.filter((b) => !blockMt(b).includes(needle));
        if (r.teacherActivity.length === 0) {
          r.teacherActivity = [para('(The teacher sets the task and waits.)', { role: 'action' })];
        }
        if (r.studentActivity.length === 0) {
          r.studentActivity = [para('(The class works on the task.)', { role: 'action' })];
        }
      }
      const host = rows.find((r) => r.part === promptAt);
      if (host) host.studentActivity.push(para(`"${m.text.trim()}"`, { role: 'speech' }));
      placedRows[i] = promptAt;
    });
  }

  /**
   * SAFETY NET. Relocation must never lose a line. The two move passes match on normalised text, and
   * a short answer can be a substring of a longer line, so a move can remove more than it intended.
   * Section 16's g10-ap case and g11-core case both failed intermittently on a line ending up in no
   * row at all. Rather than chase every collision, anything missing after all moves is put back.
   */
  /**
   * WHOLE-BLOCK match, not containment.
   *
   * "sin-o ka" inside "Sa sari-sari store, kon may mamangkot kon sin-o ka, ano ang..." is a word in a
   * sentence, not the recorded line. Containment called that placed, so the plan shipped without the
   * line the teacher approved. Equality is the right question: either a block IS the line, or the
   * line is not there.
   *
   * Equality also handles the looser-dress case without duplicating: a block that is the line minus
   * its question mark is rewritten to the recorded wording rather than gaining a second copy beside
   * it. The comparison covers runs, task and heading, because last night's variant sat in a task
   * field and a runs-only scan never saw it.
   */
  const blockFull = (b: { runs?: { text: string }[]; task?: string; heading?: string }): string =>
    (b.runs ?? []).map((r) => r.text).join('') || b.task || b.heading || '';

  for (let i = 0; i < draft.motherTongue.length; i++) {
    const m = draft.motherTongue[i];
    const needle = mtNorm(m.text);
    if (!needle) continue;

    let placed = false;
    // Stop at the FIRST match. Rewriting every loose variant of the same line would put the exact
    // recorded text in the plan more than once, which fails the "exactly once, verbatim" contract --
    // the duplication failure from last night arriving by a different route.
    //
    // Match each text carrier separately and rewrite only the carrier that matched. A groupTask holds
    // its words in `task` or `heading`; replacing the whole block with a paragraph would delete the
    // task's nested blocks, so the rewrite is in place.
    const runsText = (b: { runs?: { text: string }[] }) => (b.runs ?? []).map((r) => r.text).join('');
    outer: for (const r of rows) {
      for (const key of ['teacherActivity', 'studentActivity'] as const) {
        const bucket = r[key];
        for (let k = 0; k < bucket.length; k++) {
          const b = bucket[k] as never as { runs?: { text: string }[]; task?: string; heading?: string };
          const carriers = [runsText(b), b.task ?? '', b.heading ?? ''];
          const which = carriers.findIndex((t) => t && mtNorm(t) === needle);
          if (which < 0) continue;
          const quoted = `"${m.text.trim()}"`;
          if (which === 0) {
            bucket[k] = para(quoted, { role: 'speech' });
          } else if (which === 1) {
            bucket[k] = { ...(bucket[k] as object), task: quoted } as never;
          } else {
            bucket[k] = { ...(bucket[k] as object), heading: quoted } as never;
          }
          placedRows[i] = r.part;
          placed = true;
          break outer;
        }
      }
    }
    if (placed) continue;

    const home = engage ?? rows[0];
    const bucket = m.role === 'answer' ? home.studentActivity : home.teacherActivity;
    bucket.push(para(`"${m.text.trim()}"`, { role: 'speech' }));
    placedRows[i] = home.part;
  }

  if (engage && !/mother\s*tongue/i.test(input.learningArea)) {
    // In a Mother Tongue lesson the class already answers in the mother tongue, so this English
    // action line is an English stub inside an all-Hiligaynon lesson. Gate finding, item 5.
    engage.teacherActivity.push(
      para(`(Learners may answer in ${input.motherTongue} if that is how they think it through.)`, {
        role: 'action',
      }),
    );
  }

  const elaborate = rowFor('Elaborate');
  if (elaborate) {
    // Quoted like the other register fields, so the column keeps one register.
    elaborate.teacherActivity.push(
      para(`"${draft.ipConnection.text.trim().replace(/^["“]|["”]$/g, '')}"`, { role: 'speech' }),
    );
  }

  /**
   * ORDER MATTERS. Gate D's seventh pass found the Explore column printing the wrap-up and the
   * feedback BEFORE the task cards, because two insertion passes fought each other: group tasks
   * were appended at the end while feedback was spliced in "after the last speech", which is
   * earlier in the column. Everything now appends in classroom order: the model's own lines, then
   * the task cards, then the feedback, then the cross-curricular synthesis last.
   */
  for (const f of draft.feedback) {
    const row = rowFor(normalisePart(f.row));
    if (row) row.teacherActivity.push(para(`"${f.text.trim().replace(/^["“]|["”]$/g, '')}"`, { role: 'speech' }));
  }
  for (const c of draft.crossCurricular) {
    const row = rowFor(normalisePart(c.row));
    if (row) row.teacherActivity.push(para(`"${c.text.trim().replace(/^["“]|["”]$/g, '')}"`, { role: 'speech' }));
  }

  /**
   * FINAL structural pass. Every loop above appends after the row-level dedupe ran, so a feedback
   * line that the model already wrote as a teacher line was printed twice ("Sakto, 3 units." twice
   * in Elicit), and an appended feedback line could become the row's last line with no learner turn
   * to answer. The cleanup has to be the last thing that touches the columns, not the first.
   */
  for (const row of rows) {
    row.teacherActivity = stripTrailingConfirmations(dropContainedLines(dedupe(row.teacherActivity)));
    row.studentActivity = dedupe(row.studentActivity);
  }

  /** Key terms are only listed if the lesson actually uses them. */
  const rowText = rows
    .flatMap((r) => [...r.teacherActivity, ...r.studentActivity])
    .map((b) => {
      const anyB = b as { runs?: { text: string }[]; task?: string; heading?: string };
      return [anyB.runs?.map((x) => x.text).join('') ?? '', anyB.task ?? '', anyB.heading ?? ''].join(' ');
    })
    .join(' ')
    .toLowerCase();
  /**
   * Key terms are only listed if the lesson actually uses them EVERYWHERE the consistency check
   * looks: the rows, and the learner-facing ELK. A term that appears in the plan but not in the kit
   * fails `consistency.alignment`, so it is filtered out here rather than failing generation.
   */
  const elkCorpus = [
    ...draft.elk.whatINeedToKnow,
    ...draft.elk.reviewWarmups,
    ...draft.elk.readingParagraphs,
    ...draft.elk.guidedSteps,
    ...draft.elk.whatsMore,
    ...objectives.map((o) => o.text),
    ...draft.explainBullets,
    ...draft.recapBullets,
    ...draft.engageBullets,
    draft.elk.readingTitle,
    draft.elk.guidedTitle,
    draft.elk.whatsMoreTitle,
    draft.topic,
  ]
    .join(' ')
    .toLowerCase();

  // No laundering. A term the teacher chose is listed even when the model failed to use it in the
  // rows or the kit: that is consistency.drift, a defect the teacher can see and reword. Filtering
  // it out here would hide the model's failure and leave the plan claiming terms it does not teach.
  const keyTerms = teacherTerms.length ? teacherTerms : ['evidence'];

  const evalItems: EvalItem[] = draft.evaluate.map((e, i) => {
    const { options, answerId } = orderOptions(e.options, e.answerIndex, i + 1);
    return {
      id: `E${i + 1}`,
      objectiveIndex: e.objectiveIndex,
      stimulusBased: Boolean(e.stimulusText),
      stimulus: e.stimulusText ? { text: e.stimulusText } : undefined,
      stem: e.stem.trim(),
      options,
      answerId,
    };
  });

  const sheets = draft.groupTasks.map((g, i) => ({
    groupTaskIndex: i,
    groupName: g.name,
    title: g.name,
    task: g.task,
    blocks: [],
    guideQuestions: g.guideQuestions,
    answerLineCount: 4,
  }));

  const deck = buildDeck(draft, {
    gradeLevel: input.gradeLevel,
    learningArea: input.learningArea,
    teacherName: input.teacherName,
    teacherPosition: input.teacherPosition,
  });

  const assessment = evalItems.map((e) => ({ ...e }));

  const plan = {
    schemaVersion: '1.2.0' as const,
    meta: {
      schoolName: input.schoolName,
      division: input.division,
      teacherName: input.teacherName,
      teacherPosition: input.teacherPosition,
      reviewerName: input.reviewerName,
      reviewerPosition: input.reviewerPosition,
      observerName: input.observerName,
      observerPosition: input.observerPosition,
      gradeLevel: input.gradeLevel,
      section: input.section,
      learningArea: input.learningArea,
      term: '2nd term',
      date: input.date,
      time: input.time,
      durationMinutes: 50,
      schoolYear: input.schoolYear,
      // The selection is whatever the model actually annotated, so coverage is measured against the
      // lesson's own claim rather than against all nine indicators.
      selectedIndicators: [...new Set(rows.flatMap((r) => r.annotations.map((a) => a.indicatorNumber)))].sort(
        (a, b) => a - b,
      ),
      motherTongue: input.motherTongue,
      flags: {
        includePerformanceStandard: Boolean(draft.performanceStandard),
        showIlawLabels: false,
        includeAiDeclaration: true,
        includeImages: false,
        includeRubrics: true,
        includeCharts: true,
        includeVideoLinks: false,
        lowInkMode: false,
      },
      aiDeclaration: {
        tool: 'Easy Planning (drafting assistant)',
        reason:
          'drafting the learning objectives, the Explore activity options and the English of this lesson plan, all of which I reviewed and confirmed',
        activityDescription:
          'proposing objectives and activity options, and writing the teacher and learner script, the annotations and the assessment items',
        purposes: ['lesson planning', 'content generation', 'assessment item drafting'],
        prompts: [
          `Draft a Grade ${input.gradeLevel} ${input.learningArea} lesson${input.competencyCode ? ` for competency ${input.competencyCode}` : ''}.`,
          'Propose four Explore group tasks for a fifty-minute class.',
          'Draft the teacher and learner script and the COT annotations.',
        ],
      },
    },
    inputs: {
      learnerLevel: input.learnerLevel as LessonPlan['inputs']['learnerLevel'],
      classSize: Number(input.classSize) || undefined,
      contextNotes: input.contextNotes || undefined,
      learnerNeeds: { indigenousLearners: false, learnersWithDisabilities: false, emergingLiteracy: false, emergingNumeracy: false, multilingual: false },
      availableResources: { projector: false, internet: false, printing: true, reliableElectricity: true },
    },
    partI: {
      topic: input.topic,
      contentStandard: draft.contentStandard,
      contentStandardStatus: 'drafted' as const,
      performanceStandard: draft.performanceStandard,
      learningCompetency: input.competencyText,
      competencyCode: input.competencyCode,
      keyTerms,
      objectives: objectives.map((o) => ({ domain: o.domain, text: o.text, alignedToCompetency: true })),
      learningMaterials: materials,
      learningResources: references,
    },
    partII: rows,
    language: {
      motherTongueLines: draft.motherTongue.map((m, mi) => ({
        text: m.text,
        gloss: m.gloss,
        row: (placedRows[mi] ?? 'Engage') as PartKey,
        verified: false,
        source: 'Model draft, flagged for teacher verification',
      })),
      ipConnection: {
        text: draft.ipConnection.text,
        sourceRef: draft.ipConnection.sourceRef,
        row: 'Elaborate' as PartKey,
        respectsCommunity: true,
      },
      // The contract floors each of these at 10 characters, and the voice rules now ask for short
      // reactions, so a two-word "Sige." would fail schema validation. See feedbackStrategiesFor:
      // it pads until two distinct ROWS are covered, using a real line from the row it records.
      feedbackStrategies: feedbackStrategiesFor(draft.feedback, rows),
      crossCurricular: (() => {
        const kept = draft.crossCurricular
          .filter((c) => c.text.trim().length >= 12)
          .map((c) => ({ area: c.area, text: c.text.trim(), row: normalisePart(c.row) }));
        if (!kept.length) {
          kept.push({ area: 'Language', text: 'Learners explain the answer in Hiligaynon and in English.', row: 'Explain' as PartKey });
        }
        return kept;
      })(),
    },
    claims,
    evaluate: {
      instruction: 'Read each item. Write the letter of the correct answer on your paper.',
      items: evalItems,
    },
    activitySheets: sheets,
    media: [],
    references,
    decisions: {
      objectives: {
        source: 'teacher-authored',
        teacherInput: `${input.decisions.objectives.knowledge} ${input.decisions.objectives.skills} ${input.decisions.objectives.attitude}`.trim(),
        finalText: 'partI.objectives',
        editedAt: now,
      },
      concepts: {
        source: 'teacher-authored',
        teacherInput: input.decisions.concepts,
        finalText: 'partI.keyTerms and the four Explore records',
        editedAt: now,
      },
      strategies: {
        source: 'teacher-authored',
        teacherInput: input.decisions.strategies,
        finalText: 'Explore and Explain rows',
        editedAt: now,
      },
      assessmentForm: {
        source: 'teacher-authored',
        teacherInput: input.decisions.assessmentForm,
        finalText: 'evaluate.items',
        editedAt: now,
      },
      contextualization: {
        source: 'teacher-authored',
        teacherInput: input.contextNotes,
        finalText: 'inputs.contextNotes and language.ipConnection',
        editedAt: now,
      },
      lockedAt: now,
    },
    review: {
      sections: [
        { key: 'partI', label: 'Part I', reviewed: false },
        ...PART_KEYS.map((k) => ({ key: k, label: k, reviewed: false })),
        { key: 'appendix', label: 'Activity Sheets', reviewed: false },
      ],
    },
    elk: {
      cover: {
        subjectGrade: `${input.learningArea} ${input.gradeLevel}`,
        term: '2nd term',
        topicLines: [input.topic],
        programBadge: 'STE',
      },
      guideForFacilitators: [
        'Set a quiet place where the learner can work for about forty minutes without interruption.',
        'Read the Guide for Parents aloud once, then let the learner read the lesson on their own.',
        'Prepare the materials listed at the start of the lesson: paper, pencil, ruler.',
        'Let the learner answer the Guided Activity before checking the Answer Key at the back.',
        'Check the learner\'s answers with them. Ask them to explain one answer out loud.',
      ],
      guideInMotherTongue: [],
      whatINeedToKnow: draft.elk.whatINeedToKnow,
      ksaTable: {
        knowledge: objectives.filter((o) => o.domain === 'K').map((o) => o.text),
        skill: objectives.filter((o) => o.domain === 'S').map((o) => o.text),
        attitude: objectives.filter((o) => o.domain === 'A').map((o) => o.text),
      },
      reviewWarmups: draft.elk.reviewWarmups,
      lessonProper: [
        {
          heading: `1. ${draft.topic}`,
          paragraphs: draft.elk.readingParagraphs.slice(0, 2),
        },
        {
          // The heading used to be `draft.explainBullets[0].slice(0, 60)`: a whole classroom
          // sentence cut mid-clause and reused as a title, which the ELK gate flagged. The
          // explanation paragraphs were group-report bullets, so a solo kit said "Group 1 reports".
          // `whatINeedToKnow` is the learner-facing explanation and is required to define the
          // lesson's central skill before the guided activity uses it.
          heading: `2. ${draft.elk.explainHeading?.trim() || 'What this means'}`,
          paragraphs: draft.elk.whatINeedToKnow,
        },
      ],
      readingPassage: {
        title: draft.elk.readingTitle,
        paragraphs: draft.elk.readingParagraphs,
      },
      guidedActivity: {
        title: draft.elk.guidedTitle,
        steps: draft.elk.guidedSteps,
        answerLineCount: 4,
      },
      whatsMore: {
        title: draft.elk.whatsMoreTitle,
        items: draft.elk.whatsMore,
      },
      assessment,
      answerKey: assessment.map((a) => ({ id: a.id, answerId: a.answerId })),
      references,
    },
    deck,
    provenance: {
      generatedAt: new Date().toISOString(),
      model: 'live',
      pipelineVersion: '1.2.0',
    },
  };

  const { partI: _partI, ...body } = plan;
  return LessonPlanSchema.parse({ ...plan, ...normaliseDashRanges(body) });
}

/* ------------------------------------------------------------------ */
/* The call                                                             */
/* ------------------------------------------------------------------ */

export interface GenerateResult {
  plan: LessonPlan;
  attempts: number;
  /** Which check ids refused each discarded attempt, in order. */
  attemptLog: { attempt: number; refusedBy: string[]; draftSaved?: string | null }[];
  /** Items the distractor guard touched, and whether the key survived the substitution. */
  balanceRewrites: { item: number; keyLen: number; applied: boolean; reason?: string; before?: string[]; distractors: string[]; attempt?: number }[];
  /** Key-term lines the targeted repair rewrote, and every rejection. Empty when drift never fired. */
  keyTermRepairs: KeyTermRepair[];
  /** Present only when the attempts ran out on plan-defect grade failures. */
  residualDefects?: ResidualDefect[];
  issues: string[];
  droppedReferences: string[];
  usage?: { prompt: number; completion: number };
}

/**
 * A numeric range in body text must use a plain hyphen, not an en dash (Gate D run 25, g11-core:
 * "zones 1–2"). The style contract forbids U+2013 outside Part I; relaxing the check would let a
 * prose en dash through. This transform is scoped to digit–en dash–digit only, so a prose en dash
 * still fails `text.dashes`. Part I is not passed through here and keeps its date/time ranges.
 */
export function normaliseDashRanges<T>(value: T): T {
  if (typeof value === 'string') {
    return value.replace(/(\d)\s*\u2013\s*(\d)/g, '$1-$2') as T;
  }
  if (Array.isArray(value)) {
    return value.map((v) => normaliseDashRanges(v)) as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = normaliseDashRanges(v);
    }
    return out as T;
  }
  return value;
}

async function callModel(system: string, user: string, key: string, base: string, model: string) {
  const res = await fetch(`${base.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      response_format: { type: 'json_object' },
      // No `temperature`: this model rejects anything but its default value.
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Model call failed (${res.status}): ${body.slice(0, 400)}`);
  }
  const json = await res.json();
  const content = json.choices?.[0]?.message?.content;
  if (!content) throw new Error('Model returned no content.');
  return { content: String(content), usage: json.usage };
}

/**
 * Section 6.10 forbids invented links. A URL the model produced is only allowed into the document
 * if it actually resolves, so each one is fetched once and dropped when it does not.
 */
async function verifyUrls(refs: Draft['references']): Promise<{ kept: Reference[]; dropped: string[] }> {
  const kept: Reference[] = [];
  const dropped: string[] = [];
  await Promise.all(
    refs.map(async (r) => {
      try {
        const url = new URL(r.url);
        if (!['http:', 'https:'].includes(url.protocol)) throw new Error('not http');
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 7000);
        const res = await fetch(r.url, { method: 'GET', redirect: 'follow', signal: ctrl.signal, headers: { 'User-Agent': 'Mozilla/5.0 EasyPlanning/0.1' } });
        clearTimeout(timer);
        if (res.status < 400 || res.status === 401 || res.status === 403) {
          // 401/403 means the page exists but refuses automated clients. That is not a dead link,
          // and Britannica and DepEd both do it, so those count as resolved.
          kept.push({ title: r.title, publisher: r.publisher, url: r.url, accessed: new Date().toISOString().slice(0, 10) });
        } else {
          dropped.push(`${r.url} (HTTP ${res.status})`);
        }
      } catch {
        dropped.push(`${r.url} (unreachable)`);
      }
    }),
  );
  return { kept, dropped };
}


/**
 * Distractor length guard. The model writes the correct answer long and the distractors short, so
 * length ordering lands the key last and every key becomes the same letter. This rewrites ONLY the
 * distractors; the key is captured before the rewrite and asserted byte-for-byte afterwards, because
 * a guard that can silently move the correct answer is worse than the problem it fixes.
 *
 * It fires only when the key beats the next-longest option by MARGIN characters. A one-character
 * difference gives nothing away, and every unnecessary rewrite is another chance to introduce a
 * weak distractor.
 */
const LENGTH_MARGIN = 8;

/**
 * Parse the teacher's concepts field into key terms.
 *
 * The field is a comma/semicolon list, often followed by a sentence of guidance:
 *   "carbon dioxide, sea ice, evidence. The Mauna Loa record, the global temperature table, ..."
 *   "font-family, font-size, font-weight, line-height, readability. Use the school website mock-up."
 *
 * Splitting on commas alone turned the first into the "term" "evidence. The Mauna Loa record" — a
 * fragment no lesson can contain, so consistency.drift refused a sound plan. In the second the
 * fragment "readability. Use the school website mock-up on paper" exceeded 40 characters and was
 * dropped, so the plan silently lost a real term. The guidance sentence is not a term: terms live
 * before the first sentence break.
 */
export function parseKeyTerms(concepts: string): string[] {
  const head = concepts.split(/\.\s+(?=[A-Z])/)[0] ?? concepts;
  return head
    .split(/[,;\n]/)
    .map((s) =>
      s
        .replace(/^(and|also|plus)\s+/i, '')
        .replace(/[.\s]+$/, '')
        .trim(),
    )
    .filter((s) => s.length >= 3 && s.length <= 40)
    .slice(0, 6);
}

export async function balanceOptions(
  draft: Draft,
  key: string,
  base: string,
  model: string,
  askModel: typeof callModel,
  margin: number = LENGTH_MARGIN,
  requireNotLongest = false,
): Promise<{
  draft: Draft;
  rewrites: { item: number; keyLen: number; applied: boolean; reason?: string; before?: string[]; distractors: string[]; attempt?: number }[];
}> {
  const NL = String.fromCharCode(10);
  const offenders: { index: number; keyLen: number; key: string; distractors: string[]; stem: string }[] = [];

  draft.evaluate.forEach((e, index) => {
    const opts = e.options.map((o) => o.trim());
    const keyText = opts[e.answerIndex];
    const others = opts.filter((_, j) => j !== e.answerIndex).map((o) => o.length);
    const nextLongest = others.length ? Math.max(...others) : 0;
    const isUniqueLongest = keyText.length > nextLongest;
    if (isUniqueLongest && keyText.length - nextLongest >= margin) {
      offenders.push({
        index,
        keyLen: keyText.length,
        key: keyText,
        distractors: opts.filter((_, j) => j !== e.answerIndex),
        stem: e.stem,
      });
    }
  });
  if (!offenders.length) return { draft, rewrites: [] };

  const rewrites: { item: number; keyLen: number; applied: boolean; reason?: string; before?: string[]; distractors: string[]; attempt?: number }[] = [];
  const ask = [
    'You are replacing answer options so the correct answer cannot be spotted by its length.',
    'REPLACE the three distractors. Do not extend, pad, or continue the key.',
    'A distractor must test a DIFFERENT RELATIONSHIP than the key: a different mapping, rule or',
    'domain-to-range behaviour. It must not be the key structure with more parts.',
    'FORBIDDEN for numeric, tabular and set-notation options: adding coordinate pairs or x/y entries,',
    'adding rows or columns, adding members to a set, continuing or lengthening a sequence, or',
    'repeating the key values and appending more of the same.',
    'A distractor with more pairs, rows or set members than the key is invalid. Match the key COUNT',
    'exactly and vary the VALUES. Reach the length target with wider numbers (two or three digits,',
    'negatives, decimals), never by adding elements.',
    'Every distractor must land within 3 characters of the correct answer length and be clearly wrong',
    'for a reason a student could state. Do not use all of the above, none of the above, both A and B.',
    'Keep every value inside the numeric range the lesson actually uses. Do not invent large numbers,',
    'cubes, exponents or offsets to reach a character count: a distractor must look like something',
    'this class could plausibly have written, only wrong.',
    'Do not change, shorten or reword the correct answer.',
    ...(requireNotLongest ? ['At least one distractor must be at least as long as the correct answer: the key must not be the longest option.'] : []),
    '',
    offenders
      .map((o) =>
        [
          'Item ' + o.index,
          'Stem: ' + o.stem,
          'Correct answer (' + o.keyLen + ' characters, do not change): ' + o.key,
          'Distractors to replace: ' + o.distractors.join(' | '),
        ].join(NL),
      )
      .join(NL + NL),
    '',
    'Return JSON only: {"fixes":[{"item":number,"distractors":[string,string,string]}]}',
  ].join(NL);

  try {
    const { content } = await askModel(
      'You rewrite multiple-choice distractors. You return a single JSON object and nothing else.',
      ask,
      key,
      base,
      model,
    );
    const parsed = JSON.parse(content) as { fixes?: { item: number; distractors?: string[] }[] };
    for (const fix of parsed.fixes ?? []) {
      const target = draft.evaluate[fix.item];
      const fresh = (fix.distractors ?? []).map((d) => String(d).trim()).filter(Boolean);
      if (!target || fresh.length !== 3) continue;

      const keyText = target.options[target.answerIndex];
      const before = [...target.options];
      const originalDistractors = before.filter((_, j) => j !== target.answerIndex);

      // Every rejection is logged. A rewrite that was thrown away is exactly the case that has to be
      // visible: without it the log shows only successes and the band looks like it always holds.
      const elements = (text: string) => (text.match(/[,;]/g) ?? []).length;
      const keyElements = elements(keyText);
      const reject = (reason: string) => {
        rewrites.push({ item: fix.item, keyLen: keyText.length, applied: false, reason, before: originalDistractors, distractors: fresh.slice() });
      };

      if (fresh.some((d) => elements(d) > keyElements)) {
        reject('more elements than the key, so it is the key structure padded out');
        continue;
      }
      if (fresh.some((d) => Math.abs(d.length - keyText.length) > 3)) {
        reject(`outside the +/-3 length band (key ${keyText.length}): ${fresh.map((d) => d.length).join(', ')}`);
        continue;
      }

      let n = 0;
      target.options = target.options.map((o, j) => (j === target.answerIndex ? o : (fresh[n++] ?? o)));
      const kept = target.options[target.answerIndex] === before[target.answerIndex];
      if (!kept) target.options = before;
      rewrites.push({
        item: fix.item,
        keyLen: keyText.length,
        applied: kept,
        reason: kept ? 'accepted' : 'the key did not survive substitution',
        before: originalDistractors,
        distractors: fresh.slice(),
      });
    }
  } catch (e) {
    // Rule 9. A failed rewrite leaves every item as it was, and says so. Swallowing it made
    // "rewrites 0" unreadable: fire-and-fail and never-fire produced the same empty log.
    const why = 'the rewrite call failed: ' + String(e).slice(0, 120);
    for (const o of offenders) {
      rewrites.push({
        item: o.index,
        keyLen: o.keyLen,
        applied: false,
        reason: why,
        before: o.distractors.slice(),
        distractors: [],
      });
    }
  }
  return { draft, rewrites };
}

export type ResidualDefect = { id: string; detail: string; severity: Severity };

/**
 * One accepted or rejected key-term repair. Every rejection is recorded: a targeted repair that
 * quietly does nothing is indistinguishable from a term the model never dropped, which is the
 * rule-9 hole that made `rewrites` unreadable for `balanceOptions`.
 */
export type KeyTermRepair = {
  term: string;
  where: 'rows' | 'elk';
  part?: string;
  index?: number;
  applied: boolean;
  reason?: string;
  before?: string;
  after?: string;
  attempt?: number;
};

/**
 * Targeted repair for `consistency.drift`. The prompt already requires every teacher key term in
 * the rows and in the ELK, and the model still occasionally drops one on a later pass. A whole-plan
 * retry usually reproduces the same omission, so this rewrites the ONE line that should carry the
 * term instead: a teacher line in a named row, or one `whatINeedToKnow` entry.
 *
 * The term stays the teacher's. The rewrite may only put it in a sentence; it may not reintroduce a
 * key-term list, and a rewrite that does not contain the term is rejected.
 */
export async function repairKeyTerms(
  draft: Draft,
  missingFromRows: string[],
  missingFromElk: string[],
  key: string,
  base: string,
  model: string,
  askModel: typeof callModel,
): Promise<{ draft: Draft; repairs: KeyTermRepair[] }> {
  const NL = String.fromCharCode(10);
  const repairs: KeyTermRepair[] = [];
  const terms = [...new Set([...missingFromRows, ...missingFromElk])];
  if (!terms.length) return { draft, repairs };

  const uses = (text: string, term: string) => text.toLowerCase().includes(term.toLowerCase());

  const catalogue = draft.rows
    .map(
      (r) =>
        r.part +
        ':' +
        NL +
        r.teacher
          .map((l, i) => `  [${i}] ${l.kind}: ${l.text ?? '(list) ' + (l.items ?? []).join(' / ')}`)
          .join(NL),
    )
    .join(NL + NL);

  const ask = [
    'You are making a minimal correction to one lesson plan draft.',
    'The teacher selected these key terms; each one must be USED, by name, in the lesson.',
    'MISSING FROM THE LESSON PLAN ROWS: ' + (missingFromRows.join(', ') || '(none)'),
    'MISSING FROM THE ELK (what I need to know): ' + (missingFromElk.join(', ') || '(none)'),
    '',
    'For each term, choose ONE existing teacher line in the row where the term is actually taught',
    'and rewrite that line so the term appears naturally inside it. Keep the line\'s job and roughly',
    'its length. Do not add a key-terms list, do not drop a bare label, and do not change any other',
    'line. For an ELK term, rewrite ONE existing whatINeedToKnow entry instead.',
    'If a term belongs in both places, return both a row fix and an elk fix for it.',
    'The rewritten text MUST contain the term verbatim. No em dashes or en dashes. No semicolons',
    'inside quoted speech.',
    '',
    'CURRENT TEACHER LINES, with the index to rewrite:',
    catalogue,
    '',
    'Return JSON only:',
    '{"fixes":[{"term":string,"row":{"part":string,"lineIndex":number,"text":string},',
    '"elk":{"index":number,"text":string}}]}',
    'Omit "row" when the term is not missing from the rows, and omit "elk" when it is not missing',
    'from the ELK.',
  ].join(NL);

  try {
    const { content } = await askModel(
      'You rewrite exactly one existing line per key term. You return a single JSON object and nothing else.',
      ask,
      key,
      base,
      model,
    );
    const parsed = JSON.parse(content) as {
      fixes?: {
        term?: string;
        row?: { part?: string; lineIndex?: number; text?: string };
        elk?: { index?: number; text?: string };
      }[];
    };

    for (const fix of parsed.fixes ?? []) {
      const term = String(fix.term ?? '').trim();
      if (!term) continue;
      const needRow = fix.row != null && missingFromRows.some((x) => uses(term, x) || uses(x, term));
      const needElk = fix.elk != null && missingFromElk.some((x) => uses(term, x) || uses(x, term));
      if (!needRow && !needElk) {
        repairs.push({ term, where: 'rows', applied: false, reason: 'the term was not one of the missing terms' });
        continue;
      }

      if (needRow) {
        const part = String(fix.row?.part ?? '');
        const idx = fix.row?.lineIndex;
        const text = String(fix.row?.text ?? '').trim();
        const row = draft.rows.find((r) => r.part === part);
        if (!row || typeof idx !== 'number' || !Number.isInteger(idx) || idx < 0 || idx >= row.teacher.length) {
          repairs.push({ term, where: 'rows', part, applied: false, reason: 'the fix did not name a real part and line index' });
        } else {
          const line = row.teacher[idx];
          const before = line.text ?? (line.items ?? []).join(' / ');
          if (!line.text) {
            repairs.push({ term, where: 'rows', part, index: idx, applied: false, reason: 'the target line is a list, not a sentence', before });
          } else if (!text) {
            repairs.push({ term, where: 'rows', part, index: idx, applied: false, reason: 'the rewrite was empty', before });
          } else if (!uses(text, term)) {
            repairs.push({ term, where: 'rows', part, index: idx, applied: false, reason: 'the rewritten line does not use the term by name', before, after: text });
          } else {
            line.text = text;
            repairs.push({ term, where: 'rows', part, index: idx, applied: true, reason: 'accepted', before, after: text });
          }
        }
      }

      if (needElk) {
        const idx = fix.elk?.index;
        const text = String(fix.elk?.text ?? '').trim();
        if (typeof idx !== 'number' || !Number.isInteger(idx) || idx < 0 || idx >= draft.elk.whatINeedToKnow.length) {
          repairs.push({ term, where: 'elk', applied: false, reason: 'the fix did not name a real whatINeedToKnow index' });
        } else {
          const before = draft.elk.whatINeedToKnow[idx];
          if (!text) {
            repairs.push({ term, where: 'elk', index: idx, applied: false, reason: 'the rewrite was empty', before });
          } else if (!uses(text, term)) {
            repairs.push({ term, where: 'elk', index: idx, applied: false, reason: 'the rewritten entry does not use the term by name', before, after: text });
          } else {
            draft.elk.whatINeedToKnow[idx] = text;
            repairs.push({ term, where: 'elk', index: idx, applied: true, reason: 'accepted', before, after: text });
          }
        }
      }
    }

    // Rule 9: a term the model simply ignored must leave a record, not an absence.
    const covered = (where: 'rows' | 'elk', term: string) =>
      repairs.some((r) => r.where === where && (uses(r.term, term) || uses(term, r.term)));
    for (const term of missingFromRows) {
      if (!covered('rows', term)) repairs.push({ term, where: 'rows', applied: false, reason: 'the model returned no row fix for this term' });
    }
    for (const term of missingFromElk) {
      if (!covered('elk', term)) repairs.push({ term, where: 'elk', applied: false, reason: 'the model returned no ELK fix for this term' });
    }
  } catch (e) {
    // Rule 9. The repair failing leaves the draft untouched, and the log says which call failed.
    const why = 'the repair call failed: ' + String(e).slice(0, 120);
    for (const term of missingFromRows) repairs.push({ term, where: 'rows', applied: false, reason: why });
    for (const term of missingFromElk) repairs.push({ term, where: 'elk', applied: false, reason: why });
  }

  return { draft, repairs };
}

/**
 * What happens when the attempts run out.
 *
 * This reads SEVERITY. It does not know that balance exists. Adding a check with a tier is enough
 * to route it correctly; there is no list of special cases here to fall out of step.
 */
export function exhaustionOutcome(
  lastPlan: LessonPlan | null,
  lastFailed: CheckResult[],
): { kind: 'plan'; residualDefects: ResidualDefect[] } | { kind: 'void'; reason: string } {
  const voiding = lastFailed.filter((f) => severityOf(f.id) === 'void');
  if (voiding.length) {
    return { kind: 'void', reason: voiding.map((f) => `${f.id}: ${f.detail}`).join('; ') };
  }
  if (lastPlan && lastFailed.length) {
    return {
      kind: 'plan',
      residualDefects: lastFailed.map((f) => ({ id: f.id, detail: f.detail, severity: 'defect' as const })),
    };
  }
  return { kind: 'void', reason: 'No plan was assembled, so there is nothing to return.' };
}

/**
 * Test seam. The exhaustion path cannot be driven end to end without replacing the model, and a
 * decision-function test is not the same as a test of the loop. Defaults to the real call.
 */
export type GenerateDeps = {
  callModel?: typeof callModel;
  /** Test double for the validator, so an exhaustion test can force one specific failure. */
  validatePlan?: typeof validatePlan;
  /** Test double for URL verification, so the loop can run without touching the network. */
  verifyReferences?: typeof verifyUrls;
};

/**
 * Quick mode. DO 016 reserves the decisions to the teacher, so the normal path refuses to invent
 * them. When the teacher explicitly turns quick mode on, the app drafts them and says so: the plan
 * arrives with the objectives it used, and the teacher reviews and edits them like any other draft.
 */
export async function draftDecisions(
  input: GenerateInput,
  key: string,
  base: string,
  model: string,
): Promise<GenerateInput['decisions']> {
  const NL = String.fromCharCode(10);
  const system = [
    'You are an experienced Philippine DepEd teacher writing the instructional decisions for one lesson.',
    'You return a single JSON object and nothing else.',
  ].join(NL);
  const user = [
    `Grade ${input.gradeLevel}, ${input.learningArea}.`,
    `Topic: "${input.topic}".`,
    `Competency: "${input.competencyText}".`,
    `Class: ${input.classSize} learners at ${input.learnerLevel} level.`,
    `The teacher's context, in her words: "${input.contextNotes}".`,
    '',
    'Write the decisions she would make. Return JSON with exactly these keys:',
    '{"objectives":{"knowledge":string,"skills":string,"attitude":string},"concepts":string,"strategies":string,"assessmentForm":string}',
    '',
    'Rules:',
    '- One sentence per objective, starting with a measurable verb. Knowledge is recall or understanding; skills is what the learner does; attitude is a value or habit.',
    '- 4 to 6 key concepts, comma-separated, in the vocabulary of this subject at this grade.',
    '- Strategies: one or two concrete classroom activities that fit materials a teacher can carry and a class of that size.',
    '- Assessment form: the item types and how many, for example "Five multiple choice items and one short written task".',
    '- Everything must belong to the named subject and grade. Do not borrow an example from another subject.',
  ].join(NL);

  const { content } = await callModel(system, user, key, base, model);
  return z
    .object({
      objectives: z.object({
        knowledge: z.string().min(5),
        skills: z.string().min(5),
        attitude: z.string().min(5),
      }),
      concepts: z.string().min(5),
      strategies: z.string().min(5),
      assessmentForm: z.string().min(5),
    })
    .parse(JSON.parse(content));
}

export async function generatePlan(input: GenerateInput, deps: GenerateDeps = {}): Promise<GenerateResult> {
  const askModel = deps.callModel ?? callModel;
  const check = deps.validatePlan ?? validatePlan;
  const verify = deps.verifyReferences ?? verifyUrls;
  const key = process.env.LLM_API_KEY;
  const base = process.env.LLM_BASE_URL ?? 'https://api.openai.com/v1';
  const model = process.env.LLM_MODEL ?? 'gpt-6-luna';
  if (!key) throw new Error('No LLM_API_KEY configured.');

  const indicatorList = COT_INDICATORS.map((i) => `${i.number} (PPST ${i.ppstCode}, ${i.shortName})`).join('; ');
  const { system, user } = promptFor(input, indicatorList);

  let issues: string[] = [];
  let attempts = 0;
  /**
   * Per-attempt record. A case that passes on the fourth attempt after fighting one check three
   * times is not the same as one that passes first time, and a bare count cannot show which checks
   * the generator keeps losing to. Each entry names only the check ids that refused that attempt.
   */
  const attemptLog: { attempt: number; refusedBy: string[]; draftSaved?: string | null }[] = [];
  // Which items needed the distractor guard, and whether the rewrite was accepted. Without this a
  // good key distribution cannot distinguish a strong prompt from a guard doing the work.
  const balanceRewrites: { item: number; keyLen: number; applied: boolean; reason?: string; before?: string[]; distractors: string[]; attempt?: number }[] = [];
  const keyTermRepairs: KeyTermRepair[] = [];
  // The last plan that got far enough to be assembled, kept so exhaustion can return it.
  let lastPlan: LessonPlan | null = null;
  // Rule 9: an assembly throw used to leave no record at all. The void path then reported only
  // "No plan was assembled", which is indistinguishable from a draft that never arrived.
  let lastAssemblyError: string | null = null;
  let lastFailed: CheckResult[] = [];
  let lastDropped: string[] = [];
  let lastUsage: { prompt: number; completion: number } | undefined;

  // Five attempts, not three. The structural checks are deterministic, but content-grade checks
  // (evaluate.balance, reportDuplication) can fail on a single bad draw; g3-math lost all three
  // attempts to balance and was refused even though its subject was fine. Retries only cost a model
  // call when an attempt fails.
  const MAX_ATTEMPTS = 5;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    attempts = attempt + 1;
    const ask = attempt === 0 ? user : `${user}\n\nYour previous answer was rejected for these reasons. Fix exactly these and return the whole JSON again:\n${issues.map((i) => `- ${i}`).join('\n')}`;

    const { content, usage } = await askModel(system, ask, key, base, model);
    // Capture the first raw draft so the exhaustion tests can replay a real one instead of a
    // hand-written approximation of DraftSchema.
    if (process.env.EP_CAPTURE_DRAFT === '1') {
      try {
        writeFileSync('.tmp/draft-sample.json', String(content));
      } catch {
        // capture is a development convenience; never fail a generation for it
      }
    }

    let draft: Draft;
    try {
      draft = DraftSchema.parse(JSON.parse(content));
    } catch (err) {
      attemptLog.push({ attempt: attempts, refusedBy: ['<json-shape>'] });
      issues = [`The JSON did not match the required shape: ${String(err).slice(0, 700)}`];
      continue;
    }

    // balanceOptions is DISABLED. It was reached on real drafts three times and never improved one:
    // zero fires across three rate passes, one fire on a draft discarded for other reasons, and one
    // fire whose output its own count-parity rule rejected as padding (g11-core item 1). Plan-level
    // retry already provides repair at this granularity -- g1-mt and g11-core both recovered on a
    // later attempt. The function stays exported and tested: the count-parity and band rules are
    // sound, and a future guard should start from them rather than rediscover them.

    const { kept, dropped } = await verify(draft.references);
    if (kept.length === 0) {
      // Every citation failed to resolve. Refuse rather than print links that do not exist.
      attemptLog.push({ attempt: attempts, refusedBy: ['<references-unresolved>'] });
      issues = [`None of these reference URLs resolved: ${dropped.join(', ')}. Return 2 to 6 different, real URLs.`];
      continue;
    }
    const allowed = new Set(kept.map((k) => k.url));
    const claims = draft.claims.filter((c) => allowed.has(c.sourceUrl));
    if (claims.length === 0) {
      claims.push({ text: `This lesson follows the ${input.learningArea} curriculum guide for ${input.gradeLevel}.`, sourceUrl: kept[0].url });
    }

    try {
      let plan = assemblePlan(draft, input, kept, claims);
      // The plan is only done when the checks agree. review.sections is excluded: nothing is ticked
      // yet, and that gate belongs to the teacher, not to the generator.
      let report = check(plan);
      let failed = report.results.filter((r) => r.status === 'fail' && r.id !== 'review.sections');

      /**
       * Answer-key balance is repaired on the draft before an attempt is spent. The model writes the
       * key long, length-ordering lands it last, and a whole-plan retry rarely fixes it. Only the
       * distractors are rewritten; the key is captured and asserted unchanged inside balanceOptions.
       */
      if (failed.some((f) => f.id === 'evaluate.balance')) {
        const repaired = await balanceOptions(draft, key, base, model, askModel, 0, true);
        for (const r of repaired.rewrites) balanceRewrites.push({ ...r, attempt: attempts });
        if (repaired.rewrites.some((r) => r.applied)) {
          draft = repaired.draft;
          plan = assemblePlan(draft, input, kept, claims);
          report = check(plan);
          failed = report.results.filter((r) => r.status === 'fail' && r.id !== 'review.sections');
        }
      }

      /**
       * Key-term drift is repaired on the draft too. The model occasionally drops one term from the
       * rows or the ELK on a later pass, and a whole-plan retry tends to reproduce the omission.
       * The repair rewrites the single line that should carry the term; the check still runs again
       * afterwards, so an accepted repair that does not satisfy the check is just a failed attempt.
       */
      if (failed.some((f) => f.id === 'consistency.drift')) {
        const drift = failed.find((f) => f.id === 'consistency.drift')!;
        const rowTerms: string[] = [];
        const elkTerms: string[] = [];
        for (const m of String(drift.detail).matchAll(/key term "([^"]+)" does not appear in the (lesson plan rows|ELK)/g)) {
          if (m[2] === 'ELK') elkTerms.push(m[1]);
          else rowTerms.push(m[1]);
        }
        if (rowTerms.length || elkTerms.length) {
          const repaired = await repairKeyTerms(draft, rowTerms, elkTerms, key, base, model, askModel);
          for (const r of repaired.repairs) keyTermRepairs.push({ ...r, attempt: attempts });
          if (repaired.repairs.some((r) => r.applied)) {
            draft = repaired.draft;
            plan = assemblePlan(draft, input, kept, claims);
            report = check(plan);
            failed = report.results.filter((r) => r.status === 'fail' && r.id !== 'review.sections');
          }
        }
      }

      if (failed.length) {
        lastPlan = plan;
        lastFailed = failed;
        lastDropped = dropped;
        lastUsage = usage && { prompt: usage.prompt_tokens, completion: usage.completion_tokens };
        // Rule 9: the symptom alone cannot be reproduced. The raw draft is the evidence, and it is
        // gone the moment the loop moves on. Writing it here is the difference between "a check
        // fired on 2026-11-26" and a case someone can actually run.
        let draftSaved: string | null = null;
        try {
          // Named by grade and subject, not by timestamp alone. A void-grade failure writes no
          // checks.json, so attemptLog[].draftSaved is the only route back to the file — and that
          // route does not exist in the one case where the draft matters most. The name has to
          // identify itself.
          const tag = (input.gradeLevel + '-' + input.learningArea)
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 48);
          mkdirSync('out/drafts', { recursive: true });
          draftSaved = 'out/drafts/' + tag + '-' + Date.now() + '-attempt-' + attempts + '.json';
          writeFileSync(draftSaved, JSON.stringify(draft, null, 1), 'utf8');
        } catch (err) {
          draftSaved = null;
          attemptLog.push({
            attempt: attempts,
            refusedBy: ['diagnostics.draftDump: ' + String(err).slice(0, 80)],
          });
        }
        attemptLog.push({ attempt: attempts, refusedBy: failed.map((f) => f.id), draftSaved });
        issues = failed.map((f) => `${f.id}: ${f.detail}`);
        continue;
      }
      return {
        plan,
        attempts,
        attemptLog,
        balanceRewrites,
        keyTermRepairs,
        issues: [],
        droppedReferences: dropped,
        usage: usage && { prompt: usage.prompt_tokens, completion: usage.completion_tokens },
      };
    } catch (err) {
      const zerr = err as { issues?: { path: (string | number)[]; message: string }[]; message?: string; stack?: string };
      const detail = zerr.issues?.slice(0, 14).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') ?? String(zerr.message ?? err).slice(0, 500);
      // Rule 9 again: the throw used to be swallowed into `issues`, which the void path never
      // prints. Record it against the attempt and carry it into the final error.
      lastAssemblyError = `attempt ${attempts}: ${detail}`;
      attemptLog.push({ attempt: attempts, refusedBy: ['<assembly-throw>: ' + detail.slice(0, 240)] });
      issues = zerr.issues?.slice(0, 14).map((i) => `${i.path.join('.')}: ${i.message}`) ?? [String(zerr.message ?? err).slice(0, 500)];
      continue;
    }
  }

  const outcome = exhaustionOutcome(lastPlan, lastFailed);
  if (outcome.kind === 'plan' && lastPlan) {
    // Plan-defect grade: the teacher gets the plan, the defect named, and export stays refused
    // because the check is still failing.
    return {
      plan: lastPlan,
      attempts,
      attemptLog,
      balanceRewrites,
      keyTermRepairs,
      residualDefects: outcome.residualDefects,
      issues,
      droppedReferences: lastDropped,
      usage: lastUsage,
    };
  }
  throw new Error(
    `Generation failed after ${attempts} attempts: ${outcome.kind === 'void' ? outcome.reason : issues.slice(0, 10).join('; ')}` +
      (outcome.kind === 'void' && lastAssemblyError ? ` Last assembly error: ${lastAssemblyError}` : ''),
  );
}
