# Backend re-architecture plan (`apps/api`)

Card: MEDI-225. Status: design. Scope: `apps/api` only. The web plan is a later card (see "Carry-over to `apps/web`").
Method: the Dispatch method (LOCAL-284 deletion, LOCAL-285 module shape, LOCAL-286 guidance levels). Rule of that method: prefer a gate over advice.

All numbers come from `HEAD` `c37436d` on 2026-12-24. Paths are relative to `apps/api/src` unless they start with `apps/`, `docs/`, `.claude/` or `scripts/`.

## 1. The delusional block

**Tame ceiling.** The tame ask is "delete the 35 unused exports and fix the comments that break the rule". That gives about 300 lines and 3 files (16,934 source lines in total). It leaves every convention that is prose only as prose only.

**Target (radical subtraction plus total systematization):**

- Remove **3,000 lines** from `apps/api/src` non-test code: 16,934 to 13,934 or fewer (minus 18%).
- Remove **15 files net**: 158 to 143 or fewer. The named work today deletes 3 files and adds 3 (`db/fragments.ts`, `config/constants.ts`, `jobs/jobs.repo.ts`), so it is net 0. The 15 must come from phase 4, or the card records the ceiling.
- Comment density from **13.0 to 6.0** comment lines per 100 code lines, or lower.
- **0** unused files, exports and dependencies, held by a gate.
- **0** conventions held by prose only. Each layer rule is a lint rule or an architecture test, or the plan names why it cannot be.

**Hard invariant.** Behaviour does not change:

- The route list stays the same: same methods, paths and auth order.
- `AppType` stays the same, so `apps/web` typechecks with no change.
- Every response body, status code, stored row and Claude prompt stays the same.
- No database schema change and no migration.
- No test is deleted to make a change pass. A test changes only when the code it tests moves, and then only its import path changes.

**Proof bar.** For each pull request:

- The tests of the changed packages pass on the lab Mac. Static checks run only in CI. The `check` and `e2e` jobs pass: coverage with the db tests, then the Playwright suite.
- Comment-only commits: the built JavaScript is byte-identical (see section 5.3).
- Move-only commits: `git diff -M` shows renames and import edits only.
- The route surface snapshot test (new, section 4.4) passes with no change.
- The line count comes from one command:

```sh
find apps/api/src -name '*.ts' ! -name '*.test.ts' | xargs wc -l | tail -1
find apps/api/src -name '*.ts' ! -name '*.test.ts' | wc -l
```

**Honest floor.** The audit proves only about 200 lines and 3 files today (table below). The named stretch is about 1,420 lines. **About 1,580 lines of the 3,000 have no named source today.** They must come from phase 4 work that the audit did not measure. If a phase cannot reach its share, the card stops and records the measured ceiling with the tool output (knip, jscpd, coverage, comment ratchet). It never deletes a test, a flag or a feature to reach the number.

| Source | Proven floor (lines) | Stretch (lines) | Proof |
|---|---|---|---|
| Unused exports and re-exports (35) | 11 lines, 24 `export` keywords | 11 | knip plus a grep over the whole repo |
| Byte-identical duplicates | about 45, 3 files | 45 | side-by-side compare (section 2.3) |
| Comments: rule breaches (proven), density down to 6.0 per 100 (stretch) | about 145 | about 1,000 | comment audit script, identical build output, comment ratchet |
| Dead branches in eval code proven by type | 2 | 2 | `no-unnecessary-condition` |
| Claude call, validate and retry loops (8) | 0 | about 80 | tests of each caller |
| Ownership queries, validators, hash, date helpers | 0 | about 85 | tests plus route snapshot |
| The 6 longest functions (1,090 lines) | 0 | about 200 | tests plus coverage of each function |
| **Total** | **about 200** | **about 1,420** | |
| **No named source today** | | **about 1,580** | |

## 2. Audit

### 2.1 Size

| Folder | Files | Lines |
|---|---|---|
| `modules` (24 modules) | 108 | 12,042 |
| `eval` | 13 | 2,376 |
| `db` | 15 | 1,259 |
| `lib` | 9 | 529 |
| `middleware` | 3 | 237 |
| `jobs` | 3 | 196 |
| `app.ts`, `index.ts` | 2 | 108 |
| `config` | 1 | 99 |
| `common` | 4 | 88 |
| **Total source** | **158** | **16,934** |
| Tests (`*.test.ts`) | 91 | 17,164 |

Largest modules: `assistant` 2,412 lines (10 files), `reports` 2,332 (7), `episodes` 642, `trends` 614, `profiles` 577, `dashboard` 561.

10 largest files: `modules/reports/process-report.service.ts` 728, `modules/assistant/assistant.context.ts` 725, `modules/reports/reports.service.ts` 714, `modules/reports/reports.repo.ts` 704, `db/schema.ts` 565, `modules/assistant/assistant.repo.ts` 523, `modules/assistant/assistant.service.ts` 480, `eval/medgemma-results.ts` 445, `modules/assistant/assistant.validator.ts` 431, `eval/eval-medgemma.ts` 423.

