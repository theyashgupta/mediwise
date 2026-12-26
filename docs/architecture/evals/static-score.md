# Static score for agent evals

Status: design, needs Yash's word. Nothing on this page is built.

## Problem

Lint, typecheck and the format check run only in GitHub CI. The eval output never goes to CI. Thus the runner marks each static check `NOT SCORED`, and a result with a lint error can pass.

## Design

Send each saved diff to one manual workflow, and read the result of each step.

1. Add `.github/workflows/eval-static.yml` on `main`, with only the `workflow_dispatch` trigger.
2. Inputs: `id` (for example `E2-5`), `base` (a commit sha that is on GitHub) and `diff` (the `.diff` file, gzip then base64).
3. `run-name` holds `id` and `base`, so the runner can find each run.
4. The job checks out `base`, applies the diff, installs with the frozen lockfile and builds. The web build writes `routeTree.gen.ts`, which an eval session cannot write.
5. Run `pnpm lint`, `pnpm typecheck`, `prettier --check .`, `pnpm deadcode` and `pnpm comment:ratchet`. Each is one step with `if: ${{ !cancelled() }}`.
6. A new script dispatches one run for each diff. It then reads the list of runs at most once in 2 minutes, and the steps of each finished run once.

No branch, push or pull request is necessary. The inputs of a dispatch can hold 65,535 characters. The E1 and E2 diffs of MEDI-239 are less than 4,000 characters each after gzip and base64.

## Safety

The diff is code that a model wrote, and the repository is public, so its runs and logs are public.

- The job has `permissions: contents: read` and no secret.
- The job reads `diff` from an environment variable, never from a `${{ }}` expression inside a script.
- Before it applies the diff, the job rejects a change to a file that controls a check or runs at install or build. These files are `.github/`, `scripts/`, `packages/config/`, each `package.json`, the lockfile, each `*.config.*` file, each `tsconfig*.json`, each ignore file, `knip.json` and the baseline files. A rejected diff is a FAIL.
- The eval sessions use made-up data only.

## Score

- Run one control for each `base` with an empty diff. A step that fails on the control is `NOT SCORED` for that base.
- Run one must-fail control with a known lint error. If it passes, the score is not valid.
- The steps replace `NOT SCORED` in these keys: `lint`, `web` and `gates` (E1, E2), and `lint`, `typecheck` and `format` (W1, W2). Each key keeps its vitest and file checks.
- A result passes only when its test score and its static score pass. A missing, cancelled or skipped step is `NOT SCORED`, never a pass.

## Limits

- W2 uses the old commit `f2b41a9`. Its score uses the lint rules of that commit, not the current rules.
- W1 gets its ESLint layer rules back with this design. That removes the reason it did not run.
- A diff larger than the input limit is `NOT SCORED`.

## If Yash does not want this

Accept the gap: an eval scores behavior and file layout only. The pull request CI stays the only static gate for real work.
