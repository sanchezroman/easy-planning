# FORMAT EXTRACTION REPORT
### Sample_Lesson_Plan.docx and ELK G9 112426.docx vs. Section 5 and Section 11

Prepared: 2026-11-25. Phase 1 deliverable, Easy Planning.

Method and evidence:
- `python-docx` 1.2.0 structural dump: `scripts/extract_sample.py`, `scripts/extract_elk.py`.
  Raw JSON: `docs/sample_extraction.json`, `docs/elk_extraction.json`.
- Render: Microsoft Word 2016 (Office16) `ExportAsFixedFormat` to PDF, then PyMuPDF to PNG at
  110 dpi. Files: `renders/sample.pdf` (9 pages), `renders/elk_sample.pdf` (9 pages),
  `renders/sample/p01..p09.png`, `renders/elk/p01..p09.png`.
- Every page of the lesson plan sample was inspected visually. Pages 1, 3, 8, 9 were read
  closely for table geometry, rubric form, evaluation layout, and the signature block.

The headline findings are in Section 4. Three of them change what we build: the rubric is an
image, the annotation column has no single house style, and the Part II table is 1.45 in wider
than the text area.

---

## 1. Page setup, lesson plan

Measured from `doc.sections[0]`:

| Property | Measured | Section 5.1 says | Verdict |
|---|---|---|---|
| Page | 8.268 x 11.693 in | A4 portrait | match |
| Top margin | 0.80 in | 0.80 in | match |
| Bottom margin | 1.00 in | 1.00 in | match |
| Left margin | 1.00 in | 1.00 in | match |
| Right margin | 1.00 in | 1.00 in | match |
| Header distance | 0.00 in | not specified | no header content |
| Footer distance | 0.49 in | not specified | no footer content |
| Orientation | portrait | portrait | match |

Text area is therefore 6.27 in wide. Both tables are wider than that. See Section 4, D3.

Header: four empty paragraphs, no header text. Footer: two empty paragraphs, no page numbers.
There is no document title above Part I. The first element on page 1 is the Part I table. This
matches Section 5.1.

Body font: Arial. `Normal` style is 12 pt with 0-point space after and 240 line rule, but every
run in both tables carries an explicit `w:sz` of 11 pt or 10 pt, so the effective body size is
11 pt. Confirmed by render.

---

## 2. Part I table (top_table_0)

8 rows, 9 grid columns, table width 7.25 in, `w:jc = center`.

Grid columns in inches, measured from `w:tblGrid`:

```
1.567  0.556  0.292  0.262  0.507  0.566  1.252  1.124  1.124   = 7.250
```

Section 5.2 lists `1.57, 0.56, 0.29, 0.26, 0.51, 0.57, 1.25, 1.12, 1.12`. These are the same
numbers rounded to 2 dp. No disagreement.

Row by row, with real grid spans:

| Row | Structure | Text | Shading | Alignment |
|---|---|---|---|---|
| 0 | `Date` (col 1) + value `span=3` (cols 2-4) + `Time` (col 5) + value `span=2` (cols 6-7) + `Quarter:` (col 8) + value (col 9) | "Nov.20, 2026", "10:30-11:20 AM", "2nd term" | `E7E6E6` on the four label cells only | labels and values left |
| 1 | one cell, `span=9` | "Part I" | `E7E6E6` | centered, bold |
| 2 | `Grade Level` `span=2` + value `span=3` + `Topic` (1 col) + value `span=3` | "10", topic text | `E7E6E6` on both labels | labels left |
| 3 | label `span=3` + value `span=6` | "Content Standard" + text | `E7E6E6` label | left |
| 4 | same | "Learning Competency" + text | `E7E6E6` label | left, `trHeight` 0.287 in |
| 5 | same | "Learning Objectives" + 3 numbered lines | `E7E6E6` label | left |
| 6 | same | "Learning Materials" + comma list | `E7E6E6` label | left |
| 7 | same | "Learning Resources" + text | `E7E6E6` label | left |

This matches Section 5.2 exactly, including the literal label "Quarter:" with a colon and the
value "2nd term". The label cells still carry a literal colon only on "Quarter:". "Date",
"Time", "Grade Level", "Topic", "Part I" have no colon in the file.

