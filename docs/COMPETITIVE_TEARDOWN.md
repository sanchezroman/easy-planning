# COMPETITIVE TEARDOWN
### The reference Gemini Canvas app, and where Easy Planning differs

## What I could and could not observe

I did not open the reference app. Two things blocked it:

1. The share link `https://gemini.google.com/share/999370cc7d9b` is a Gemini Canvas share. Section
   2C of the brief notes that generation requires a Google sign-in. I have no signed-in Google
   session, and I will not guess at credentials.
2. The agent browser could not attach at all. The harness reported that Chrome needs its
   "Allow remote debugging for this browser instance" checkbox ticked, which is a permission only
   the owner can grant. I did not retry past that.

So this teardown rests on the field list and behaviour the brief author recorded on 2026-11-25,
plus what is structurally inferable from that form. Where I am reasoning rather than reporting, I
say so. Nothing below is presented as my own observation of the app's output.

What I did not record: its output structure, its depth per section, its dialogue style, its export
layout, or its error handling. Section 2C asks for those from three runs with dummy competencies.
I could not run it once.

## Its inputs, as recorded by the brief author

- Language: English or Filipino.
- Input method: manual entry, upload an exemplar, other reference.
- Subject, teacher name and position, "Reviewed by" name and position.
- Grade and section.
- Learner level, for example "Approaching Proficiency".
- Sessions per week, for example four days, producing a weekly table with one column per day.
- One or more Learning Competencies with codes, for example `AP7HAS-Ia-1.1`.
- Objectives (optional).
- Contextualization notes (optional).

It claims alignment with the latest DepEd guidelines and the 8 Learning Design Principles.

## What it does well, on the evidence of its own form

1. **Competency codes are first class.** It accepts `AP7HAS-Ia-1.1`, not just free text. A code is
   the one identifier that survives from the curriculum guide into a plan, an observation and a
   portfolio, so asking for it is the right instinct.
2. **Exemplar upload.** Letting a teacher hand it a plan they already wrote is the cheapest way to
   match a school's local format without building a template editor. Easy Planning should copy
   this, and the brief already says so.
3. **Learner level is an input, not an afterthought.** Most generators ignore it. Its presence
   suggests the app varies reading level or task difficulty.
4. **Sessions per week as a weekly table.** A weekly grid with one column per day is how a DepEd
   teacher actually plans, and it is a genuinely different artefact from a single-day plan.
5. **Contextualization notes.** The field comes from the same instinct as Easy Planning's Section 7
   step 2, which is right.

## What it lacks, and where Easy Planning is deliberately different

These are the differences that matter, in order of how much a Master Teacher would care.

1. **It is a chat-shaped generator, so its output format is whatever the model feels like.** A
   Canvas app renders prose. A DepEd observation needs a specific two-table document with a
   nine-column Part I grid, eight named Parts rows and an Annotation column. Easy Planning builds
   that document, and asserts the format with 23 independent checks on the exported file.
2. **No COT annotation column.** The form asks for objectives and notes. It does not appear to ask
   which Classroom Observable Indicators the lesson will demonstrate, and nothing in the form
   suggests the output carries per-row indicator annotations. That column is the whole reason a
   Master Teacher accepts a plan at observation. Easy Planning generates one annotation per row
   with a canonical heading, and checks that all selected indicators are covered.
3. **No consistency gate.** Three files, or one file, a plan and a deck, tend to drift: different
   objectives, different examples, different key terms. Nothing in the form suggests a check.
   Easy Planning derives the deck and the ELK from the approved plan and validates that the topic,
   three objectives and key terms survive into both.
4. **No assessment engineering.** The brief's Section 6.8 rules exist because generated
   multiple-choice items are trivially gameable: the longest option is usually correct, and "all
   of the above" gives the answer away. A general generator will produce exactly those tells. Easy
   Planning sorts options by length in code and refuses an item where the key is too predictable.
5. **No policy guardrails.** Fully AI-generated lesson plans are not allowed (DO 016 par.23), and
   AI may not define objectives or design learning experiences (par.25(a)). A form that asks for
   optional objectives and then generates the rest sits close to the prohibited category. Easy
   Planning requires the teacher to make five decisions before any drafting, records what they
   actually typed, and refuses to export if a decision was only accepted from a draft.
6. **No declaration of AI use.** DO 003 Annex A requires one. Easy Planning emits it, prefilled,
   non-optional, with the prompt log attached.
7. **No offline or low-resource path.** A Canvas app assumes a browser and a connection. Easy
   Planning has to work on a 1366x768 school laptop and produce a printable Emergency Learning Kit
   for learners with no device at all.
8. **No draft durability.** Nothing in the form suggests autosave or recovery. Easy Planning keeps
   drafts in IndexedDB and restores them after a power or signal loss.

## What I would adopt, and did

| Its idea | Status in Easy Planning |
|---|---|
| Competency code field | Adopted, `partI.competencyCode` |
| Exemplar upload to match voice | Adopted as `inputs.voiceSampleRef`, used to condition the model, never printed |
| Learner level | Adopted in `inputs.learnerLevel`, moved out of `meta` so it cannot leak into the document |
| Contextualization notes | Adopted as `inputs.contextNotes`, and it drives the IP connection |
| Multilingual output, English or Filipino | Exceeded: Mother Tongue lines with English glosses, each flagged for teacher verification |
| Weekly multi-day grid | Not adopted in version 1. It is a real need and a good idea, but the brief's format is a single-session plan. Noted as the first post-v1 feature. |

## The honest summary

I cannot claim Easy Planning exceeds an app I never saw run. What I can say is narrower and
checkable: the reference app's form describes a generator, while the brief describes a document
engine with a consistency gate and a policy posture. Easy Planning is building the second thing.
Whether its output reads better than the reference app's output is untested on both sides until
the owner either grants a signed-in browser session for the reference app, or supplies three of
its real outputs for comparison.

Next step if the owner wants this closed properly: allow remote debugging in Chrome, then I will
run the reference app three times with dummy competencies, capture its exports, and replace the
inferred sections above with observed ones.
