# Easy Planning

A lesson-plan engine for Philippine DepEd teachers. It writes a lesson plan in the ILAW / 7E
format, lets the teacher read and tick every section, then produces three matching documents from
one approved plan:

1. **The lesson plan** (`.docx`) — Part I header, the eight Part II rows, the COT annotation
   column, the Declaration of AI Use, the signature block, and an activity-sheet appendix.
2. **The deck** (`.pptx`) — 21 slides on a violet master, a clickable agenda, one assessment item
   per slide, speaker notes on every slide.
3. **The Emergency Learning Kit** (`.docx`) — 8 pages for a learner working at home, with a guide
   for parents, reading passage, guided activity, assessment, and the answer key on its own
   tear-off page.

## Scope

**This is a school-project prototype, not a production DepEd tool.** It follows the brief's
Section 8.2 flow: the model drafts the objectives and the Explore options, and the teacher
confirms or edits them. That is not compliant with DO 016 s. 2026 par. 25(a) for live classroom
observation use, and `docs/PROGRESS.md` records what would have to change. The AI declaration the
plan prints is honest about the split.

Without a model key the generator returns a fixed Grade 10 Science exemplar and says so on screen.
Everything downstream of generation — the contract, the validators, all three exporters, the
review gate — is real and exercised.

## Run it

```bash
npm install --include=dev
npm run dev          # http://127.0.0.1:3100
```

Note the `--include=dev`: if `NODE_ENV` is exported as `production` in your shell, npm silently
skips devDependencies and `next` will not run. For the same reason, start dev with
`NODE_ENV=development`, otherwise Next disables its CSS pipeline and every page 500s.

To use a model, copy `.env.example` to `.env` and fill in `LLM_BASE_URL`, `LLM_MODEL` and
`LLM_API_KEY`. The key is only read by the two API routes; it never reaches the browser.

## Build the documents from the command line

```bash
npm run build:docx   # out/LP_G10_Science_<date>.docx
npm run build:pptx   # out/PPT_G10_Science_<date>.pptx
npm run build:elk    # out/ELK_G10_<mmddyy>.docx
```

Each refuses to export while any validator is failing.

## How it is verified

Not by assertion. Every claim below is a command in `scripts/` or `tests/`.

| Command | What it proves |
|---|---|
| `npx tsc --noEmit` | the whole project type-checks |
| `npx vitest run` | 32 validator tests, including a regression test for a silent wrong-answer-key bug |
| `npx tsx fixtures/build-golden.ts` | the golden fixture passes all 24 content checks |
| `python scripts/format_check.py <docx>` | 23 checks, reading the exported file back with python-docx: page size, both column grids, table centring, label wording, shading, repeating header block, the eight Parts in order, annotation headings, the rubric, the AI declaration, the signature block, activity sheets, no em dashes, Arial throughout |
| `python scripts/pptx_check.py <pptx>` | 8 checks: 16:9, slide count, notes on every slide, internal links, embedded pictures, native tables, a transition on every slide, minimum type size |
| `node scripts/walkthrough.mjs` | drives a real headless browser through the whole app: four wizard steps, generate, review, tick all ten sections, export, download three files, reload and restore the draft, keyboard-toggle a checkbox, and check 1366x768 for overflow. Fails on any console error, page error or failed request |

The rendered output is also inspected as images, because layout defects do not show up in XML.
`docs/PROGRESS.md` lists every defect that visual inspection caught.

## Layout

```
app/                 the Next.js app: page, API routes, design system
src/lib/             schema.ts (the one contract), validators.ts
src/config/          measured Part I geometry, COT indicator sets
src/export/          docx.ts, pptx.ts, elk.ts, media.ts
fixtures/            build-golden.ts generates the golden Grade 10 Science plan
tests/               validator tests
scripts/             extraction, export CLIs, format checks, browser walkthrough
docs/                FORMAT_EXTRACTION_REPORT.md, POLICY_SOURCES.md, PROGRESS.md, gates/
out/                 generated documents and screenshots
```

## Documentation

- `docs/FORMAT_EXTRACTION_REPORT.md` — what the sample DOCX actually does, measured, with the 14
  places the brief's prose disagrees with the file and how each was resolved.
- `docs/POLICY_SOURCES.md` — every policy citation with the wording retrieved from the official
  PDF and, where the PDF was a scan, what was read from the page image.
- `docs/PROGRESS.md` — the build log, including the four mandatory review gates and what each one
  caught.
- `docs/COMPETITIVE_TEARDOWN.md` — the reference app, and an explicit statement of what could not
  be observed.

## Credits

Photographs are from Wikimedia Commons, public domain or CC BY, with the author and licence printed
on the slide and in the plan's media record.
