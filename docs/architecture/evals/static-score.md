# Static score for agent evals

Status: design, needs Yash's word. Nothing on this page is built.

## Problem

Lint, typecheck and the format check run only in GitHub CI. The eval output never goes to CI. Thus the runner marks each static check `NOT SCORED`, and a result with a lint error can pass.

## Design

Send each saved diff to one manual workflow, and read the result of each step.

1. Add `.github/workflows/eval-static.yml` on `main`, with only the `workflow_dispatch` trigger.
2. Inputs: `id` (for example `E2-5`), `base` (a commit sha that is on GitHub) and `diff` (the `.diff` file, gzip then base64).
3. `run-name` holds `id` and `base`, so the runner can find each run.
4. The job checks out `base` with `fetch-depth: 0`, because the deadcode check needs `origin/main`.
5. It applies the diff with `git apply --index --allow-empty`, then does the path check below.
6. It installs with `pnpm install --frozen-lockfile --ignore-scripts`.
7. It builds with `pnpm exec turbo run build --filter @mediwise/web^...` and then `pnpm --filter @mediwise/web exec vite build`. This writes `routeTree.gen.ts`, which an eval session cannot write.
8. It runs `pnpm lint`, `pnpm typecheck`, `pnpm exec prettier --check .`, `pnpm deadcode` and `pnpm comment:ratchet`. Each is one step with `if: ${{ !cancelled() && steps.build.outcome == 'success' }}`.
9. A new script dispatches one run for each diff. It then reads the list of runs at most once in 2 minutes, and the steps of each finished run once.

No run needs a push or a pull request. One fixed branch is necessary (see Safety). The inputs of a dispatch can hold 65,535 characters. The E1 and E2 diffs of MEDI-239 are less than 4,000 characters each after gzip and base64.

## Safety

The diff is code that a model wrote, and the repository is public, so its runs and logs are public.

The build can execute a file of the diff, because some build tools load files from source folders. Thus safety does not depend on a path list.

- Dispatch each run with `--ref eval-static`. Yash pushes this branch one time, from `main`. A cache that a run writes there is not visible to `main`, so it cannot reach the deploy workflow.
- The job has `if: github.ref == 'refs/heads/eval-static'`, so a dispatch without the flag runs nothing on `main`.
- The job has `permissions: contents: read` and no secret. The checkout sets `persist-credentials: false`.
- The job restores and saves no cache, so set `package-manager-cache: false`. One run cannot change the next one.
- The job reads `diff` from an environment variable, never from a `${{ }}` expression inside a script.
- The eval sessions use made-up data only.

## Path check

The path check keeps a diff from changing a check. A rejected diff is a FAIL. The list is not proven complete.

- Read the paths with `git diff --cached --name-only --no-renames`. Permit only `apps/api/src/`, `apps/web/src/` and `packages/shared/src/`.
- Reject a dot file, a `package.json`, a `package.yaml` and a `prettier.config.*` file, because Prettier loads them.
- Reject a file that the build executes: `apps/web/src/config/site-files.*`, `*__virtual.*` under `apps/web/src/routes/`, and a CSS file that adds `@plugin` or `@config`.

## Score

- Run one control for each `base` with an empty diff. A step that fails on the control is `NOT SCORED` for that base.
- Run one must-fail control with a known lint error. If it passes, the score is not valid.
- The steps replace `NOT SCORED` in these keys: `lint`, `web` and `gates` (E1, E2), and `lint`, `typecheck` and `format` (W1, W2). Each key keeps its vitest and file checks.
- A result passes only when its test score and its static score pass. A failed apply, install or build, and a missing, cancelled or skipped step, are `NOT SCORED`, never a pass.

## Limits

- W2 uses the old commit `f2b41a9`. Its score uses the lint rules of that commit, not the current rules.
- W1 gets its ESLint layer rules back with this design. That removes the reason it did not run.
- A diff larger than the input limit is `NOT SCORED`.

## If Yash does not want this

Accept the gap: an eval scores behavior and file layout only. The pull request CI stays the only static gate for real work.
