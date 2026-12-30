# GATE C BRIEF — VISUAL FIDELITY

You are a DepEd Master Teacher who has just been handed a lesson plan for classroom observation and
asked whether it matches the school's exemplar. Do not evaluate the code. Evaluate the page.

## What to look at

Both documents are rendered to page images. Read them as images.

**The exemplar (the standard):**
- `C:\Users\nicol\easy-planning\renders\sample\p01.png` through `p09.png`
  (Sample_Lesson_Plan.docx, 9 pages, rendered by Microsoft Word)

**The generated plan (what we produced from the golden fixture):**
- `C:\Users\nicol\easy-planning\out\png\p01.png` through `p11.png`
  (LP_G10_Science_20261125.docx, 11 pages, rendered by LibreOffice)

Same topic, same school, same teacher, same competency. The generated plan is the exemplar rebuilt
through a schema and an exporter.

## My own comparison notes, offered so you can agree or overrule

1. **Part I geometry matches.** Date / Time / Quarter: strip, the merged "Part I" banner, Grade
   Level and Topic, then the five label rows, both tables centred, shading `E7E6E6`, Arial 11 pt.
2. **Part II has a repeating header row.** The sample does not repeat its column headers on later
   pages; ours does. I did this on purpose so pages 2 to 8 are readable when printed. Tell me if
   that is an improvement or a deviation a Master Teacher would query.
3. **The annotation column is canonicalised.** The sample uses eight different heading forms
   ("Indicator 5 (Safe & Secure Learning Environment):", "COT Indicator 3 (PPST 1.5.2):",
   "Indicator 1."), three font sizes and two colours. Ours uses one form everywhere:
   "Indicator 5 (PPST 2.1.2) Safe and Secure Learning Environment:" in red bold 10 pt.
4. **The rubric is a real table, not a picture.** The sample's rubric is a bitmap; ours is a
   Word table with a cream header row, criteria in rows and levels 1 to 5 in columns, 7 pt.
5. **Learning Resources is much heavier than the sample.** Ours lists six references with full
   URLs at 9 pt, which takes about a third of a page. The sample names three sources in one
   sentence. Section 6.10 of the build brief requires the URLs on the plan.
6. **The Extend row is filled.** Student activity and annotation both have content; the sample
   leaves both blank.
7. **We annotate indicators 7 and 9**, which the sample never annotates.
8. **A Declaration of AI Use block and an activity-sheet appendix exist**; the sample has neither.
9. **The signature block is kept together** on one page. The sample orphans "Observed by" onto a
   nearly empty page 9.

## The question

**Would a DepEd Master Teacher accept this as matching the sample's format? List every visible
difference, ranked by how much it matters in a classroom observation.**

Be concrete and be hard to please. In particular:

- Name differences I have not listed. Look at the actual pixels, not my summary.
- For each one, say whether a Master Teacher would (a) not notice, (b) notice and accept,
  (c) notice and mark it against the teacher, or (d) refuse the document.
- If the generated plan would fail an observation, say exactly what has to change and where.
- Say whether 11 pages against the exemplar's 9 is a problem in itself.

Reply with specific findings and concise next steps. Do not rewrite whole files.
