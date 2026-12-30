# Review discipline

Applied to every change before it is reported done. Each rule earns its place from a specific
failure in this project, recorded beside it.

1. **Does the guarantee live in the artifact, or only in my reasoning?**
   A distinction stated in prose and not encoded in a type, a field or a test does not exist.
   *Earned by:* the void/defect severity split, which lived in a paragraph until it became a
   `SEVERITY` map with a static coverage test.

2. **Does the test assert WHY it fails, or only that it fails?**
   A test that passes through a different path than the one it names is worse than no test.
   *Earned by:* the `evaluate.balance` ratio test, which passed via the letter-clustering path;
   and the SEVERITY coverage test, which measured emitted ids instead of the declared set.

3. **What does this change invalidate?**
   List the validators, callers and tests guarding the behaviour being altered, before writing
   code.
   *Earned by:* hash-ordered options, which broke `evaluate.ordering` on every item of every plan
   because nobody checked what already guarded option order.

4. **Is the acceptance criterion written down before the numbers land?**
   Deciding whether a result is good after seeing it is not measurement.
   *Earned by:* the balance criterion (2 of 5 longest, 3 or more distinct letters, no letter above
   3), written before the run and then actually used to judge it.

5. **Is this behaviour decided or inherited?**
   If it arrived as a side effect of a filter or a default, name it and choose it deliberately.
   *Earned by:* `evaluate.balance` becoming a warning without a decision, and `severityOf`
   defaulting unknown ids to the strictest tier so a new check cannot inherit "warning".

6. **Never move the measuring instrument to rescue a failing result.**
   Thresholds, caps and margins are fixed during the run that tests them. If the data points at
   the instrument as the mechanism, report and stop.
   *Earned by:* the 40% cap demotion, and the near-miss of moving the 8-character trigger.

7. **Is the defect at the layer I am fixing, or upstream?**
   A check firing is evidence about its input as often as about itself.
   *Earned by:* the Grade 3 Engage question, where the wrong answer came from a contaminated
   example rather than from the arithmetic.

8. **Does any prompt above domain scope contain a worked example?**
   A concrete example in a shared prompt will be copied verbatim as content by every domain
   beneath it. Give the shape, never an instance.
   *Earned by:* the synthesis-question instruction that put "fare increase, price decrease,
   number-line plot, error check" into a Grade 1 Mother Tongue lesson and a Grade 10 Science
   lesson; and earlier, the jeepney-fare template in `VOICE_RULES`.

9. **An error path that records nothing is a measurement hole, not an edge case.**
   Every `catch`, every early `return`, every `continue` writes a record saying what it did and
   why. If a path can act and say nothing, the absence it leaves is indistinguishable from the
   path never running.
   *Earned by four separate misreadings in one night:*
   - `balanceOptions` rejected rewrites with bare `continue` statements, so rejections were
     invisible and a rewrite 9 characters outside its own band was reported as applied.
   - Rewrite records carried no attempt number, so a record from a discarded draft was read as a
     description of the surviving plan — three times.
   - Void failures wrote no `checks.json`, so the aggregator dropped whole passes and reported
     shrinking denominators with no reason attached.
   - `balanceOptions` called the module-level model instead of the injected one; the resulting
     `catch {}` swallowed the failure, producing `rewrites 0` that was indistinguishable from the
     guard never firing.

## Standing consequence

While any of these holes is open, the affected column is unreadable, not merely noisy. `rewrites`
was in that state until P3 (2026-11-26): the guard now records a failed rewrite as
`applied: false` with the failure reason, so fire-and-fail is distinguishable from never-fire.

Read breadth and void failures from the rate run; leave `rewrites` alone until P3 lands.