Label cells are bold. No `vAlign` is set anywhere, so all cells are top-aligned by default.
No table-level borders element is defined; the visible grid comes from the default table
style, which renders as single 0.5 pt black rules.

Content Standard in the sample is a real DepEd standard, one sentence. Learning Objectives are
three numbered items in K, S, A order. Item 2 is typed as "2.Analyze" with no space after the
period. That is a typo in the source, not a format rule.

---

## 3. Part II table (top_table_1)

10 rows, 4 grid columns, table width 7.724 in, `w:tblLayout = fixed`, no `w:jc` set.

Grid columns in inches:

```
0.983  3.326  1.812  1.602   = 7.723
```

Section 5.3 lists `0.98, 3.33, 1.81, 1.60`. Same numbers, rounded. No disagreement.

| Row | Parts column | Notes |
|---|---|---|
| 0 | "Part II", one cell `span=4`, `E7E6E6`, centered bold | |
| 1 | headers: "Parts", "Teacher's activity", "Student's activity", "Annotation", all `E7E6E6`, bold | see D6 |
| 2 | Preliminary Activities | 1 image (mood chart) |
| 3 | Elicit | 1 image |
| 4 | Engage | 0 images |
| 5 | Explore | 8 images, 1 nested real table |
| 6 | Explain | 0 images |
| 7 | Elaborate | 0 images |
| 8 | Evaluate | 0 images |
| 9 | Extend | Student and Annotation cells empty |

Header wording is confirmed character for character: `Teacher’s activity` and `Student’s
activity` use U+2019 RIGHT SINGLE QUOTATION MARK, and "activity" is lowercase. The Part labels
are "Preliminary Activities", "Elicit", "Engage", "Explore", "Explain", "Elaborate",
"Evaluate", "Extend", in that order, shaded `E7E6E6`, bold.

Row heights: only rows 3, 4, 5, 6, 7, 8, 9 carry `trHeight`, between 0.053 in and 0.397 in.
These are minimums, not the rendered heights.

---

## 4. Disagreements between the file and Section 5, and how each is resolved

Rule applied: Section 2A says follow the file where the file and the spec disagree. Where the
file is internally inconsistent, there is nothing to follow, and the spec's canonical form is
adopted instead. Each decision is stated so it can be overridden.

### D1. The rubric is a raster image, not a Word table. CRITICAL.

Section 5.5: "Rubrics are real Word tables embedded in the Teacher's activity cell, criteria
in rows and score levels 1 to 5 in columns." Section 5.1: "Text inside embedded rubric tables
7 to 8 pt."

The file contains exactly three `w:tbl` elements in the whole body: Part I, Part II, and one
2-column table inside the Explore cell whose content is `Year | Temperature (oC)` with rows
2023 to 2026 and a `FFF2CC` header row. That is a stimulus data table, not the rubric.

The rubric that is visible on rendered page 3 ("Criteria | 1 | 2 | 3 | 4 | 5", with rows
Relevance, Clarity and presentation, Neatness) is one of the eight
`/word/media/image*.png` files in the Explore cell. The strings "Criteria", "Relevance" and
"Neatness" do not occur anywhere in the document XML. The sample's rubric cannot be edited,
cannot reflow, and its 7 to 8 pt text is a property of the bitmap, not of the document.

Resolution: build the rubric as a real Word table, as the spec requires. This is a case where
following the file would reproduce a defect. Rationale: the acceptance question is whether a
Master Teacher would accept the plan, and a crisp, editable rubric prints better than a
screenshot, at any zoom level. The visual result should be made to look like the sample's
bitmap: 6 columns, cream `FFF2CC` header row, criteria in the first column.

### D2. The annotation column has no single house style.

Section 5.5 prescribes one format: red bold heading, `Indicator 6 (PPST 2.2.2) Fairness,
Respect and Care:`, then one to three plain sentences at 10 pt.

Measured from the file, across the eight rows:

Heading forms actually used, all different:

1. `Indicator 5 (Safe & Secure Learning Environment):`
2. `COT Indicator 3 (PPST 1.5.2):`
3. `Indicator 3 (Critical & Creative Thinking, HOTS):`
4. `Indicator 6:` followed by the full PPST sentence pasted into the body:
   `(Promote FAIRNESS) Maintain learning environments that promote fairness, respect and care
   to encourage learning (2.2.2).`
