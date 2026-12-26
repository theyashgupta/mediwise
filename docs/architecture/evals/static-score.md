# Static score for agent evals

Status: built, not yet run on GitHub.

## Problem

Lint, typecheck and the format check run only in GitHub CI. The session runner does not send eval output to CI. Thus the runner marks each static check `NOT SCORED`, and a result with a lint error can pass.

## Use

After the workflow reaches `main`, create or update the branch from the latest `origin/main`.

```sh
git fetch origin main
git push origin origin/main:refs/heads/eval-static
```

Use a folder with the saved `.diff` and `.json` files from `scripts/eval-pattern.mjs`. Use only made-up data.

```sh
node scripts/eval-static.mjs <folder>
```

If you omit the folder, the runner uses `EVAL_OUT` or the `mediwise-eval-out` folder in the system temporary directory.
Replay output goes in the `replay` subfolder. To score a replay, pass that subfolder to the runner.
It stops if the workflow or path check on the branch differs from `HEAD`.

## Design

Send each saved diff to one manual workflow, and read the result of each step.

1. Only `workflow_dispatch` starts `.github/workflows/eval-static.yml`.
2. Inputs: `id` (for example `E2-5@tag`), `base` (a commit sha that is on GitHub) and `diff` (the `.diff` file, gzip then base64).
3. `run-name` holds `id` and `base`, so the runner can find each run.
4. The job checks out `base` with `fetch-depth: 0`, because the deadcode check needs `origin/main`.
5. It applies the diff with `git apply --index --allow-empty`, then does the path check below.
6. It installs with `pnpm install --frozen-lockfile --ignore-scripts`.
7. It builds with `pnpm exec turbo run build --filter @mediwise/web^... --filter '!@mediwise/api'` and then `pnpm --filter @mediwise/web exec vite build`. This writes `routeTree.gen.ts`, which an eval session cannot write. The web reads API types directly from source. Skipping the API build lets typecheck score API type errors as `FAIL`. A type error in `packages/shared` fails the build. With valid controls, this gives the diff a static score of `FAIL`.
8. It runs `pnpm lint`, `pnpm typecheck`, `pnpm exec prettier --check .`, `pnpm deadcode` and `pnpm comment:ratchet`. Each is one step with `if: ${{ !cancelled() && steps.build.outcome == 'success' }}`.
9. A new script dispatches one run for each diff. It then reads the list of runs at most once in 2 minutes, and the steps of each finished run once.

No run needs a push or a pull request. One fixed branch is necessary (see Safety). The inputs of a dispatch can hold 65,535 characters. The E1 and E2 diffs of MEDI-239 are less than 4,000 characters each after gzip and base64.

## Safety

The diff is code that a model wrote, and the repository is public, so its runs and logs are public.

The build can execute a file of the diff, because some build tools load files from source folders. Thus safety does not depend on a path list.

- Dispatch each run with `--ref eval-static`. A cache that a run writes there is not visible to `main`, so it cannot reach the deploy workflow.
- The job has `if: github.ref == 'refs/heads/eval-static'`, so a dispatch without the flag runs nothing on `main`.
- The job has `permissions: contents: read` and no secret. The checkout sets `persist-credentials: false`.
- The job restores and saves no cache, so set `package-manager-cache: false`. One run cannot change the next one.
- The job reads `diff` from an environment variable, never from a `${{ }}` expression inside a script.
- The eval sessions use made-up data only.

## Path check

The path check keeps a diff from changing a check. A rejected diff is a FAIL. The list is not proven complete.

- Read the paths with `git diff --cached --raw --no-renames -z`. Permit only `apps/api/src/`, `apps/web/src/` and `packages/shared/src/`.
- Reject symlinks, submodules and paths with any segment that starts with a dot. Reject a `package.json`, a `package.yaml` and a `prettier.config.*` file, because Prettier loads them.
- Reject `apps/web/src/config/site-files.*` and `*__virtual.*` under `apps/web/src/routes/`. The build executes these files.
- Tailwind can import files with any extension. Reject `@plugin` and `@config` at the start of an added line or after `{`, `}`, `;` or `*/`. Ignore whitespace before the directive. No space is necessary after the name. For example, reject `@plugin/**/"x";`. Permit mentions elsewhere in text, strings and JSDoc. Permit longer names such as `@plugins` and `@configuration`.
- Reject a net increase in suppression directives per `.ts` or `.tsx` file, except in `.test.ts` and `.test.tsx` files. Count `@ts-expect-error`, `@ts-ignore`, `@ts-nocheck`, `prettier-ignore`, all `eslint-disable` variants and `/* eslint ... */` configuration comments. Also count the Knip tags `@public`, `@beta`, `@alias` and `@internal`. These directives can hide errors or unused exports. A directive moved to another file counts as new in that file.

## Score

- Run one empty diff for each `base`. The apply, path check, install and build steps must pass on this control.
- Run one must-fail control with a known lint error. Lint must fail on this control. If either control is invalid, the score is `NOT SCORED`.
- The runner gives each diff one static score. It leaves the individual test and file keys unchanged.
- A rejected path after a successful apply fails the diff.
- If apply, the path check and install pass, a build failure fails the diff.
- Otherwise, if any of these four steps did not pass, the score is `NOT SCORED`.
- Compare lint, typecheck, format and deadcode with the empty control. A check that passes on the control and fails on the diff gives `FAIL`.
- For a `PASS`, these four checks must pass on the diff. All five checks must pass on the empty control.
- On the diff, `comment-ratchet` can pass or fail. The step cannot distinguish an increase in comment lines from a decrease. The runner treats both changes the same. It reports the failure in the log, for example `E1-1 PASS comment-ratchet`.
- If the diff has no `FAIL`, a failed check on the empty control gives `NOT SCORED`. A missing, cancelled or skipped check on either run also gives `NOT SCORED` in this case. This includes `comment-ratchet`.
- A failed test result or static score fails the diff. Both must pass for a pass.
- Any `NOT SCORED` diff leaves its eval `NOT SCORED`. Otherwise the usual pass threshold applies.

## Web evals

W1 runs again because the static score includes its ESLint layer rules. W2 stays because it tests the fix of a real defect. Only `f2b41a9` still has that defect. Its score says nothing about the current web rules.

## Limits

A missing JSON file or a payload above 65,000 characters leaves the diff `NOT SCORED`. The runner skips dispatch for that diff.
It waits up to 45 polls for runs to finish.