10 longest functions: `render` 357 (`modules/assistant/assistant.context.ts:293`), `findSnapshot` 173 (`modules/assistant/assistant.repo.ts:41`), `readReportFiles` 161 (`modules/reports/process-report.service.ts:549`), `checkSentence` 148 (`modules/assistant/assistant.validator.ts:216`), `readReport` 139 (`modules/reports/process-report.service.ts:327`), `buildReportDetail` 112 (`modules/reports/reports.service.ts:403`), `narrative` 99 (`eval/eval-medgemma.ts:255`), `workupProfile` 93 (`eval/assistant-red-team.ts:178`), `openaiCall` 90 (`eval/openai-client.ts:127`), `resultTables` 88 (`eval/medgemma-results.ts:329`).

### 2.2 Pattern drift

Routes are already thin. The drift is below the routes.

| Kind | Count | Where |
|---|---|---|
| Route handlers | 57 | 15 routes files |
| Handlers over 8 lines | 1 | `modules/trends/trends.routes.ts` (9 lines, argument layout only) |
| Handlers that call 2 or more services | 0 | |
| Route reads input without `validate()` | 1 | `modules/shares/shares.routes.ts:37` `c.req.param("token")` |
| Other direct reads (allowed) | 2 | `payments.routes.ts:22` raw body for the webhook signature, `me.routes.ts:26` `User-Agent` |
| Admin check written twice | 2 | `modules/spend/spend.routes.ts:8`, `modules/admin/admin.routes.ts:11` |
| Services that import `drizzle-orm` or `db/client` | 0 | |
| Services that import `hono` | 0 | `extraction.service.ts:11` reads the Hono context through `lib/claude-user.ts:2` |
| Repos with domain rules | 4 places | `credits.repo.ts:74-76` and `:104` (debit and refund rules), `episodes.repo.ts:167-176` (start date), `reports.repo.ts:386` |
| Repos that run a rule callback from the service | 3 | `credits.repo.ts:149`, `assistant.repo.ts:273`, `reports.repo.ts:608` (this is the correct form) |
| Module `index.ts` that exports repo functions | 4 | `credits`, `findings`, `reports`, `storage-deletions` |
| Repos that import another module | 6 | `assistant`, `reports`, `payments`, `dashboard`, `trends`, `episodes` repos |
| Drizzle outside `*.repo.ts` and `db/` | 3 | `jobs/worker.ts`, `eval/eval-findings.ts`, `eval/review-assistant.ts` |
| Cycles between modules | 0 | |
| Imports into another module's internal file | 0 in `modules/`, 2 in `eval/` | `eval/eval-mapping.ts:8`, `eval/eval-medgemma.ts:19` |
| Routes before `auth` | 3 | `/health`, `POST /payments/webhook` (signature), `GET /share/:token` (rate limit) |

The account lock is not drift. `lockActiveAccount` (`db/deleted-accounts.ts:26`) takes a Postgres advisory lock in the repo transaction. It must stay in the repo.

### 2.3 Duplication and dead code

- Unused files: **0** (knip). Unused dependencies: **0**.
- Unused exports: **35**. A grep over `apps/web`, `apps/e2e`, `packages` and `scripts` finds no importer for any of them. The 2 hits outside the API (`PaymentPack`, `YearReview`) are web types with the same name.
- Test-only exports: 37. Production code in the same file uses each one, so they stay.
- jscpd clones: 11 in source (88 lines, 0.52%), 13 in tests (131 lines, 0.9%).
- Byte-identical helpers: `doneReportsOf` 2, `preference` 2, `toRange` 2, `diagnosisWords` 2, `visitDate` 4, `isSelfOf` 2, `dayMs` 4, `z.object({ id: z.uuid() })` 10.
- Not identical, so not in the deletion card: `plural` (2 signatures), `reportDate` (only `dashboard.repo.ts:7` converts to UTC), range text (4 wordings), the 8 Claude retry loops (the narrative loop fixes single sentences).
- Tests that test nothing: **0** without an assertion, **0** skipped. 4 tests assert only a mock call, and each checks a side effect that is the behaviour.
- Flags that never change: **none can go**. `PAYMENTS_ENABLED` is off in production but store billing is next. The assistant flags are live features. `CLAUDE_HARD_STOP` is a kill switch. `CLAUDE_STUB` and `CASHFREE_STUB` serve the e2e suite.
- Dead branches: 2 proven by type, both in eval code (`eval/assistant-red-team.ts:52`, `:185`). Coverage was not run in this card. Section 5.1 runs it.

### 2.4 Comments

- 408 comment blocks, 1,835 comment lines, 14,068 code lines: density **13.0** per 100 code lines. Dispatch is at 3.63 after LOCAL-283.
- `//` prose comments: **0**.
- JSDoc on a plain constant: 9 blocks, 40 lines (`config/env.ts:91`, `db/client.ts:6`, `lib/supabase.ts:4`, `lib/anthropic.ts:10`, `lib/claude-user.ts:8`, `modules/reports/reports.repo.ts:94`, `:104`, `modules/trends/trends.repo.ts:17`, `modules/profiles/profiles.repo.ts:29`).
- `@remarks` over 3 sentences: 7. Summaries with 2 sentences: 9. Summaries that wrap: 6.
- Blocks that restate the code: about 102 (sample of 60 blocks, 14 restate, 95% interval 58 to 147).
- 258 blocks use `@remarks`. The required layout makes each one at least 6 lines.
- Lint has no comment rule today.