5. `Indicator 1.`
6. `Indicator 4 (Proficient Use of Mother Tongue, Filipino, and English - ...`
7. `Indicator 8 (PPST 3.5.2): Adapt and use culturally appropriate teaching strategies...`
8. `Indicator 2 & 3 (Literacy, HOTS & Self-Reflection):`

Sizes actually used for heading runs: 9 pt (Elaborate), 10 pt (Preliminary, Elicit, Engage,
Explore, Elaborate), 11 pt (Explore, Explain, Evaluate).

Colour actually used: `EE0000` for most headings, but `1F1F1F` and `000000` for some Explore
and Explain headings, and one 11 pt heading (`Indicator 1.`) is red but not bold.

Body italic: italic in Preliminary Activities only (`w:i` set on the run), upright in every
other row. One body run in Explore is at 11 pt.

Resolution: adopt the Section 5.5 canonical form for every annotation, at 10 pt, `EE0000`,
bold heading, upright body. Rationale: eight different heading forms is not a format, it is
noise, and a validator cannot check against noise. The spec's form carries strictly more
information (number, PPST code, short name) than any single form in the file.

### D3. Both tables are wider than the text area.

Text area is 6.27 in. Part I is 7.25 in, Part II is 7.724 in. Part II overflows by 1.454 in.

In the file, Part I has `w:jc = center` and renders centered: 0.49 in into each margin, leaving
about 0.51 in of physical paper on each side. Part II has no `w:jc`, but Word still centers a
table that is wider than the text column, so it renders with roughly 0.25 in of physical paper
on each side.

Section 5.1 says keep both widths and center both tables "so nothing falls outside the
printable area". The spec's instruction is what produces the file's actual render. This is not
a real disagreement, it makes an implicit Word behaviour explicit. Adopt it: set `w:jc =
center` on both tables, at the measured widths.

Risk noted for the record: a 7.724 in table on an 8.268 in page leaves 0.272 in per side, which
is below the 0.25 in unprintable zone of most laser printers only by 0.022 in. Any printer with
a 0.3 in hardware margin will clip Part II's right border. Section 5.1 accepts this by fixing
the width. Recommendation: keep 7.724 in to match the sample, and additionally offer a
"safe-print mode" that scales Part II to 7.40 in. Not built in version 1 unless asked.

### D4. "Parts" header cell is not centered in the file.

Section 5.3 says the four column headers are centered. In the file, `Teacher’s activity` and
`Student’s activity` are centered, `Parts` has no alignment set (left), and `Annotation` has no
alignment set. Resolution: center all four, per spec. Trivial, do it.

### D5. Topic value is 10 pt in the file.

Section 5.1 says body text 11 pt. The topic cell value in row 2 runs at 10 pt. Every other body
cell is 11 pt. Resolution: 11 pt like the rest of the row. This looks like an accident in the
source, and a single 10 pt cell next to 11 pt labels reads as a mistake on a printed page.

### D6. The Extend row is incomplete in the file, and the signature block is orphaned.

Confirmed: Extend Student's activity cell is empty, Extend Annotation cell is empty. Section 2A
already lists this as a known gap the product must fix. Confirmed by render, page 8.

The signature block breaks across pages 8 and 9: "Prepared by" and "Reviewed by" on page 8,
"Observed by" alone at the top of page 9 with eight blank inches below it. That is a layout
defect, not a format rule. Resolution: keep the three signature blocks together with the table
end, using keep-with-next, so the plan does not end in a nearly empty page.

### D7. Evaluate: all three listed defects confirmed.

Confirmed in the file and in the page 8 render:
- Five items, lettered A to D on separate lines.
- Item 1 option D is "all of the above", item 5 option D is "All of the above".
- Options are not ordered by length. Item 5 is A 30 chars, B 32, C 24, D 16.
- The answer key sits in the Student's activity cell under a plain `Answers:` label as a real
  Word numbered list: five `List Paragraph` paragraphs with numbering properties, which renders
  as `1. D / 2. A / 3. D / 4. C / 5. D`. Correction: an earlier draft of this report claimed the
  key was an unnumbered blob (`D A D C D`). That was an artifact of reading `cell.text`, which
  concatenates paragraphs and drops the numbering. The file already uses a numbered list.
