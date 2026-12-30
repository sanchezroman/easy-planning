# GATE B BRIEF — SCHEMA REVIEW

You are reviewing the frozen content contract for "Easy Planning", a DepEd lesson-plan generator.
Be specific and skeptical. The question is not whether the code is pretty, it is whether the
contract can express everything the format spec requires without rework later.

## What to read

1. `C:\Users\nicol\Downloads\Easy_Planning_Hermes_Prompt_v2.txt` — read Section 5 (lesson plan
   format spec), Section 6.8 (evaluate rules), Section 11 (Emergency Learning Kit), Section 12
   (slide deck), and Section 9 (the validators the schema has to support).
2. `C:\Users\nicol\easy-planning\src\lib\schema.ts` — the Zod schema, commented.
3. `C:\Users\nicol\easy-planning\docs\gates\FIXTURE_SHAPE.md` — the fixture's structure with every
   string replaced by `^str(length)`, plus one fully filled Part II row, one Evaluate item, and
   counts. You do not need the whole 2,000-line fixture; if you want it, it is at
   `C:\Users\nicol\easy-planning\fixtures\golden-grade10-science.json`.
4. `C:\Users\nicol\easy-planning\src\lib\validators.ts` — the checks that consume the schema.
5. `C:\Users\nicol\easy-planning\docs\FORMAT_EXTRACTION_REPORT.md` — the measured format, including
   disagreements D1 to D14 between the sample file and Section 5.

## The question

**Does this schema support every requirement in Sections 5, 11 and 12 without rework? Name
anything it cannot express.**

Specifically, check these and say yes or no with a reason:

1. **Section 5.2, Part I.** Nine-column grid with colspan groups: Date spanning 3 value columns,
   Time spanning 2, Quarter 1, Grade Level spanning 2 and value spanning 3, Topic 1 and value
   spanning 3, then five label rows with the label spanning 3 and the value spanning 6. Can the
   schema express the row structure, or does the exporter have to hard-code the colspans?
2. **Section 5.5 and D1.** The rubric must be a real table inside the teacher's cell, with criteria
   in rows and levels 1 to 5 in columns. The schema stores `levels: number[]` and
   `criteria[].descriptors: string[]` but does not enforce `descriptors.length === levels.length`.
   Is that a defect?
3. **Section 5.5.** Images sit inline in the teacher's cell at the exact point the teacher shows
   them, with the source URL directly beneath in 7 pt, and a nested stimulus table can also sit
   inline. Is the block list sufficient, or does a group task need to interleave text, image and
   table in a different order than the schema allows?
4. **Section 5.4.** Signature block with three signatories, then an appendix of activity sheets,
   one per Explore group task. Is anything missing for a Master Teacher to sign and for the
   appendix to print?
5. **Section 6.8.** Options ordered shortest to longest, answer key remapped in code, correct
   answer longest in at most 40% of items, no banned option types, at least two stimulus-based
   items, every item mapped to an objective. `EvalItemSchema` stores the already-ordered options
   and the remapped answer. Is storing post-sorted state the right call, or does it lose
   information the editor needs when a teacher edits one option's text?
6. **Section 11, ELK.** Cover page with a bordered frame, logo, badge, serif title block, central
   illustration, division name at the bottom; a three-line running header; six content sections in
   a fixed order; an answer key on its own final page. Does `ElkSchema` cover all of it, including
   the parent guide in two languages and the low-ink mode?
7. **Section 12, deck.** 16:9, 12 to 20 slides, a fixed sequence, an interactive agenda with a
   back-to-agenda link on every section slide, speaker notes on every slide, one idea per slide,
   at most six lines per slide, and images with a credit line. Does `DeckSchema` carry everything
   the pptxgenjs exporter needs, including the agenda link targets?
8. **Section 9 validators.** Can every check in Section 9 be computed from this schema? Name any
   check that cannot.
9. **Section 7 wizard inputs** that never reach the document: learner level, class size, available
   resources, learner needs. They are in `MetaSchema` or absent. Where should they live so the
   model can use them but they do not print?
10. **The teacher-decides-first compliance design.** `DecisionsSchema` asserts five decisions were
    made by the teacher, as literal `'teacher'` values. That is an assertion by the pipeline, not
    evidence. Is there a stronger shape that records what the teacher actually supplied?

Also name anything the schema over-specifies, that is, constraints that will force the generator
to fight it rather than fill it.

Reply with specific findings and concise next steps. Do not rewrite whole files.
