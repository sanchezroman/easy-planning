# GATE E BRIEF — POLICY VERIFICATION

You are the policy reviewer for a Philippine DepEd lesson-planning product. Be specific, be
skeptical, and do not soften findings.

## What to read

1. `C:\Users\nicol\Downloads\Easy_Planning_Hermes_Prompt_v2.txt` — Section 2D (the policy claims
   the brief asserts must be verified) and Section 10 (indicator configuration and the
   "unverified" rule).
2. `C:\Users\nicol\easy-planning\docs\POLICY_SOURCES.md` — my verification record: for every
   claim, the official deped.gov.ph URL, what I retrieved, and whether I read it verbatim off the
   document or only from a secondary source.
3. Primary documents are in `C:\Users\nicol\easy-planning\.tmp\`:
   - `DO016b.pdf` — DO 016, s. 2026, 22 pages, **scanned, no text layer**; I read page images.
   - `DO_s2026_003r-1.pdf` — DO 003, s. 2026, 49 pages.
   - `DM_s2025_089r.pdf` — DM 089, s. 2025, 25 pages.
   - `do016.txt` is empty (scan), `do003.txt` is badly OCR'd, `dm089.txt` is usable but noisy.
4. Page renders I actually read are in `C:\Users\nicol\easy-planning\renders\`:
   `do016_p03.png` (rationale, references to DO 42 s.2016), `do016_p04.png` (Definition of Terms,
   ILAW), `do016_p05.png` (Policy Statement, ILAW four elements), `do016_p08.png` (Section B
   Learning Design Principles, paragraphs 17-18), `do016_p09.png` (Table 1, the eight
   principles), `do016_p10.png` (paragraphs 20-23), `do016_p11.png` (paragraphs 24-25, the three
   AI Use Categories), `do003_p27.png` (Annex A, Declaration of AI Use).

## Question 1 — do the citations check out?

For each of these, say whether the citation is real, whether the wording I quote is plausibly
retrieved rather than filled in, and where I am most likely to have drifted:

- DO 016, s. 2026: ILAW definition (p.4); Table 1 eight Learning Design Principles (p.9);
  "there is no single way to write a lesson plan" and the no-extra-templates rule (p.10
  par.20-21); "AI systems are prohibited from replacing the essential role of teachers...
  Consequently, fully AI-generated lesson plans shall not be allowed" (p.10-11 par.23);
  the three AI Use Categories and par.25(a) prohibiting AI for "defining learning objectives,
  unpacking competencies, designing learning experiences and instructional strategies"
  (p.11 par.25).
- DO 003, s. 2026, Annex A: the full Declaration of AI Use template (p.27).
- DO 009, s. 2026: three-term calendar, June 8 2026 to April 8 2027, 201 class days. I marked
  this CITATION VERIFIED but wording from secondary sources.
- DO 015, s. 2026: assessment and grading. Marked CITATION VERIFIED, wording not retrieved.
- DM 089, s. 2025: Annex C and Annex E structure, including Annex E-1 "COT-Full Rubric
  (Levels 1-9)". Verified from the annex list.
- The nine COT indicator wordings. Marked CITATION VERIFIED but WORDING NOT RETRIEVED, because
  deped.gov.ph links only the 25-page memo and Annex E-1 is distributed separately; the copies I
  found were third-party re-uploads I did not download. I noted the sample lesson plan itself
  corroborates seven of the nine codes.

## Question 2 — the conflict that matters most

DO 016 paragraph 25(a) appears to prohibit precisely what the brief's Section 8.2 pipeline does.
Section 8.2 has the model: unpack the competency into key concepts and misconceptions, draft the
objectives and content standard, generate two or three Explore activity options, then generate all
eight Part II rows including the learning experiences, strategies and assessment items.

Paragraph 25(a) says AI tools "shall not be used for core instructional decision-making, including
defining learning objectives, unpacking competencies, designing learning experiences and
instructional strategies (i.e. the ILAW Framework)". Paragraph 25(b) permits AI only for
"rephrasing, organizing, or refining text" and "only after key instructional decisions (i.e. the
ILAW Framework) have already been made".

My interim reading: the brief's teacher-confirms-AI-drafts flow is not defensible under 25(a),
because the substantive instructional decision still originates with the model; so the product must
invert the flow, with the teacher making the instructional decisions and the model confined to
drafting prose around them.

Tell me whether that reading is right, too strict, or not strict enough, and what the specific
defensible architecture is. Name the minimum set of decisions the teacher must personally make for
the output to be a teacher's plan rather than a model's plan.

## Question 3 — the unverified indicators

Given that Annex E-1 was not retrievable from an official source, is my treatment right (load the
nine for Teacher I-III, mark every entry `wordingStatus: unverified`, show an admin badge, keep
them selectable), or should all nine be hidden from the selector until verified, as Section 10
prescribes for the Master Teacher sets? Note that hiding them makes the product unusable out of the
box, and that Section 10's hide-rule is written for the Master Teacher sets specifically.

## Question 4 — anything else

Name any policy risk in the product that the brief does not mention at all and that a DepEd
reviewer would raise.

Reply with specific findings and concise next steps. Do not rewrite whole files.