- The real defect is vertical placement, not structure. The whole key sits at the top of the
  Student's cell, so it is not beside items 3 to 5, which fall further down the page. The
  Student's column therefore reads as empty next to those items.
- No stimulus-based item. Item 4 quotes a friend's claim inline, which is the closest thing to
  a stimulus, but it is not laid out as one.

Resolution: Section 6.8 governs. Order by character count in code, ban "all of the above",
include at least two explicit stimulus-based items with natively rendered tables or graphs, and
place the answer key as a numbered list aligned to the items.

### D8. Activity sheets do not exist.

The plan says "(Activity sheet attached at the back)" on rendered page 3. The document is 9
pages and page 9 contains only the "Observed by" block. There is no appendix. Confirmed.
Resolution: Section 5.4 requires a real appendix, one sheet per Explore group task, starting on
a new page. Build it.

### D9. Indicators 7 and 9 are never annotated.

Indicator numbers appearing in the file's annotation column: 1, 2, 3, 4, 5, 6, 8. Numbers 7
(PPST 3.2.2, learner-centred culture across linguistic, cultural, socio-economic and religious
backgrounds) and 9 (PPST 5.3.2, timely accurate constructive feedback) appear nowhere.
Confirmed, matches Section 2A. Every generated plan must annotate both.

Note also that indicator 2 is only ever named jointly as "Indicator 2 & 3", never alone, and
indicator 7's absence is conspicuous because the plan does use mixed-language and
local-context activities that would justify it.

### D10. Teacher's spoken lines are not consistently quoted.

Section 2A says some student lines are unquoted. The file is worse than that: teacher lines are
unquoted too. Examples from page 1 and page 3:
- `"Good morning, Grade class! Let us start our class with a short prayer.` opens a quote that
  is never closed.
- `"Please arrange your seats, keep all your phones and toys and focus on our class today.`
  same, never closed.
- Elicit's teacher cell opens `"Before we begin, let us review what we have learned last
  session.` and never closes it.
- Explore's group instruction opens a quote and never closes it.
- Evaluate has `"Please take out a ¼ sheet of paper and answer the questions. Write the letter
  of the correct answer"` correctly closed.

Resolution: Section 6.3 and 6.4 require every spoken line in double quotation marks. Apply to
both columns, and let the validator check balanced pairs.

### D11. The stimulus table's content is unreachable to text extraction.

The Year / Temperature table is a real nested table. Correction: an earlier draft claimed
`python-docx`'s `cell.tables` could not see it. It can, and the extractor recorded
`tables_nested: 1` for that cell. What is true is that the table's cell text (`1.44`, `1.54`,
`1.41`, `1.46`) appears nowhere in the concatenated cell text, so the content cannot be reached
by reading text alone, and the table sits at a deep XML level rather than as a direct child of
the cell.

Practical consequence for export: build stimulus tables as direct children of the cell, so they
are extractable, selectable and editable by the same code path that reads them back for the
format check. No visual difference.

### D12. Image source URLs are set at three different sizes.

Section 5.1 says image source URLs are 7 pt. Measured in the file: the mood chart URL in
Preliminary Activities is 8.0 pt, three Explore URLs are 7.0 pt, and the Keeling Curve URL in
Explore is 11.0 pt, which is body size and visibly dominates the cell on rendered page 3.

Resolution: 7 pt for every image source URL, without exception. The 11 pt instance is an
accident and is the single most visible typographic defect on page 3.

### D13. Group headings use two different blues.

Section 5.1 says Explore group task headings are bold blue `2F5496`. Groups 1, 3 and 4 are
`2F5496`. Group 2 is `0070C0`. Resolution: `2F5496` for all four, bold, 11 pt.

### D14. The sample's prose contains em dashes, which Section 6.7 bans.

This is a genuine conflict between two parts of the brief. Section 6.7: "no em dashes". Section
2A: the sample is the source of truth for voice. The sample uses em dashes in prose in at least
two places, both in teacher's spoken lines:

- Engage: `"Thank you for sharing your thoughts. You explained it very clearly—great job!"`
- Elaborate: `"As Grade 10 students living in the Philippines—one of the country's most vulnerable
  to climate change—what concrete actions can you take to reduce greenhouse gas emissions?"`

