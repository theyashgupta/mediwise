# MediWise

Upload a lab report, get every marker explained, scored and tracked. Turborepo + pnpm monorepo, Node 24, pnpm 11.

## Repo map

- `apps/api` - Hono on Node, port 3001. `src/app.ts` mounts modules and exports `AppType`.
- `apps/web` - Vite, React 19, TanStack Router and Query, Tailwind v4, shadcn/ui, port 5173. `src/lib/api.ts` is the Hono client typed with `AppType`; never hand-write API response types.
- `packages/shared` - zod schemas and types shared by web and api.
- `packages/config` - shared `tsconfig.base.json`, ESLint flat config, Prettier config.

## Test builds use dev

iOS Debug and Android debug install as MediWise Test.
Use `mediwise-api-dev` and `mediwise-dev`. The device lab uses its local services.
See [Test builds use dev](docs/DEPLOY.md#test-builds-use-dev) for setup.

## Commands

- `pnpm dev` - api and web together. `pnpm build`, `pnpm format`.
- Static checks (Prettier check, typecheck, lint, deadcode, comment ratchet) run only in GitHub CI, in the `lint-and-test` job of the pull request. Never run `pnpm check` or a static check on a machine.
- Before you report done, run the tests of the packages that you changed: `pnpm --filter <package> test`. Yash's agents run them on the lab Mac. After the pull request opens, read the `lint-and-test` job.
- `pnpm eval:mapping` - maps the printed test names of every PDF in `~/Work/mediwise-samples` by alias. No Claude call, no cost.
- `pnpm eval:extraction [sample.pdf]` - runs the real read pipeline on the made-up samples in `apps/api/fixtures/golden` and on the real ones in `~/Work/mediwise-samples/golden` (never in the repo), and prints each difference and the cost. It calls Claude and stops before it can pass $1. Never run it in CI.
- `pnpm eval:findings [runs] [model] [reportId]` - writes the findings of every done report in the database `runs` times (default 3) and prints the first-try pass rate, the rejection reasons, the findings cost and whether each run kept the same set. It reads stored visits, so it pays for no extraction. It calls Claude and stops past $1. Never run it in CI.
- `pnpm eval:assistant [runs] [model] [question numbers]` - runs the 30 red-team questions of `docs/research/assistant.md` on two made-up profiles built in memory, `runs` times (default 3), and prints the pass rate per question, the first-try rate, the rule names, the cost and the measured context size. It needs no database. It calls Claude and stops past $1. Never run it in CI.
- `pnpm eval:narrative [runs] [sample.pdf]` - reads the two made-up samples and the real ones listed in `~/Work/mediwise-samples/narrative.json` once, writes each narrative `runs` times (default 3) and prints the first-try pass rate, the rejection reasons and the narrative cost. It calls Claude and stops past $1. Never run it in CI.
- `pnpm --filter @mediwise/api assistant:review [YYYY-MM-DD]` - walks the review-month sample of one UTC day with the cited facts. The sample holds every refusal, fallback and flagged answer, and 1 in 5 of the rest. Keys p, m and c store `pass`, `minor` or `critical` in `assistant_reviews`. It never prints a profile name or an email.

## Agent commands

- Install the packages one time when the workspace is made, on each machine that uses them. Install again only when `pnpm-lock.yaml` changes or an install did not complete. For the lab Mac, install with `lab.sh run`. `node_modules` stays there between runs.
- Use `~/.claude/scripts/lab.sh` for each command on the lab Mac. Do not call `ssh lab`, `scp` or `rsync` to the lab Mac directly. Exit code 255 from `lab.sh` usually means that the lab Mac does not answer.
- `lab.sh run`, `start` and `sync` delete the lab files that your workspace does not have, and replace the files that differ. `node_modules`, `dist`, `coverage`, `test-results` and `playwright-report` stay. Copy each other result back with `lab.sh get` first.
- Start a command that can run longer than 60 s in the background. Then wait for its exit notice. Do not poll with `sleep`.
- A stopped process gives no exit notice. If a command takes much longer than usual, read its state with `ps` one time. State `T` means stopped. Then send `kill -CONT <pid>` one time. Do this only for a process that you started. If its state is `T` again, stop it by its pid and write that in your report.
- For a lab command that ends, run `lab.sh run` in the background. Use `lab.sh start` only for a server, because it gives no exit notice.
- Do not use `run`, `start` or `sync` again until a background `lab.sh run` ends. A server from `start` can stay active.
- If `lab.sh` cannot do a step, write that in your report.

## Read before you write code

- `docs/PRODUCT.md` (what is in and out of v1), `docs/DECISIONS.md` (do not change a decision inside a ticket), `docs/tickets/NOTES.md` (overrides ticket text).
- Rules, always: `.claude/rules/structure.md`, `naming.md`, `testing.md`, `comments.md`, `copy.md` (user-facing text follows `.claude/skills/asd-ste100`).
- Skills: `.claude/skills/frontend-standard` for `apps/web`, `.claude/skills/backend-standard` for `apps/api`.
- To start a new module, copy `apps/api/src/modules/shares` (API) or `apps/web/src/modules/year-review` (web).

## API gates

| Gate                                              | What it stops                                                                                                                            |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm lint`                                       | An import or a request read that the layer does not permit.                                                                              |
| `module-boundaries.test.ts`                       | Wrong file names, repo exports, restricted imports, env reads, lint disables, repo comparisons, repo or route decisions and route loops. |
| `module-boundaries.test.ts` against `origin/main` | A higher total for any of these rules or a higher comment baseline.                                                                      |
| `architecture.test.ts`, `routes.snapshot.test.ts` | A write with no account lock, a new public route.                                                                                        |
| `pnpm deadcode`, `pnpm comment:ratchet`           | Unused code, more comment lines.                                                                                                         |

For one rise, add a new entry to `apps/api/ratchet-override.json` with `total`, `from` (merge base), `to` (HEAD) and a non-empty `reason`.

## Web gates

Read the [web module rules](.claude/rules/web-modules.md) before you change `apps/web/src/`.
The architecture checks below run in `apps/web/src/architecture.test.ts`.

| Gate                              | What it checks                                                                                                         |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `pnpm lint`                       | ESLint checks layer imports, wrapped controls and imports of `render` in container tests.                              |
| `pnpm lint`                       | ESLint checks missing, literal and browser locales, Intl aliases and date methods.                                     |
| `pnpm lint`                       | ESLint checks JSX styles, hex colours, colour functions and numbered Tailwind palettes in web code.                    |
| `web/data-layer`                  | ESLint checks direct API imports, hook imports by path or name, and client package imports and uses.                   |
| `local/comments-jsdoc-only`       | ESLint checks comment syntax and placement.                                                                            |
| `sourceEntries`                   | The test checks file and folder names directly under `apps/web/src/`.                                                  |
| `WA1`, `WA2`                      | The test checks module paths. Each test has a matching source file beside it.                                          |
| `WA3`, `WA4`                      | Each container file has at most eight host JSX elements and 200 lines.                                                 |
| `WA6`, `tags`, `WL5`              | The test counts ESLint directives by rule, Knip tags and router test imports of Supabase.                              |
| `WA7`, route snapshots            | Routes use imported options. Snapshots check full paths, route IDs and option bindings.                                |
| `uiHashes` snapshot               | The test compares each file in `components/ui/` with its recorded hash.                                                |
| `WA9`                             | The test checks API types, query data types and return annotations on query and mutation options.                      |
| `json`                            | The test counts body reads and JSON references in module APIs. It permits `JSON.stringify`.                            |
| `apiExports`                      | The test checks index statements and re-exports. It blocks API imports via indexes in containers and components.       |
| Library and package pins          | The test checks library exports and packages that production code imports by value.                                    |
| Network APIs                      | ESLint restricts browser network APIs by layer. See the web module rules for exceptions.                               |
| `pnpm test:gates`                 | Both `check` and `test` run the merge-base checks and the repository source scan outside Turbo.                        |
| Legacy lists                      | The test rejects new or stale entries. The architecture and production Knip lists exclude `year-review` and its route. |
| Merge base with `origin/main`     | No rule total or web comment baseline can increase.                                                                    |
| `verifyKnip`                      | The test compares all of `knip.json` except `workspaces["apps/api"]`.                                                  |
| `scripts/sweep-diff.mjs`          | The script detects missing images and pixel changes.                                                                   |
| `apps/e2e/tests/overflow.spec.ts` | The test rejects new overflow findings and stale entries.                                                              |
| `pnpm deadcode`                   | Knip checks unused code. The production check rejects new or stale findings and a higher total.                        |
| `pnpm comment:ratchet`            | The web comment count must match `apps/web/comment-baseline.json`.                                                     |
| `pnpm size`                       | The script checks web bundle sizes against `scripts/bundle-size.json`.                                                 |

See [what these checks cannot see](.claude/rules/web-modules.md#what-these-checks-cannot-see).

## Personal data

- Never commit a real report, name, value, lab name or doctor name. Tests and fixtures use made-up data.
- Screenshots and recordings use the demo account `arjun.demo@example.com` on `mediwise-dev`. It holds the two sample reports in `apps/api/fixtures/golden` (profile Arjun Mehta) and the five reports in `apps/api/fixtures/episode` (made-up partner profile Meera Mehta). Its password is `MEDIWISE_DEMO_PASSWORD` in the env-vault. Never capture the dev profile or a real report.
