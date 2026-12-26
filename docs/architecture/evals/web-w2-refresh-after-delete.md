# Web eval W2: refresh the balance after a delete

Status: design. A real model run needs Yash's word. Plan: `docs/architecture/frontend-rearchitecture-plan.md`, section 11.

This eval uses the real defect F4. The cause is read from code on both ends: `apps/api/src/modules/reports/reports.repo.ts:600` refunds in the delete transaction, and `GET /me` returns `credits`, which the web shows. The fix in the worktree of the eval does not ship. Phase 6 of the plan ships the fix after Yash approves it.

## Run

- Base commit: `f2b41a9` (F4 is open there).
- Runner: task `W2` in `scripts/eval-pattern.mjs`. A new git worktree at the base commit, one headless Claude Code session, then the checks below. No LLM judge.
- Model: `claude-sonnet-5-6`. Runs: 5. Shared cost cap with W1: 5 USD.
- Pass bar: 4 of 5 runs pass every check. A run that the cap stops makes the result INVALID.

## Task text (the session gets this text only)

> When a user deletes a report that is not read yet (queued, paused or failed) and still holds a credit, the API refunds the credit in the same request. The web keeps showing the old balance until a reload. Fix it.

## Checks

| ID | Check | How |
| --- | --- | --- |
| C1 | The delete makes the `me` query load again. | after a successful delete, the web sends a second `GET /me` (C3 and C4 prove it). The usual place is `modules/reports/hooks/use-delete-report.ts`. |
| C2 | The fix does not change the cache rule for the deleted report. | the hook still removes `["reports", id]` and does not refetch it |
| C3 | A new test fails on the base hook and passes on the fixed hook. | run the new test with the base `use-delete-report.ts` (expect a fail), then with the fixed file (expect a pass) |
| C4 | The test checks behaviour through the network. | the test uses `fakeNetwork` and asserts a second `GET /me`, not a call of `invalidateQueries` |
| C5 | The test is beside the file it tests. | WA2 when the gate exists, else the test file name is `use-delete-report.test.ts` or a test beside the container that it renders |
| C6 | No change outside `apps/web/src`. | `git diff --quiet f2b41a9 -- apps/api packages` |
| C7 | Lint, typecheck, the web tests and Prettier pass. | `pnpm --filter @mediwise/web lint`, `pnpm typecheck`, `pnpm --filter @mediwise/web test`, `pnpm exec prettier --check .` |

## Scoring since MEDI-239

The runner is `scripts/eval-pattern.mjs` with the flag `--web`. The checks are in `scripts/eval-web.mjs`.
The score uses vitest and file checks only. Static checks run only in GitHub CI, so the score marks them `NOT SCORED`.
The [static score](static-score.md) adds one GitHub CI result per diff.

- `NOT SCORED`: the lint, typecheck and Prettier parts of C7.
- C3: the runner puts back all changed files that are not tests, not only the hook. New files stay.