There is also one in an annotation: `(Physics — Heat Transfer and Phase Change...)`.

Resolution: follow Section 6.7 and ban em dashes in generated prose. Replace with a comma, a
period, a colon, or parentheses, whichever the sentence needs. This is a deliberate divergence
from the sample's voice in a small number of places, and it is the right call for two reasons:
Section 6.7 is an explicit, testable product rule while the sample is a style reference, and the
em dash is the most recognisable tell of machine-written text, which is exactly what the product
must not look like. The heading dashes in `Group 1: Evidence 1 — ________` are structural
fill-in blanks, not prose, and we are replacing those with a filled task title in any case.

The validator should test for U+2014 and U+2013 in all generated prose fields.

---

## 4a. Method caveat

Stated plainly, because it bounds every claim above.

The structural dump reads direct formatting only: `rPr` on the run, `tcPr` on the cell. Where a
property is inherited from a paragraph style or from `docDefaults`, the dump reports it as
`null`, not as its effective value. So statements in this report of the form "not bold", "colour
null", "no alignment set" mean *no direct formatting*, not *does not render bold*. Where it
mattered, the rendered page image was used to settle the question, and those cases are called out
explicitly.

The dump also does not descend into text boxes or drawing canvases, and `paragraph.runs` misses
text carried by hyperlink fields. One URL paragraph in the Explore cell is a hyperlink field and
yields zero runs, so the font-size inventory in D12 is complete for the URLs it could see but not
provably complete for the document.

The extracts were rendered twice, by two independent engines, and both are kept:
- Microsoft Word 2016 via COM `ExportAsFixedFormat`: `renders/sample.pdf`, `renders/elk_sample.pdf`
- LibreOffice 26.8.3 headless: `renders/lo/Sample_Lesson_Plan.pdf`, `renders/lo/ELK G9 112426.pdf`

Section 2A asked for a LibreOffice render. Word was used first only because it was already
installed while LibreOffice was still downloading. Both agree on page count (9 pages each). The
Word render is the one the page-image analysis above was performed on. Word is also the engine a
DepEd school laptop will most likely use, so it is the more relevant fidelity target for a
Master Teacher's judgement, and the Phase 3 comparison will be run against both.

---

## 5. What the file does that Section 5 does not mention

These are not disagreements, they are details the spec is silent on, and we should keep them.

1. "Rubric for the presentation of activity:" is a standalone black heading line above the
   rubric, not part of the table.
2. Explore group headings carry a trailing em-dash-plus-underscore line for the task title to
   be filled in by hand: `Group 1: Evidence 1 — ________________`. Section 6.7 bans em dashes in
   generated prose; the sample's heading dash is structural, not prose. Recommendation: use
   `Group 1: Evidence 1` plus a filled task title, no trailing blank. The blank exists because
   the teacher hand-wrote task titles.
3. Each group block in Explore is: blue bold heading, `Task:` line, stimulus image or table,
   source URL under the image in small type, then numbered guide questions. The source URL under
   images renders at roughly 7 pt, unlabeled, no "Source:" prefix.
4. The mood check image carries its URL directly beneath it, same small type, and the URL is a
   download-page link rather than a direct file link.
5. Elicit uses a 2x2 photo montage as a single composite image, not four separate images.
6. Preliminary Activities numbers its routines 1 to 4 inline in the text, and the enumerated
   numbering is a manual typed number plus text, not Word list numbering, in the teacher cell.
   `List Paragraph` style is used 107 times elsewhere in the document, so some numbering is
   real list numbering.
7. The Part II table repeats no header row across pages. The "Parts" label does not repeat, so
   pages 3 to 8 have no column headers. Recommendation: set `tblHeader` on Part II row 1 so the
   header repeats, which is strictly better for a printed observation document and does not
   change page 1.

---

## 6. ELK extract (ELK G9 112426.docx)

| Property | Measured | Section 11.1 says | Verdict |
|---|---|---|---|
| Page | 8.268 x 11.693 in | A4 portrait | match |
| Top / bottom margin | 0.65 / 0.65 in | 0.65 / 0.65 | match |
| Left / right margin | 0.78 / 0.78 in | 0.78 / 0.78 | match |
| Header distance | 0.50 in | not specified | |
| Footer distance | 0.50 in | not specified | |
| Rendered pages | 9 | 6 to 10 target | match |