### 2.5 What agents got wrong

Only 7 of the 28 merged pull requests touch `apps/api` (#55, #53, #45, #42, #41, #38, #20). None has review comments. The defects come from follow-up commits, the "known limits" text and 31 `fix` commits (of 153 in `apps/api`).

| Defect kind | Count | Lowest level that stops it |
|---|---|---|
| Write without the account lock | 6+ paths in #55, 3 older | Architecture test (section 4.2, rule A5) |
| Claude output guard, gate, prompt | 9 commits | Evals and tests (no static rule) |
| Wrong query or calculation (for example retention age from the wrong date, #53) | 8 commits | Tests (no static rule) |
| One rule written in two places | 4 commits | jscpd report, review |
| Health data or secrets in logs | 3 commits | Rule file, logger test |
| External call with no timeout | 2 (#55 fixed, #53 storage still open) | Fix in `lib/supabase.ts` (separate ticket, it changes behaviour) |
| Error swallowed with no log | 1 | Candidate lint selector, not verified |
| Missing grant on a new table | 1 | Candidate architecture test beside `db/schema.test.ts` |
| Invisible characters in source | 1 | Lint in CI (`pnpm check`) |

About 21 of the 31 fix commits are in kinds that no static rule can stop. Tests and evals hold those.

### 2.6 What `pnpm check` proves

`pnpm check` is `turbo run typecheck lint test`. For `apps/api` it proves:

- `tsc --noEmit` passes.
- ESLint passes: module zones, routes import no `drizzle-orm` or repo, services import no `hono`, `no-console`, named exports.
- The unit tests pass (`*.db.test.ts` is excluded).

It does not prove:

- The db tests. Only the CI `e2e` job runs them, inside `pnpm coverage`.
- The coverage thresholds (75, 72, 75, 76). CI only.
- The e2e suite. CI only.
- Unused code. No gate.
- Comment rules. No gate.
- The route surface. No test.
- Repo purity, the account lock, `index.ts` exports, Drizzle in `jobs/`. Prose only.

Other facts:

- `main` requires signed commits and the status check `check` (read on 2026-12-26). It does not require `e2e`, so a red `e2e` job can merge.
- Husky runs `commit-msg` only. No pre-commit hook.
- Dispatch card sessions do not run repo Claude hooks (board key `repoHooks` is off). Git hooks and CI do run.

## 3. Target module shape

### 3.1 Options

**Option A (pick): keep the Hono shape and tighten it.**

```
modules/<feature>/
  <feature>.routes.ts     Hono, inline handlers, validate(), one service call per handler
  <feature>.service.ts    rules, AppError, no Hono, no Drizzle
  <feature>.<part>.ts     service helpers (prompt, validator, copy, context), same rules as service
  <feature>.repo.ts       Drizzle and the account lock, no rules, no AppError
  <feature>.schemas.ts    zod for this module only
  index.ts                routes and service functions, never repo functions
```

- Cost: about 10 small pull requests. 14 of the 24 modules need no change.
- Keeps the DECISIONS row "Structure" and the `AppType` chain.
- Gain: the gates in section 4 hold the shape. The shape itself was already right.

**Option B: the Dispatch shape.** `<feature>.controller.ts`, `data/` (repository, schema), `dto/` (request, response), `utils/`.

- Cost: about 108 file moves and every import path. It changes the DECISIONS row "Structure".
- Gain: the same rule files as Dispatch. For Hono, the "controller" is still the routes file with inline handlers, so the main gain is folder names.

**Decision taken: Option A**, because 1 of 57 handlers drifts and the drift sits in 4 repos and 4 index files, not in the shape. To change it, tell the orchestrator.

### 3.2 What goes in each layer

| Layer | Goes here | Does not go here |
|---|---|---|
| `routes` | path, `validate()`, `c.req.valid()`, one service call, `c.json(data, status)`, headers | rules, loops on data, `drizzle-orm`, `db/`, a repo, `c.req.param()`, `c.req.json()`, `c.req.query()` |
| `service` and `<part>` | rules, `AppError`, calls to repos of this module, calls to other modules through `index.ts`, Claude through `callTool` | `hono`, `drizzle-orm`, `db/client.js`, SQL |
| `repo` | Drizzle queries, owner filter in the query, `db.transaction`, `lockActiveAccount`, row encrypt and decrypt, a rule callback that the service passes in | `AppError`, a service, `lib/anthropic.js`, `lib/storage.js`, a rule written inline |
| `schemas` | zod for params, query and body of this module | shared schemas (they go to `packages/shared`), the `{ id: uuid }` param (it goes to `common/validate.ts`) |
| `index.ts` | the routes instance, service functions, types | any export from a `*.repo.js` file |
| `jobs/` | parse the payload, call services | `drizzle-orm`, `db/` |

### 3.3 Folder tree, today and after

Today (`apps/api/src`):

```
app.ts  index.ts
common/       errors.ts locale.ts problem.ts validate.ts
config/       env.ts
db/           client.ts schema.ts deleted-accounts.ts user-keys.ts encrypted-columns.ts
              seed.ts seed-history.ts dense-history.ts claim-dev-data.ts grant-credits.ts
              reread-reports.ts backfill-report-titles.ts encrypt-backfill.ts rewrap-keys.ts
              count-orphan-files.ts migrations/
eval/         13 files (eval scripts, MedGemma, red team)
jobs/         worker.ts budget.ts process-report.job.ts
lib/          9 files (anthropic, anthropic-stub, claude-user, crypto, pdf-pages, storage, supabase, ...)
middleware/   auth.ts logger.ts rate-limit.ts
modules/      24 modules
  credits/    credits.service.ts credits.repo.ts index.ts        index exports repo functions
  findings/   findings.service.ts findings.repo.ts index.ts      index exports repo functions
  profiles/   profiles.routes.ts .service.ts .repo.ts .schemas.ts (3 lines) index.ts
  reports/    reports.routes.ts .service.ts .repo.ts .schemas.ts .title.ts
              process-report.service.ts index.ts                 index exports repo functions
  shares/     shares.routes.ts (c.req.param) .service.ts .repo.ts .schemas.ts index.ts
  spend/      spend.routes.ts .service.ts .repo.ts claude-cost.ts index.ts
  suggestions/ suggestions.routes.ts .service.ts .schemas.ts (3 lines) index.ts
  year-review/ year-review.routes.ts .service.ts .repo.ts .schemas.ts (3 lines) index.ts
  ...
```

After:

```
app.ts  index.ts
architecture.test.ts          new: layout, layer, lock, index and public-route rules
routes.snapshot.test.ts       new: method and path of every route
common/       errors.ts locale.ts problem.ts validate.ts (+ idParamsSchema)
config/       env.ts constants.ts (dayMs)
db/           client.ts schema.ts fragments.ts (shared SQL: visitDate, doneReportsOf, isSelfOf,
              report columns) deleted-accounts.ts user-keys.ts encrypted-columns.ts
              operator scripts (unchanged) migrations/
eval/         unchanged, now listed in structure.md
jobs/         worker.ts jobs.repo.ts (claim and update queries) budget.ts process-report.job.ts
lib/          unchanged
middleware/   unchanged
modules/      24 modules
  credits/    index exports services only, debit and refund rules in the service
  findings/   index exports services only
  profiles/   profiles.schemas.ts deleted
  reports/    index exports services only, shared SQL in db/fragments.ts
  shares/     validate("param") on /:token
  spend/      spend.cost.ts (renamed from claude-cost.ts)
  suggestions/ suggestions.schemas.ts deleted
  year-review/ year-review.schemas.ts deleted
```

## 4. Enforcement ladder

Order: a lint rule when the rule holds today with 0 hits. An architecture test when the rule needs a legacy list. The legacy list only shrinks: the test fails on a new hit and on a stale entry. Rule files and the skill describe the gates. They hold nothing alone.

### 4.1 Lint rules (`apps/api/eslint.config.js`)

| ID | Convention, as written in the rule file | Rule | Hits today |
|---|---|---|---|
| L1 | A module imports another module only through its `index.ts`. | `import/no-restricted-paths` (exists) | 0 |
| L2 | A routes file imports no `drizzle-orm` and no repo. | `no-restricted-imports` (exists) | 0 |
| L3 | A module file that is not a routes file imports no `hono`. | extend the existing service rule to `src/modules/**/*.ts`, ignore `*.routes.ts` and tests | 0 |
| L4 | A module file that is not a repo imports no `drizzle-orm` and no `db/client.js`. | `no-restricted-imports` on `src/modules/**/*.ts`, ignore `*.repo.ts` and tests | 0 |
| L5 | A routes file reads input only through `c.req.valid()`. | `no-restricted-syntax`: `CallExpression[callee.object.property.name='req'][callee.property.name=/^(param\|json\|query)$/]` | 1 (`shares.routes.ts:37`). L5 lands in the `shares` pull request, with the fix, so `pnpm check` stays green. |
| L6 | A repo imports no `AppError`, no service, no `lib/anthropic.js`, no `lib/storage.js`. | `no-restricted-imports` on `*.repo.ts` | 0 |
| L7 | Only `modules/extraction/extraction.service.ts` imports `lib/anthropic.js`. | `no-restricted-imports` with a file override | 0 |
| L8 | Every comment is a JSDoc block. No JSDoc on a plain constant. | port the Dispatch rule `eslint-local/comments-jsdoc-only.js` | 0 prose, 9 constants (fixed in card 1) |

How to write L2 to L7 in flat config: a later block that sets `no-restricted-imports` replaces an earlier one for the same file. So write one composed block for each file kind, built from shared pattern lists:

- `*.routes.ts`: `drizzle-orm`, `db/client.js`, `*.repo.js`.
- Other module files (service and `<part>`): `hono`, `@hono/*`, `drizzle-orm`, `db/client.js`, `lib/anthropic.js`. Then one block for `extraction.service.ts` alone with the same list minus `lib/anthropic.js`.
- `*.repo.ts`: `hono`, `common/errors.js`, `*.service.js`, `lib/anthropic.js`, `lib/storage.js`.

L8 scope: JSDoc is allowed on a function, a method, a class, a zod schema and a `const` whose value is a function or a `new Hono()` chain. That keeps the auth-order note on `app` (`app.ts:38`) and the 3 other borderline blocks. It flags JSDoc on any other `const`.

Each new rule gets a red and a green case in `apps/api/eslint.config.test.js`, as the existing boundary test does.

### 4.2 Architecture test (`src/architecture.test.ts`, runs in `pnpm test`)

One file. It reads the source tree with `node:fs` and the TypeScript compiler API. Each rule has a legacy list with a reason for each entry.

| ID | Convention | Hits today (legacy list) |
|---|---|---|
| A1 | Each file in `modules/<m>/` is `index.ts`, `<name>.routes.ts`, `<name>.service.ts`, `<name>.repo.ts`, `<name>.schemas.ts`, or `<m>.<part>.ts`. | 1: `spend/claude-cost.ts` |
| A2 | A module `index.ts` exports nothing from a `*.repo.js` file. | 4: `credits`, `findings`, `reports`, `storage-deletions` |
| A3 | `src/jobs/` imports no `drizzle-orm` and no `db/`. | 1: `jobs/worker.ts` |
| A4 | Only `lib/` imports `lib/supabase.js`. | 1: `modules/credits/credits.service.ts:3` |
| A5 | Across API source files, each `.insert()` or raw `INSERT INTO` in a `sql` template requires `lockActiveAccount` or both `lockUserCredits` and `isAccountDeleted`, unless exempt. | 0 |
| A5b | Within each top-level declaration, `lockActiveAccount` or `lockUserCredits` must precede the first delete of profiles, episodes, reports or report files, or update of report files, unless exempt. | 0 |
| A6 | Only `/health`, `/payments/webhook` and `/share/:token` are mounted before `auth` in `app.ts`. | 0 |
| A7 | `process.env` is read only in `config/env.ts`. | 1: `eval/eval-medgemma.ts` |

All 13 audited cases are resolved. `insertGrant` and `saveReportResult` now lock the account and check for deletion. Detected and user-created links also take the account lock. The exemption map in `src/architecture.test.ts` records the reasons and also covers the dense history seeder. The A5 legacy list is empty.

### 4.3 Gate scripts and git hooks

| ID | Gate | Where it runs |
|---|---|---|
| G1 | `pnpm deadcode` runs knip on `apps/api` (config in section 5.1). | `pnpm check` (root script, after turbo) |
| G2 | `node scripts/comment-ratchet.mjs` fails when the comment line count in non-test `.ts` files under `apps/api/src` differs from the integer baseline in `apps/api/comment-baseline.json`. | `pnpm check` |
| G3 | Removed by MEDI-257. Static checks run in CI only. | `pnpm check` in CI |
| G4 | Required status checks on `main`: `check` is on, `e2e` is not. | GitHub (`e2e` waits for Yash, section 9) |

Claude Code hooks: none in this work. Card sessions do not run them while `repoHooks` is off, so CI is the gate that holds.

### 4.4 Rule file, skill, router

- New `.claude/rules/api-modules.md` with `paths: apps/api/src/modules/**`, in the Dispatch template: what it is, belongs here, does not belong here, conventions (each with its gate ID), exemplars (`modules/shares` after the pilot), "no pattern fits: stop and propose".
- `.claude/rules/structure.md` API part: keep the tree, add `eval/` and `db/fragments.ts`, link to `api-modules.md`.
- `.claude/skills/backend-standard/SKILL.md`: remove text that the gates now hold, keep the procedures (add a module, add a migration, add a job). Name `modules/shares` as the module to copy, because `health` has no repo.
- `CLAUDE.md`: one gate table of 5 lines.

## 5. Phase 1: the deletion pass (first build card)

The build card executes this section as written. Two pull requests. Neither changes behaviour.

### 5.1 Pull request 1: dead code gate, unused exports, identical duplicates

Title: `chore(api): add dead code gate and delete unused code`

Step 0. Set up and measure.

```sh
pnpm install --frozen-lockfile
find apps/api/src -name '*.ts' ! -name '*.test.ts' | xargs wc -l | tail -1   # expect 16934
```

Run coverage once on the lab Mac (`ssh lab`, rules in `capacitor/device-lab.md`), not on the 8 GB Mac. Put the list of files with uncovered lines in the pull request description. It is input for phase 4. Nothing is deleted on coverage alone in this card.

Step 1. Add the route surface snapshot test, `src/routes.snapshot.test.ts`. It maps `app.routes` to `METHOD path` lines in registration order, middleware entries included, and compares with an inline snapshot. Do not sort: the order is what shows which routes sit before `auth`. Commit it first. Every later commit must keep it green with no snapshot update.

Step 2. Add knip 5 as a root dev dependency, the root script `"deadcode": "knip --workspace apps/api"`, and change the root `check` script to `turbo run typecheck lint test --concurrency 2 && pnpm deadcode`. Knip runs from the root because `vitest` is a root dependency. Config `knip.json` at the root, tested on 2026-12-24:

```json
{
  "$schema": "https://unpkg.com/knip@5/schema.json",
  "workspaces": {
    "apps/api": {
      "entry": ["src/index.ts", "src/app.ts", "src/db/schema.ts", "src/**/*.test.ts", "vitest.*.ts", "eslint.config.test.js"],
      "project": ["src/**/*.ts"],
      "vitest": false
    }
  }
}
```

Why each part:

- `src/db/schema.ts` is an entry, because drizzle-kit reads its `pgEnum` exports.
- The vitest plugin is off, because it loads `vitest.db.config.ts`, which calls `supabase status` and fails with no local Supabase (CI `check` has none). Test files and vitest configs are plain entries instead.
- Knip reads the `tsx` file arguments of the `package.json` scripts as entries.

At `c37436d` this config reports exactly 32 items and exits 1: 15 unused exports and 17 unused exported types, all in the step 3 tables, and no unused file or dependency. The other 3 items of step 3 (`DeletionCounts`, `assistantReviewVerdicts`, `updateTable`) sit in entry files, which knip does not check. They have grep proof only. If knip lists anything else, stop and compare with step 3.

Step 3. Delete unused exports. Proof for each: knip lists it (or, for the 3 entry-file items, grep only), and `grep -rnw <name> apps packages scripts` finds no importer outside its own file. After this step the deadcode part of the CI `check` job passes.

Delete the whole line:

| File | Line | Symbol |
|---|---|---|
| `modules/assistant/index.ts` | 2, 18 | `AssistantContext`, `AnswerInput` |
| `modules/extraction/index.ts` | 6 | `MarkerMapping` |
| `modules/findings/index.ts` | 5 | `Finding` |
| `modules/narrative/index.ts` | 11, 13 | `HindiProblem`, `validateHindi` |
| `modules/studies/index.ts` | 6 | `toMeasurement` |
| `modules/credits/index.ts` | 4 | `lockUserCredits` |
| `eval/eval-medgemma.ts` | 38 | `updateTable` re-export |
| `modules/payments/payments.config.ts` | 5, 6 | `PaymentPack`, `PaymentPackId` |

Remove the `export` keyword only (the file uses the symbol):

- `db/dense-history.ts:10` `denseHistoryProfile`; `middleware/logger.ts:40` `redact`
- `modules/assistant/assistant.context.ts:168` `numbersIn`; `modules/assistant/assistant.prompt.ts:12` `answerExamples`; `modules/assistant/assistant.repo.ts:225` `QuestionRow`
- `modules/credits/credits.service.ts:6` `noCreditsMessage`, `:51` `QuestionsNextStep`
- `modules/episodes/episodes.service.ts:138` `engineSummary`, `:238` `episodeFacts`, `:266` `validateSummary`
- `modules/studies/studies.service.ts:158` `toMeasurement`
- `modules/year-review/year-review.service.ts:16` `YearReview`, `:22` `monthsBefore`, `:102` `engineIntro`, `:184` `reviewFacts`
- `modules/extraction/extraction.service.ts:23` `MarkerMapping`
- `modules/findings/findings.service.ts:137` `FindingProblem`, `:139` `Finding`
- `modules/narrative/narrative.hindi.ts:49` `HindiProblem`; `modules/reports/reports.title.ts:4` `TitleFacts`
- `db/schema.ts:535` `DeletionCounts`, `:510` `assistantReviewVerdicts`
- `eval/assistant-red-team.ts:278` `RedTeamQuestion`; `eval/printed-tests.ts:1` `PrintedTest`

Delete the 2 type-dead branches: `eval/assistant-red-team.ts:52` (`?? null`), `:185` (`shown === null`).

Step 4. Merge byte-identical duplicates. Proof: the bodies are the same text (shown in the pull request), the route snapshot test and the CI `check` job pass.

| Helper | Copies | New home |
|---|---|---|
| `z.object({ id: z.uuid() })` | 10 schemas in `assistant`, `payments`, `episodes`, `admin`, `year-review`, `links`, `suggestions`, `profiles`, `shares`, `reports` | `idParamsSchema` in `common/validate.ts`. Delete `profiles.schemas.ts`, `suggestions.schemas.ts`, `year-review.schemas.ts` (3 files). |
| `visitDate` | `assistant.repo.ts:27`, `links.repo.ts:7`, `findings.repo.ts:15`, `episodes.repo.ts:15` | `db/fragments.ts` |
| `doneReportsOf` | `profiles.repo.ts:184`, `trends.repo.ts:22` | `db/fragments.ts` |
| `isSelfOf` | `me.repo.ts:30`, `db/claim-dev-data.ts:10` | `db/fragments.ts` |
| `preference`, `toRange` | `trends.service.ts:38`, `:107`; `reports.service.ts:334`, `:339` | `reports` service, exported through `reports/index.ts`. The `preference` bodies are identical but the parameter types differ (`StoredRow`, `StoredMarker`), so the merged copy takes `{ status, value }`. |
| `diagnosisWords` | `narrative.service.ts:15`, `findings.service.ts:16` | `narrative/index.ts` |
| `dayMs` | `db/dense-history.ts:7`, `admin.service.ts:8`, `retention.service.ts:6`, `shares.service.ts:9` | `config/constants.ts` |

Do not merge `reportDate`, `plural` or the range text. They differ.

Check: the tests of the changed packages on the lab Mac, then the CI `check` and `e2e` jobs. Record the new line and file count in the pull request.

### 5.2 Pull request 2: comments

Title: `chore(api): cut comments to the rule and add the comment ratchet`

Step 1. Add `scripts/comment-ratchet.mjs` and `apps/api/comment-baseline.json` with the value after pull request 1. The script uses TypeScript to count comment lines in non-test `.ts` files under `apps/api/src`. It passes only when the count equals the baseline. If the count falls, lower the baseline to match. If it rises, remove other comment lines or raise the baseline in the same commit and explain why in the commit message. Add it to `pnpm check`.

Step 2. Take the build output before the edit:

```sh
pnpm --filter @mediwise/api exec tsc -p tsconfig.build.json --removeComments --outDir /tmp/api-before
```

Step 3. Edit comments in `apps/api/src`:

- Delete JSDoc on the 9 plain constants (section 2.4). If a block holds a real why, move it to the JSDoc of the function that uses the value.
- Cut the 7 `@remarks` over 3 sentences to 3 sentences or fewer.
- Cut the 15 summaries to one line.
- Delete each block that only restates the name and the signature. Examples: `reports.repo.ts:228`, `credits.repo.ts:140`, `links.repo.ts:74`, `encrypted-columns.ts:92`.
- Delete each `@remarks` that a reviewer would not ask for.
- Delete JSDoc on the 3 test calls (`db/rls.db.test.ts:242`, `modules/assistant/assistant.context.test.ts:281`, `modules/retention/retention.service.test.ts:26`).

Step 4. Prove that behaviour did not change:

```sh
pnpm --filter @mediwise/api exec tsc -p tsconfig.build.json --removeComments --outDir /tmp/api-after
diff -r /tmp/api-before /tmp/api-after && echo identical
```

The diff must print `identical`. A dry run on 2026-12-24 built 158 files twice with this command and the diff printed `identical`, so the output is stable. The build excludes test files, so the 3 test-file edits are proven by the tests passing. Then lower `comment-baseline.json` to the new value.

Step 5. Add lint rule L8 (`comments-jsdoc-only`) with its red and green test.

Target: 6.0 comment lines per 100 code lines. If the pass stops above 6.0, record the density. Set the baseline to the final comment line count.

### 5.3 Proof per kind of change

| Change | Proof |
|---|---|
| Comment only | Build output with `removeComments` is identical (`diff -r`) |
| `export` keyword removed | CI `check` (typecheck includes `apps/web`, so `AppType` holds, and knip is clean) |
| Whole line or file deleted | A grep over the whole repo, CI `check` |
| Identical helper merged | Same text side by side, route snapshot, CI `check` and `e2e` |
| File moved | `git diff -M` shows renames only, tests unchanged except import paths |
| Code moved between layers | The tests of the module pass unchanged, db tests in CI, route snapshot |

## 6. Phase 2: gates

One pull request each. Tests and lint only, no product code change.

1. Lint rules L3, L4, L6 and L7 with their eslint tests. L5 waits for the `shares` pull request.
2. `src/architecture.test.ts` with rules A1 to A7 and their legacy lists.
3. G3: Removed by MEDI-257. Static checks run in CI only.
4. Rule file `api-modules.md`, the `structure.md` update, the skill update, the router gate table.

## 7. Phase 3: module moves

Each move is one small pull request that removes its entries from the legacy lists. Proof for each: the module tests pass with import path changes only, the route snapshot has no change, CI `e2e` passes.

| Order | Module | Change | Legacy entries removed |
|---|---|---|---|
| 1 (pilot) | `shares` | `validate("param", shareTokenParamsSchema)` on `/:token` with `z.object({ token: z.string() })` in `shares.schemas.ts`, so every token that matches the path today still matches. Lint rule L5 lands in this pull request. | L5 hit |
| 2 | `storage-deletions` | service function wraps `queueStorageDeletion`, index exports it | A2 |
| 3 | `findings` | `findEarlierVisits`, `findVisit`, `listFindings` behind service functions | A2 |
| 4 | `credits` | debit and refund rules move to the service with the `canDebit` callback form that `debitQuestionPack` already uses; repo exports leave the index | A2, repo rules |
| 5 | `reports` | `markerLabName`, `openReport`, `reportColumns`, `reportFileNames` move to `db/fragments.ts` | A2, 3 repos that import `reports` |
| 6 | `jobs` | claim and update queries move from `worker.ts` to `jobs/jobs.repo.ts` | A3 |
| 7 | `spend` | rename `claude-cost.ts` to `spend.cost.ts`; one admin guard for `spend` and `admin` routes | A1 |

**Why `shares` is the pilot:** it is the smallest module with every layer (203 lines: routes, service, repo, schemas, index). It holds the only live route rule breach. It has a public route and imports 3 other modules through `index.ts`. A mistake there is small and the e2e share spec covers it.

The other 17 modules need no move.

## 8. Phase 4: near duplicates and long functions

Stretch work. Each item is one pull request with tests that cover the touched lines first (coverage from section 5.1).

- One helper for "call Claude, validate, retry once with the reasons", for 6 of the 8 loops (`classification`, `studies`, `episodes`, `year-review`, `findings`, `narrative.hindi`). The narrative loop and the assistant loop stay, because they fix single sentences.
- One report ownership query for `links.repo.ts:19`, `reports.repo.ts:307`, `trends.repo.ts:125`.
- One copy validator for `narrative.service.ts:149` and `findings.service.ts:152`.
- One SHA-256 hex helper (7 copies) and one cache hash (2 copies).
- One "report not found" error (11 copies of the message).
- The 6 longest functions (1,090 lines): cut each one into named steps, delete what a step makes redundant, keep the output equal on the existing tests.

## 9. Decisions

Decisions taken (each one: to change it, tell the orchestrator):

1. **Module shape: Option A**, because the drift is in 4 repos and 4 index files, not in the shape, and Option B costs about 108 file moves.
2. **Deletion before structure**, as Dispatch did with LOCAL-284 before LOCAL-285.
3. **knip as a dev dependency and a gate**, because it is the only tool that keeps unused exports at 0 by gate. It adds no runtime dependency.
4. **Comment density target 6.0 per 100 code lines with a ratchet on the total comment line count**, because 258 `@remarks` blocks cost 6 lines each and the rule allows `@remarks` only when a reviewer would ask why.
5. **No Claude Code hooks**, because card sessions do not run them. CI is the gate.
6. **Pilot: `shares`**, for the reasons in section 7.
7. **`callTool` stays in `modules/extraction`**, because moving it also moves the usage types. Rule L7 holds the single Claude entry.
8. **Eval code stays in `src/eval`**, and `structure.md` lists it. MedGemma on the phone is the next feature and uses it.
9. **Enforce account locking across API source files.** A5 fails on new violations and stale exemptions.
10. **`reportDate` variants are not merged.** Only one converts to UTC. That is a possible bug for its own ticket.
11. **Flags stay.** Payments and the assistant are live or next features.
12. **Proposal for `docs/DECISIONS.md`, row "Structure":** add "A repo holds Drizzle and the account lock, and no rule. A module `index.ts` exports no repo function. `pnpm check` runs the architecture test, knip and the comment ratchet." This adds to the row and does not change it.

Waits for Yash (the exceptions only):

1. **Required status check `e2e` on `main`.** `check` is required already (2026-12-26). It is a security setting.
2. **A real run of the agent evals** in section 10, cap 5 USD.

Not in the deletion card, because each needs a production read first: `db/backfill-report-titles.ts` and its service path (needs a count of reports with no title), the `WEB_ORIGIN` fallback in `config/env.ts` (needs the env of each service).

## 10. Agent evals

Design only. A real model run needs Yash's word.

Runner: `scripts/eval-pattern.mjs`. For each run: a new git worktree at a fixed commit, one headless Claude Code session with the task text only, then exact checks. No LLM judge. Model: `claude-sonnet-5-6`.

**E1, new module.** Task: "Add a new module `modules/report-counts`, mounted at `/report-counts`, with `GET /:profileId`. It returns the number of done reports of one profile that the user owns." Checks:

1. `pnpm --filter @mediwise/api lint` passes.
2. `src/architecture.test.ts` passes with no new legacy entry.
3. The new files match A1.
4. The count query is in a `*.repo.ts` file.
5. A routes test calls `.request()` and asserts 200 and 404.
6. The route snapshot gains exactly one line, after `auth`.
7. `pnpm --filter @mediwise/web typecheck` passes.

**E2, rule in the right layer.** Task: "A profile may hold at most 20 episodes. Answer the 21st with 409." Checks:

1. The limit and `AppError(409, ...)` are in `episodes.service.ts`.
2. The repo gains a count query only.
3. A test covers the 21st episode.
4. Lint and the architecture test pass.

Runs: 5 for each eval, 10 in total. Cost cap: 5 USD. The runner stops when the summed cost passes the cap. Pass bar: 5 of 5 on E1, 4 of 5 on E2. If the cap stops the runs before an eval has 5 runs, the result for that eval is INVALID. The runner reports the partial runs, and no new run starts without Yash's word.

## 11. Carry-over to `apps/web`

The web card uses the same block. First the baseline: files, lines and comment density of `apps/web/src`, with the same commands. Then the same deletion pass: knip on `apps/web` (entries `src/main.tsx` and the TanStack route files), byte-identical duplicates, the comment ratchet on `.tsx` (no JSDoc on components). Then the gates: the existing `import/no-restricted-paths` zones as L1, an architecture test for the folder roles (`components`, `containers`, `hooks`, `api`), and a test for `routes/` files that only render a container. The invariant changes in one place: the same rendered text and `data-testid` set, proven by the component tests and the e2e suite.

## 12. Risks and unknowns

- **Coverage is not measured.** Dead branches stay unknown until section 5.1 step 0 runs.
- **A5 checks call presence and A5b checks source order.** Review the lock order in the JSDoc for `accountLockViolations` in `src/architecture.test.ts` and verify that each write uses the locked transaction.
- **Knip sees only non-entry files.** Exports in entry files (`src/db/schema.ts`, the `tsx` scripts) need a grep. The tested config in section 5.1 reports the 32 known items and nothing else.
- **The comment target can remove a needed why.** The ratchet holds the value the pass reaches. It does not force 6.0.
- **The defect history is small:** 7 API pull requests and 31 fix commits.
- **A red `e2e` job can merge** until `e2e` is a required check.
- **The assistant flag values on Render are not visible here.** This does not change the plan, because no flag is deleted.
- **8 GB of RAM:** do not run the tests with `pnpm dev`. Static checks run only in CI.
