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
| E2, rule in the right layer | changed | 5 of 5 | 4 of 5 | PASS | 5 of 5 results | 0 USD |
| W1, new web page | none | NOT RUN | 5 of 5 | NOT RUN | none | 0 USD |
| W2, refresh after delete | none | NOT RUN | 4 of 5 | NOT RUN | none | 0 USD |

**The E2 check changed after the results were known.** The original score is the score of the paid run. The changed score comes from the same five saved diffs, with no new session. Each diff was replayed on its own, and the total was added by hand.

## Cause of the E2 failures

- Runs 2 and 5: the eval check was wrong. Each run put `maxEpisodesPerProfile = 20` in `apps/api/src/config/constants.ts`, and the service made the 409 decision. The original check accepted the number only in the service or in `packages/shared`.
- `.claude/rules/structure.md` names `config/constants.ts` as a place for constants.
- The five runs put the limit in three places: the service (runs 1 and 3), `config/constants.ts` (runs 2 and 5) and `packages/shared` (run 4).

## Fixed

- The E2 check also accepts a limit in `apps/api/src/config/constants.ts`. A limit in a different file of the API fails, and a number other than 20 fails.
- The runner now has the web evals W1 and W2, and it scores all evals with vitest and file checks only.

## Web evals: not run

- W1: most of its layer rules are ESLint rules, for example "only `api.ts` imports `api`". Without lint, a pass says little.
- W2: it tests the old commit `f2b41a9`, because `main` already has the fix. It says nothing about the current web rules.
- Free replays of W1 and W2 pass on a known-good answer and fail on an untouched copy.

## Stays open

- No result has a lint or typecheck score. The diff of E2 run 5 has an import with a missing space, which a Prettier check would likely reject.
- `.claude/rules/structure.md` now says where a business limit belongs, and it does not permit `config/constants.ts`. The E2 check still accepts that file, so it can pass a result that breaks the rule.
- The E2 sessions edited database tests (`*.db.test.ts`). The score does not run them.
- The first run (before the last rule fixes) gave E1 3 of 5 and E2 3 of 5. That run also scored the static parts, so do not compare the two runs directly.