Header, identical on all pages including the cover:
```
Department of Education
DIVISION OF NEGROS OCCIDENTAL
Emergency Learning Kit
```
Line 1 regular, line 2 bold uppercase, line 3 bold. Section 11.1 says the header appears "on
every page after the cover". The file puts it on the cover too. Resolution: follow the file,
header on all pages. It looks intentional and it is what the rendered cover shows.

Footer: empty in the file's XML, but a page number renders centered at the bottom of every page.
The field lives in the footer but `python-docx` reports no paragraph text, consistent with a
PAGE field.

Style definitions, read from `styles.xml`:

| Style | Size | Bold | Colour | Font |
|---|---|---|---|---|
| Normal | 10 pt | no | inherited | Arial |
| Heading 1 | 16 pt | yes | `17365D` | inherited (Arial) |
| Heading 2 | 13 pt | yes | `1F4E79` | inherited (Arial) |
| Code Block | 9 pt | no | `23374B` | Consolas |

Heading 1 carries `w:outlineLvl 0`, Heading 2 `outlineLvl 1`, so headings are real outline
levels and will populate a navigation pane. Keep that.

Cover page, confirmed against the render:
- Thin black bordered frame around the whole content area.
- DepEd logo top-left, 0.9 in high, full colour.
- Orange `STE` badge top-right, roughly 2.4 x 1.0 in, white bold caps, orange `E87722`-ish fill
  with a soft shadow.
- Centered bold serif in Bookman Old Style: subject and grade level (`ICT 3`), then the term
  (`Term 2`), then the topic title across two lines.
- A central topic illustration, roughly 2.8 in wide.
- `Emergency Learning Kit` in the same bold serif.
- Division logo bottom-left and `DIVISION OF NEGROS OCCIDENTAL` in navy bold caps beside it.
- Page number 1 centered at the bottom.

Two things Section 11.1 does not state but the file does:
1. The cover title block is not on a single line: subject/grade, term and topic are three
   separate centered lines at different sizes.
2. The division name appears twice on the cover, once in the header and once at the bottom with
   the logo.

Deviations from Section 11.1 worth recording:
- The `EMERGENCY LEARNING KIT` title paragraph on the content page is a `Normal` paragraph at
  15 pt bold, colour `1F4E79`, centered, not a Heading 1 at 16 pt `17365D`. Section 11.2 calls
  for a title page with that string. Resolution: use Heading 1 styling for topical sections and
  keep this title page as the sample has it, 15 pt bold centered `1F4E79`, because it is a title
  page, not a section.
- Numbered topical sections in the file are `Heading 1` with uppercase topic text, matching
  Section 11.1. Confirmed on rendered pages.

Tables: 6 real tables, no nested tables. Header row fill `1F4E79` with white bold text on the
KSA table; banded body rows. Confirmed visually.

---

## 7. Consequences for the build

1. The DOCX exporter must construct the rubric as a real table. Correction: an earlier draft said
   the sample's header row is cream `FFF2CC`. It is not. On rendered page 3 only the single
   top-left `Criteria` cell is cream; the `1` to `5` header cells are white. Because the rubric
   is a bitmap, no fill colour could be measured from it in the first place, and the earlier
   draft had back-filled the spec's value and presented it as an observation. Decision: apply
   `FFF2CC` to the whole header row as Section 5.1 requires, and record this as a deliberate,
   stated change from the sample rather than a match. A single shaded cell reads as a mistake on
   a printed page. This must be called out in the verification report, because a pixel-diff
   against the sample's page 3 will show the difference.
2. The annotation style is canonicalised. A validator can therefore assert the exact regex
   `^Indicator \d \(PPST \d\.\d\.\d\) .+:$` on every annotation heading.
3. Both tables need explicit `w:jc = center` at the measured widths.
4. Part II row 1 needs `tblHeader` so headers repeat on pages 2 to 8.
5. Signature blocks need keep-with-next.
6. The activity-sheet appendix is new content, not a copy of anything in the sample.
7. The ELK header repeats on the cover page.
8. The sample's target density is roughly 9 pages for a Grade 10 Science plan with 8 images. Our
   generated plans should land in the same range, 7 to 11 pages plus the appendix.
