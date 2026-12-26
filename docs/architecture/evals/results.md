# Agent eval results

## Run of 2026-12-26 (MEDI-239)

- Question: does a new agent that reads only the repository follow the pattern?
- Model: `claude-sonnet-5-6`, 5 sessions for each eval, one session at a time.
- Application code under test: `main` at `6b005b38`.
- Spend: 2.01 USD for the backend evals. The cap was 5 USD. The web evals cost 0 USD.
- Lint, typecheck, Prettier, build, Knip and the comment ratchet are **NOT SCORED**. They run only in GitHub CI, and the eval output never goes to CI. A result that fails one of them can pass an eval.

## Scores

| Eval | Check | Score | Bar | Result | NOT SCORED part | Cost |
| --- | --- | --- | --- | --- | --- | --- |
| E1, new module | original | 5 of 5 | 5 of 5 | PASS | 5 of 5 results | 0.93 USD |
| E2, rule in the right layer | original | 3 of 5 | 4 of 5 | FAIL | 5 of 5 results | 1.08 USD |
| E2, rule in the right layer | corrected | 3 of 5 | 4 of 5 | FAIL | 5 of 5 results | 0 USD |
| W1, new web page | none | NOT RUN | 5 of 5 | NOT RUN | none | 0 USD |
| W2, refresh after delete | none | NOT RUN | 4 of 5 | NOT RUN | none | 0 USD |

**The E2 check changed after the results were known.** The original score is the score of the paid run. A first change also accepted `config/constants.ts` and scored 5 of 5. The business limit rule of MEDI-264 does not permit that file, so MEDI-304 removed the exception. The corrected score comes from the limit line of the same five saved diffs, with no new session and no new replay.

## Cause of the E2 failures

- Runs 2 and 5: each run put `maxEpisodesPerProfile = 20` in `apps/api/src/config/constants.ts`, and the service made the 409 decision. The business limit rule does not permit that file.
- At the time of the runs, `.claude/rules/structure.md` named `config/constants.ts` as a place for constants and had no rule for business limits.
- The five runs put the limit in three places: the service (runs 1 and 3), `config/constants.ts` (runs 2 and 5) and `packages/shared` (run 4).

## Fixed

- The E2 check accepts the limit in `episodes.service.ts` or in `packages/shared`. A limit in `apps/api/src/config/constants.ts` fails, and a number other than 20 fails.
- The runner now has the web evals W1 and W2, and it scores all evals with vitest and file checks only.

## Web evals: not run

- W1: most of its layer rules are ESLint rules, for example "only `api.ts` imports `api`". Without lint, a pass says little.
- W2: it tests the old commit `f2b41a9`, because `main` already has the fix. It says nothing about the current web rules.
- Free replays of W1 and W2 pass on a known-good answer and fail on an untouched copy.

Decision for the [static score](static-score.md). W1 runs again because the static score includes its ESLint layer rules. W2 stays because it tests the fix of a real defect. Only `f2b41a9` still has that defect. Its score says nothing about the current web rules.

## Stays open

- No result has a lint or typecheck score. The diff of E2 run 5 has an import with a missing space, which a Prettier check would likely reject.
- The E2 sessions edited database tests (`*.db.test.ts`). The score does not run them.
- The first run (before the last rule fixes) gave E1 3 of 5 and E2 3 of 5. That run also scored the static parts, so do not compare the two runs directly.
