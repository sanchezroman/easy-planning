# Staged patches — apply after RATE_RUN_COMPLETE

These are written against the current source and must be applied **in this order**, each with
`tsc --noEmit` and `vitest run` between steps. Nothing here is applied yet: the rate sweep is
running and any `src/` edit hot-reloads the dev server between passes.

---

## P1. Split `consistency.alignment` into `structure` (void) and `drift` (defect)

**Why.** The check is two checks wearing one id. Identity/arity failures make a document wrong and
invisible (an answer key pointing at an option that does not exist silently mis-marks homework), so
they void. Substring misses between two model-written prose sections are readable and repairable, so
they are defects. Grading the whole check `void` throws away seven sound sections over one key term.

**Discriminator, mechanical:** does the assertion resolve an id, index or count
(`Map.has`, `options.some`, `.length !==`), or does it do `norm(...).includes(...)` over free text?

**Where.** `src/lib/validators.ts`, `checkConsistency` (~line 712-764).

1. Replace the single `problems: string[]` with `hard: string[]` and `soft: string[]`.
2. Route each existing `problems.push` to the right one:
   - **hard**: missing ELK answer-key entry, answer key pointing at no real option, answer-key length
     mismatch vs `plan.elk.assessment`, missing title slide, objectives bullet count vs
     `plan.partI.objectives.length`, empty KSA arm.
   - **soft**: `topicCore` 24-char `includes` on ELK cover and deck title; the keyTerms
     `planText`/`elkText` `includes` loop.
3. Return two results instead of one:
   - `{ id: 'consistency.structure', status: hard.length ? 'fail' : 'pass', detail: hard.join('; ') }`
   - `{ id: 'consistency.drift', status: soft.length ? 'fail' : 'pass', detail: soft.join('; ') }`
4. Change the call site from `checkConsistency(plan),` to `...checkConsistency(plan),` (returns an
   array now) or call it once into a variable and spread.
5. `SEVERITY` map: remove `'consistency.alignment': 'void'`, add
   `'consistency.structure': 'void'` and `'consistency.drift': 'defect'`.
6. The static coverage test asserts SEVERITY keys equal the declared ids exactly — it will fail until
   both new ids exist and the old one is gone. That is the test doing its job.

---

## P2. Delete the `usedTerms` launder

**Why.** It filters key terms down to those already present in the rows and ELK, then falls back to
`slice(0, 2)`. Its only effect is to stop `consistency.alignment` firing. Once P1 lands, a term the
model failed to use in the ELK surfaces as `consistency.drift` — a named, readable defect. Until P2,
that signal is suppressed and the fallback can invent terms the lesson never uses.

**Do P1 first.** Deleting this before the split turns a readable defect into a hard 502 across
several cases.

**Where.** `src/lib/generate.ts` ~line 882-886.

1. Remove the `usedTerms` filter and its `slice(0, 2)` fallback.
2. `keyTerms` becomes the teacher's concepts verbatim, deduped and capped at 6.
3. Check the teacher's decision is what lands in `partI.keyTerms` — no model term should survive.

---

## P3. Thread the model caller into `balanceOptions` -- APPLIED 2026-11-26

**Why.** `balanceOptions` calls the module-level `callModel` instead of the injected one, so
- the band test never reaches its stub (it fires a real HTTP call with a test key and fails), and
- **in production a failed rewrite is swallowed by the `catch` and reported as nothing at all** — not
  an accepted record, not a rejection with a reason.

**Where.** `src/lib/generate.ts`.

1. Signature: `async function balanceOptions(draft, key, base, model, ask: typeof callModel)`.
2. Inside, replace `await callModel(system, ask2, key, base, model)` with
   `await ask(system, ask2, key, base, model)`.
3. Call site (~1428): `await balanceOptions(draft, key, base, model, askModel)`.
4. Change the swallowing `catch {}` to push a record with `applied: false` and
   `reason: 'the rewrite call failed: ' + String(e).slice(0, 120)`, so a failure is visible in the
   log rather than absent from it.

`tests/guard.band.test.ts` needs no change; its stub already dispatches on the prompt text.

---

## Verification after each patch

```
./node_modules/.bin/tsc -p tsconfig.json --noEmit
./node_modules/.bin/vitest run
npx tsx fixtures/build-golden.ts
```

Fixture must stay at `ALL CHECKS PASS, 1 warning(s)`.

Then one single-case run per patched check, not a five-pass sweep:

```
node scripts/cases.mjs g8-eng      # consistency split
node scripts/cases.mjs g3-math     # key terms / objective coverage
```
