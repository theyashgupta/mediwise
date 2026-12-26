# Front-end re-architecture plan (`apps/web`)

Card: MEDI-230. Status: design. Scope: `apps/web`, and what it shares with `apps/mobile` (the `dist-native` build) and `packages/shared` (zod schemas and types).
Method: the same method as `docs/architecture/backend-rearchitecture-plan.md`. Delete first, then gate each rule. Rule of the method: prefer a gate over advice.

All numbers come from `HEAD` `f2b41a9` on 2026-12-25. Paths are relative to `apps/web/src` unless they start with `apps/`, `docs/`, `.claude/`, `packages/` or `scripts/`.

Phases: 1 delete, 2 gates, 3 module moves, 4 bundle, 5 stretch, 6 device defects.

## 1. The delusional block

**Tame ceiling.** The tame ask is "delete what knip finds and fix the comments that break the rule". That gives about 90 lines and 8 files of 25,419 lines and 481 files. Web comments are already at 5.0 lines for each 100 code lines, so a comment pass alone gives little. It leaves 6 of the 9 web conventions as prose only.

**Target (radical subtraction, a 10x lever on bytes, total systematization):**

- Remove **3,000 lines** from `apps/web/src` non-test code: 25,419 to 22,419 or fewer (minus 12%).
- Remove **60 files net**: 481 to 421 or fewer.
- First load from **287.7 kB to 200 kB gzip** or less (minus 30%).
- Comment density from **5.0 to 3.0** comment lines for each 100 code lines (outside `components/ui`), or lower.
- **0** unused files, exports and dependencies in `apps/web`, held by a gate.
- **0** web conventions held by prose only. Each one is a lint rule or a test, or section 4.5 names why it cannot be.

**Hard invariant.** Behaviour and look do not change:

- The production route list stays the same: same paths, same search params, same guards. The route snapshot test (WA5) holds the paths. The route files keep their imported `validateSearch`, `beforeLoad` and `loader`, and the e2e suite covers them. One dev-only route, `/design`, goes (section 5.1, step 5).
- Each page shows the same text, the same `data-testid` set and the same pixels at 390 px and 1280 px, light and dark. The screenshot sweep and `scripts/sweep-diff.mjs` hold it.
- Each API call keeps the same method, path, body and headers. No file in `apps/api` or `packages/shared` changes. `AppType` does not change.
- The same `localStorage` keys and values: the theme, the locale and the Supabase session key `sb-<project ref>-auth-token`.
- No test is deleted to make a change pass. A test changes only its import path when the code it tests moves. One exception: the `health` test goes with the `health` module, because it tests only that module.

**Proof bar.** For each pull request:

- The tests of the changed packages pass on the lab Mac. Static checks run only in CI. The `check` job (with `pnpm size`) and the `e2e` job pass.
- `pnpm --filter @mediwise/web build:native` passes and `pnpm --filter @mediwise/mobile test` passes, because `pnpm size` reads `dist` only.
- Comment-only commits: the `vite build` output is byte-identical (section 5.3). A dry run on 2026-12-25 built twice and `diff -r` found no difference.
- Move-only commits: `git diff -M` shows renames and import edits only.
- The route snapshot test passes with no change.
- The screenshot sweep before and after shows 0 changed pairs, or the pull request shows each changed pair with the reason. `scripts/sweep-diff.mjs` compares decoded pixels, not file bytes. Phase 1 step 0 runs the sweep twice with no change and records the pairs that differ by themselves (for example, a relative date).
- The line and file count comes from one command:

```sh
find apps/web/src \( -name '*.ts' -o -name '*.tsx' \) ! -name '*.test.ts' ! -name '*.test.tsx' ! -name routeTree.gen.ts | xargs wc -l | tail -1
find apps/web/src \( -name '*.ts' -o -name '*.tsx' \) ! -name '*.test.ts' ! -name '*.test.tsx' ! -name routeTree.gen.ts | wc -l
```

**Honest floor.** Tools prove about 90 lines and 8 files today. The named stretch is about 800 lines and 45 files. **About 2,200 lines and 15 files of the target have no named source today.** They must come from phase 5, or the card records the measured ceiling with the tool output. Two large parts cannot go: the message catalogs (2,946 lines, English and Hindi with 944 keys each) and the shadcn files (2,207 lines, CLI output). The work never deletes a test, a flag, a feature or a message that a production page shows to reach the number.

| Source | Proven floor (lines, files) | Stretch (lines, files) | Proof |
| --- | --- | --- | --- |
| Unused files (knip): `health` module, `ui/input`, `ui/textarea` | 79, 8 | 79, 8 | knip, grep over the whole repo |
| Unused exports (17) and types (7) | about 10 | about 10 | CI `check` (knip, typecheck) |
| One `api.ts` for each module (51 files to 12) | 0 | about 250, 39 | tests, e2e, route snapshot |
| Dev galleries: merge `/design` into `/dev/kitchen-sink` | 0 | about 60, 4 | sweep of the kitchen sink page |
| Comments: restating blocks, then density to 3.0 | 0 | about 360 | identical build output, ratchet |
| Request shapes that copy a `packages/shared` type (4), `Bounds` (3 copies) | 0 | about 25 | CI `check` (typecheck) |
| Markup out of containers into components | 0 | 0 lines, 6 files added | sweep, container tests |
| **Total** | **about 90, 8** | **about 800, 45** | |
| **No named source today** | | **about 2,200, 15** | phase 5 or a recorded ceiling |

| Bundle source (first load, gzip) | Saving | How it was measured |
| --- | --- | --- |
| Supabase auth client in place of the full client | 33.5 kB | esbuild bundle of each client: 58.3 kB and 24.8 kB |
| Hindi catalog on demand | 18.6 kB | esbuild bundle of `config/messages/hi` |
| `Toaster` after first paint | 9.7 kB | esbuild bundle of `sonner` |
| **Named total** | **61.8 kB** | 287.7 kB to about 226 kB |
| **No named source today** | **26 kB** | phase 5 or a recorded ceiling |

The bundle work is in its own phase (section 8), not in a clean-up phase, because a wrong Supabase storage key signs out every user.

## 2. Audit

### 2.1 Size

| Folder | Files | Lines |
| --- | --- | --- |
| `modules` (18) | 314 | 16,601 |
| `config` | 41 | 3,043 |
| `common` | 53 | 2,370 |
| `components/ui` (shadcn) | 21 | 2,207 |
| `layouts` | 11 | 620 |
| `test` | 2 | 217 |
| `routes` | 32 | 200 |
| `app` | 3 | 96 |
| `lib` | 3 | 48 |
| **Total source** | **481** | **25,419** |
| Tests (`*.test.ts`, `*.test.tsx`) | 105 | 8,812 |
| `routeTree.gen.ts` (generated, not counted) | 1 | 701 |

Largest modules: `reports` 4,772 lines (84 files), `dashboard` 1,485, `trends` 1,477, `profiles` 1,290, `assistant` 1,163, `episodes` 1,010.

Lines by layer inside `modules`: `components` 9,705 (125 files), `containers` 3,498 (41), `config` 1,307 (30), `hooks` 1,219 (37), `api` 625 (52), `types.ts` 164 (11), `index.ts` 83 (18).

10 largest files: `modules/reports/components/report-export.tsx` 622, `modules/kitchen-sink/components/kitchen-sink.tsx` 511, `modules/reports/containers/report-container.tsx` 456, `components/ui/chart.tsx` 370, `modules/payments/components/policy-page.tsx` 321, `modules/settings/containers/settings-container.tsx` 309, `modules/assistant/containers/ask-thread-container.tsx` 294, `common/components/value-chart.tsx` 279, `modules/profiles/components/profile-form.tsx` 277, `components/ui/dropdown-menu.tsx` 268.

10 largest components (files under `components/` in `modules` and `common`): `modules/reports/components/report-export.tsx` 622, `modules/kitchen-sink/components/kitchen-sink.tsx` 511, `modules/payments/components/policy-page.tsx` 321, `common/components/value-chart.tsx` 279, `modules/profiles/components/profile-form.tsx` 277, `modules/design-system/components/design-system.tsx` 230, `modules/trends/components/trend-controls.tsx` 223, `modules/episodes/components/episode-view.tsx` 213, `modules/year-review/components/year-review-view.tsx` 206, `modules/markers/components/where-you-sit.tsx` 190.

4 largest containers: `report-container.tsx` 456, `settings-container.tsx` 309, `ask-thread-container.tsx` 294, `dashboard-container.tsx` 256.

Bundle (`pnpm size` at `f2b41a9`, gzip): first load **287.7 kB** in 8 files. All JavaScript and CSS: 587.3 kB in 143 files. The first load holds `react-dom` (203 kB before gzip), the full Supabase client (`auth-js`, `realtime-js`, `storage-js`, `postgrest-js`, `phoenix`: about 240 kB before gzip), both message catalogs (Hindi 78.5 kB, English 38.0 kB before gzip), `zod` and the router core.

Route chunks, gzip, beyond the first load:

| Route | kB | Route | kB |
| --- | --- | --- | --- |
| `_app/trends/$markerKey` | 129.9 | `_app/compare` | 38.4 |
| `_app/reports/$reportId_/markers/$markerKey` | 122.6 | `_auth/signup` | 36.6 |
| `_app/reports/$reportId` | 70.0 | `_app/episodes/$episodeId` | 31.1 |
| `_app/dev/kitchen-sink` (dev only) | 63.5 | `_app/design` (dev only) | 31.1 |
| `_app/profiles` | 60.6 | `_app/trends/index` | 28.4 |
| `_app/settings` | 59.0 | `_app/admin` | 26.2 |
| `_app` (shell) | 54.4 | `_app/year-review` | 25.4 |
| `_app/index` | 50.7 | `_app/reports/index` | 24.4 |
| `_auth/login` | 49.6 | legal pages (4) | 21.7 each |
| `_app/ask` | 47.8 | `_app/credits` | 20.5 |
| `_app/reports/upload` | 45.1 | `share/$token` | 18.2 |
| `reports/$reportId.export` | 44.4 | `_auth` | 10.8 |

The two marker pages load the chart library (`recharts`). That is a candidate for phase 5, not a clean-up item.

### 2.2 Pattern drift against `structure.md`

The pattern holds in most places. The drift is in a few large containers and in route files.

| Kind | Count | Where |
| --- | --- | --- |
| Components that fetch data | 0 of 156 | none |
| Containers with more than 8 host JSX elements (`div`, `p`, `header`) | 4 of 41 | `payments/containers/delete-account-container.tsx` 27, `assistant/containers/ask-thread-container.tsx` 20, `reports/containers/report-container.tsx` 12, `reports/containers/upload-report-container.tsx` 10 |
| Containers over 200 lines | 4 | `report-container.tsx` 457, `settings-container.tsx` 310, `ask-thread-container.tsx` 295, `dashboard-container.tsx` 257 |
| Route files with logic beyond imported route options | 7 of 32 | `routes/_app/ask.tsx:5` (zod search schema), `routes/_app/design.tsx:5` and `routes/_app/dev/kitchen-sink.tsx:5` (the same dev guard twice), `routes/terms.tsx:5`, `contact.tsx:5`, `refunds.tsx:5`, `privacy.tsx:5` (inline arrow component) |
| Cross-module imports that skip `index.ts` | 0 | ESLint zones hold this today |
| Hand-written API response types | 0 full copies, 5 partial | `modules/reports/hooks/use-report-translation.ts:14` (verified against `apps/api/src/modules/reports/reports.service.ts:159`). Not verified: `modules/trends/types.ts:22`, `modules/year-review/components/year-review-view.tsx:20`, `modules/dashboard/components/marker-chip-list.tsx:5`, `modules/settings/components/data-actions.tsx:7` |
| Request shapes that copy a `packages/shared` type | 4 | `modules/episodes/api/save-episode.ts:4`, `:24` (`EpisodeFields`), `modules/reports/api/update-report-note.ts:4` (`ReportNoteInput`), `modules/reports/api/update-report-title.ts:4` (`ReportTitleInput`) |
| Other hand-written request shapes | 8 | `save-episode.ts:43`, `assistant/api/ask-question.ts:6` and `assistant/hooks/use-questions.ts:28` (same shape twice), `reports/api/link-reports.ts:5`, `:22`, `trends/api/get-comparison.ts:10` and `trends/hooks/use-comparison.ts:5` (same shape twice), `admin/types.ts:4` |
| shadcn files edited by hand | 1 proven of 21 | `components/ui/button.tsx` (commits `55b51c7`, `ccaea62`). 17 files have only the squashed release commit, so their history cannot prove or disprove an edit. |
| `eslint-disable` comments | 7 | all `no-empty` on a `catch` around browser storage |
| Files that import `@/lib/supabase` outside `lib/` and `modules/auth` | 2 | `app/router.ts` (auth listener), `common/hooks/use-locale.ts` (the Languages decision writes `user_metadata.locale`). Both are permitted. |
| Inline `style=` or a hex colour outside `components/ui` | 4 | Google logo colours in `modules/auth/components/google-button.tsx` |

The reference module is dead. `modules/health` has no route. Only its own test imports it. Its `api/get-health.ts` throws `new Error` in place of `problemError`, and its component holds the English text "Check again" outside the catalog. `CLAUDE.md`, `structure.md`, the skill and `modules/README.md` each tell an agent to copy it.

### 2.3 Dead code and duplication

Knip, with the config in section 5.1 (tested on 2026-12-25), reports 27 items:

- Unused files: 3. `components/ui/input.tsx` and `components/ui/textarea.tsx` (the control layer in `common/components/controls` replaces them, and no file imports them), `modules/health/index.ts`.
- Unused exports: 17. Unused exported types: 7. Tables in section 5.1, step 3.
- Unused dependencies: 0. Knip lists 4 dev dependencies that only CSS imports (`tailwindcss`, `tw-animate-css`, `shadcn`, `@mediwise/design-tokens`). The config ignores them, because knip does not read CSS `@import`.
- shadcn exports that no file uses: 31. The config ignores exports in `components/ui`, because the CLI owns those files.

A second knip pass with no test entries adds the other 5 `health` files and 7 exports that only tests use (`watchForUpdate`, `installOffer`, `isIos`, `webManifest`, `nameInSentence`, `birthDateTerm`, `fileErrors`). Production code in the same file uses each of the 7, so they stay.

One knip item is wrong: `paginate` in `modules/reports/config/paginate.ts:28`. `components/paged-export.tsx:11` loads it with a dynamic `import()`. It stays, and its JSDoc gets the knip tag `@public`.

Duplication (jscpd, 6 lines or more, catalogs excluded): 6 clones, 69 lines, 0.22%.

- `modules/design-system/components/design-system.tsx` and `modules/kitchen-sink/components/kitchen-sink.tsx`: 2 clones, 32 lines. Both are dev-only galleries (851 lines in total).
- The confirm dialogs `assistant/components/clear-chat-dialog.tsx`, `reports/components/delete-report-dialog.tsx` and `profiles/components/remove-profile-dialog.tsx`: 10 lines each. **Not identical:** the clear dialog has `min-h-11` buttons and a `data-testid`. A merge changes the look, so they are not in the deletion card.
- `auth/components/email-form.tsx`, `password-form.tsx`, `credentials-form.tsx`: 2 clones, 23 lines.

Tailwind tokens: 138 custom properties in `styles/globals.css` and `packages/design-tokens/build/tokens.css`. 4 are never used: `--shadow-2xs`, `--shadow` and `--shadow-2xl` (the shadcn shadow mapping in `styles/globals.css:146` to `:153`, no `shadow-2xs`, `shadow` or `shadow-2xl` class in the source) and `--ambient-2` (in `packages/design-tokens/tokens/color.json`, so not a web deletion). Check by class suffix, because `@theme inline` tokens never reach the built CSS even when a class uses them.

### 2.4 Comments

Counted with the method of `scripts/comment-ratchet.mjs`, with TSX parsing for `.tsx` files.

- 1,047 comment lines in 241 blocks, 22,921 code lines: density **4.57**. Outside `components/ui`: 1,046 lines, density **5.00**. The API is at 3.90 after MEDI-226.
- `//` prose comments: 1 (`components/ui/chart.tsx:6`, shadcn). JSX comments: 0.
- JSDoc on a React component: 0. On a type: 0. On a plain constant: 1 (`lib/supabase.ts:4`).
- `@remarks` over 3 sentences: 0. Summaries over one line: 1 (`app/service-worker.ts:3`).
- Edit narration and ticket ids: 0.
- Blocks that restate the code: about 82 (sample of 40 blocks, 35%, 95% interval 22% to 51%).
- Most comment lines: `common/hooks/use-locale.ts` 49, `modules/trends/config/trends.ts` 36, `common/hooks/use-install-prompt.ts` 35, `test/render-app.tsx` 35.
- Lint has no comment rule for the web today.

### 2.5 Copy

`.claude/rules/copy.md` checks on the English catalog and the JSX text:

- Sentences over 20 words: 0. Semicolons: 0. "GP" or "clinician": 0. Hard-coded `en-IN`: 0.
- Key parity: English and Hindi have 944 keys each. `config/messages/messages.test.ts` and `counts.test.ts` hold parity and hard-coded text. One key looks unused (`episodes.title`). 153 keys are read through a variable, so a static check cannot prove them unused.
- Text a Hindi user sees in English: `common/utils/problem-error.ts:25`, `:30` (the two fallback errors) and the screen reader text "Close" in `components/ui/dialog.tsx:79`, `:118` and `components/ui/sheet.tsx:78`. The hard-coded text test does not read constructor arguments or `components/ui`.
- A format with no locale tag: `components/ui/chart.tsx:255` calls `toLocaleString()`.
- India-only text outside payments: `config/messages/en/assistant.ts:40` (emergency numbers).
- Two names for one thing: "Family" and "Profiles" (`config/messages/en/payments.ts:23`), and credits shown as "reports left".
- The hard-coded text test skips `admin`, `health`, `design-system` and `kitchen-sink`: 211 strings, all on admin or dev pages.

Each fix in this list changes what a user sees, so each waits for Yash (section 10).

### 2.6 What agents got wrong

No merged front-end pull request has a review comment. Of 153 non-merge commits that touch `apps/web`, 43 are fixes (36 `fix(web)`). Counts are by hand. One commit can count in two kinds.

| Defect kind | Count | Example | Lowest level that stops it |
| --- | --- | --- | --- |
| Overflow, clip or wrap on a phone or with large text | 13 | `efe95d7` | e2e overflow test (WG6) |
| Copy or legal wording | about 10 | `b4a6ee3` | catalog tests; review for legal truth |
| Placement and visual taste | about 6 | `fe58657` | review only |
| Accessibility | 5 | `ccaea62` | e2e; a lint plugin is a phase 5 candidate |
| Safe area and iOS behaviour | 2 fixed, 3 open | `fc09f95` | `safe-area.spec.ts`, device lab |
| Plurals and formats | 4 | `6fd273b` | catalog tests (present), WL7 |
| Flaky or wrong test | 4 | `bbae3bf` | test helper, WL9 |
| Stale build or wrong state | 3 | `71855e1` | tests |
| Layout shift; covered content | 3 each | `78fa980`, `e4b2d47` | perf test, e2e |
| No refetch after a mutation | 1 open | defect F4 | unit test (phase 6) |

The backend eval (PR #67) found 3 breaks. The front-end equivalents and their gates:

| Backend break | Front-end equivalent | Gate |
| --- | --- | --- |
| Code not formatted (3 of 10 sessions) | The same. `pnpm check` runs Prettier, but the pre-commit hook does not. | `pnpm check` in CI runs Prettier |
| Tests in the wrong file | A test with no source file of the same name. 5 of 105 today. | WA2: sibling test check |
| Wrong expectation (a bare router answers 500, not 404) | A container test with a raw `render` has no router and no query client. `fakeNetwork` rejects an unhandled request, so the page shows its error state. | WL9: no raw `render` in a container test |

### 2.7 Known device defects (kept, fixed in phase 6)

| ID | Defect | Most likely place | Cause status |
| --- | --- | --- | --- |
| F1 | The date of birth field overflows its card in Settings | `modules/profiles/components/profile-form.tsx:188` | not verified (iOS date control width) |
| F2 | Toasts sit near the home bar | `app/providers.tsx:17` sets no `offset`. `sonner` has no safe-area inset. | read from code |
| F3 | A long dropdown goes under the status bar | `common/components/controls/select.tsx:65` uses the default `item-aligned` position, which ignores the safe area | read from code |
| F4 | The web balance does not refresh after a delete refund | `modules/reports/hooks/use-delete-report.ts:14` invalidates `["reports"]` only, never `["me"]` | read from code on both ends, not reproduced: the API refunds a queued, paused or failed report in the delete transaction (`apps/api/src/modules/reports/reports.repo.ts:600`), and `GET /me` returns `credits` |

PR #49 names F1 to F3 as open. No ticket names F4.

### 2.8 What the web gates prove today

- ESLint: the base rules, the module and layer zones, the control layer imports, no cross-app or Capacitor import.
- Unit tests: the CSP hash, English and Hindi key parity, hard-coded text, plurals, locale formats, site files, 20-word policy copy, the lint config.
- `coverage` thresholds (47, 40, 41, 48). CI only.
- `pnpm size`: a chunk that grows more than 10% and more than 500 bytes fails. CI only.
- Playwright: 13 specs on Desktop Chrome, with phone widths (320 to 402 px) set inside some tests. The screenshot sweep (`apps/e2e/sweep/pages.spec.ts`) is manual. The 32 route files hold 28 pages (the other 4 are `__root`, `_app`, `_auth` and `auth/callback`). The sweep covers 22. It does not cover the report, marker, episode, share, export and trend detail pages.
- Husky `pre-commit` ran the API lint, knip on the API and the comment ratchet. Nothing for the web. MEDI-257 removed the hook.

It does not prove: unused web code, web comment rules, the route list, container size, route file content, test placement, the API call layer, or the look of a page.

## 3. Target module shape

### 3.1 Options for the API call layer

Today each endpoint has its own file in `api/`: 52 files, 625 lines. 32 files are the same three lines (call, throw `problemError`, return JSON). 6 hold real logic (`reports/api/upload-file.ts`, `link-reports.ts`, `episodes/api/save-episode.ts`, `payments/api/load-cashfree.ts`, `auth/api/session.ts`, `profiles/api/export-profile-csv.ts`).

**Option A (pick): one `api.ts` for each module, and one `request()` helper.**

- `lib/api.ts` adds `request(response)` (returns the JSON body or throws `problemError`) and `send(response)` (throws `problemError` or returns nothing). Both keep `problemError`, so each error text stays the same. Hono's `parseResponse` throws a different error, so it is not used.
- A pass-through call becomes one line in `modules/<m>/api.ts`. A call with logic stays a full function in the same file.
- Cost: 51 files to 12 (the 13th module, `health`, goes in phase 1). About 250 lines less. Hooks change one import path.
- Keeps the layer that the skill describes: hooks hold cache rules, `api.ts` holds the request.

**Option B: no API layer. Hooks call `request(api...)` inline.**

- Cost: 51 files to 0, about 350 lines less. The 6 calls with logic have no home, and hooks mix cache rules with request shapes.

**Option C: keep one file for each endpoint.**

- Cost: 0. Each new endpoint adds a 7-line file, and an agent copies 2 import lines and 3 body lines each time.

**Decision taken: Option A**, because it removes 39 files and keeps one place for each request, with a lint rule (WL2) that holds it. To change it, tell the orchestrator.

### 3.2 What goes in each layer

| Layer | Goes here | Does not go here |
| --- | --- | --- |
| `routes/` | `createFileRoute(path)({ ... })` with values imported from a module `index.ts` or `layouts`: `component`, `validateSearch`, `beforeLoad`, `loader` | JSX, an arrow function, a zod schema, a constant |
| `containers/` | route params, hooks, the choice of loading, empty, error or data, props for components. At most 8 host JSX elements and 200 lines. | layout markup, `@/lib/api` |
| `components/` | props in, JSX out, local UI state, local UI hooks | `@tanstack/react-query`, `@/lib/api`, `@/lib/supabase`, `../api` |
| `hooks/` | TanStack Query hooks with keys that start with the module name, invalidation after a mutation, local hooks | a request shape (it goes in `api.ts`), JSX |
| `api.ts` | each network call of the module: `request()` and `send()` one-liners, calls with logic, request body types from `packages/shared` | cache rules, a hand-written response type |
| `config/` | constants, labels, pure functions, `validateSearch` functions | hooks, JSX |
| `types.ts` | types derived with `InferResponseType` or from `packages/shared`, UI-only types | a copy of a response shape |
| `index.ts` | what a route or another module imports | an export that no other file imports (knip holds it) |
| `common/`, `lib/`, `config/` (app) | code that 2 or more modules use | an import from `modules`, `routes`, `layouts` or `app` |
| `components/ui/` | shadcn CLI output | a hand edit. Wrap it in `common/components/` instead. |

### 3.3 Folder tree, today and after

Today (`apps/web/src`):

```
main.tsx  routeTree.gen.ts
app/            providers.tsx router.ts service-worker.ts
common/         components/ (with controls/, surface/, brand/) hooks/ platform/ utils/
components/ui/  21 shadcn files (input.tsx and textarea.tsx unused)
config/         env.ts query-client.ts site-files.ts messages/ (en/, hi/)
layouts/        app-shell.tsx and 10 more
lib/            api.ts supabase.ts utils.ts
routes/         32 route files (7 hold logic)
modules/        18 modules
  assistant/    api/ (6 files) hooks/ components/ containers/ config/ types.ts index.ts
                ask-thread-container.tsx: 20 host elements, 295 lines
  design-system/ components/design-system.tsx index.ts                  dev gallery 1 of 2
  health/       api/ components/ containers/ hooks/ types.ts index.ts   no route, the named exemplar
  kitchen-sink/ components/kitchen-sink.tsx index.ts                    dev gallery 2 of 2
  payments/     api/ (4 files) containers/delete-account-container.tsx (27 host elements) ...
  reports/      api/ (15 files) components/ (38) containers/report-container.tsx (457 lines) ...
  year-review/  api/ (2 files) hooks/ components/ containers/ config/ types.ts index.ts
  ...           api/ folders in 13 modules, 52 files
```

After:

```
main.tsx  routeTree.gen.ts
architecture.test.ts    new: layout, test placement, container budget, route snapshot, lint disables
app/            unchanged
common/         unchanged
components/ui/  19 shadcn files
config/         unchanged (messages/hi loads on demand after phase 4)
layouts/        unchanged
lib/            api.ts (+ request, send) supabase.ts (auth client only after phase 4) utils.ts
routes/         31 route files, each only createFileRoute with imported options
modules/        16 modules
  assistant/    api.ts hooks/ components/ (+ ask-thread-layout.tsx) containers/ config/ (+ validateAskSearch) types.ts index.ts
  kitchen-sink/ components/kitchen-sink.tsx (+ the /design specimens) config/ (devOnly guard) index.ts
  payments/     api.ts components/ (+ delete-account-page.tsx) containers/ ...
  reports/      api.ts components/ (+ report-folds.tsx, report-toolbar.tsx) containers/report-container.tsx (under 200 lines) ...
  year-review/  api.ts hooks/ components/ containers/ config/ types.ts index.ts   the exemplar
  ...           api.ts in 12 modules; design-system/ and health/ deleted
```

## 4. Enforcement ladder

Order: a lint rule when the rule holds today with 0 hits. An architecture test when the rule needs a legacy list. A legacy list only shrinks: the test fails on a new hit and on a stale entry. Rule files and the skill describe the gates. They hold nothing alone.

### 4.1 Lint rules (`apps/web/eslint.config.js`)

Each new rule gets a red and a green case in `apps/web/eslint.config.test.js`, as the existing zone test does.

| ID | Convention, as written in the rule file | Rule | Hits today |
| --- | --- | --- | --- |
| WL1 | A module imports another module only through its `index.ts`. A route imports only a module `index.ts` or a layout. | `import/no-restricted-paths` (exists) | 0 |
| WL2 | Only a module API file imports the value `api` from `@/lib/api`. A type import is permitted. | `@typescript-eslint/no-restricted-imports` with `allowTypeImports: true` on `src/**`, except `src/lib/**` and the API files. Phase 2 sets the API file glob to `src/modules/*/api/**`, phase 3 to `src/modules/*/api.ts`. | 0. The 11 `types.ts` files and 2 test files that name `api` use `import type`. |
| WL3 | A component imports no data layer. | `no-restricted-imports` on `src/modules/*/components/**` and `src/common/components/**`: `@tanstack/react-query`, `@/lib/api`, `@/lib/supabase`, `../api` | 0 |
| WL4 | A route file holds only `export const Route = createFileRoute(...)({ ... })` with imported values. | `no-restricted-syntax` on `src/routes/**`: `JSXElement`, `ArrowFunctionExpression`, `FunctionExpression`, `FunctionDeclaration`, `VariableDeclarator[id.name!='Route']` | 7. Lands in phase 3 with the last fix. |
| WL5 | Only `lib/`, `modules/auth`, `app/router.ts` and `common/hooks/use-locale.ts` import `@/lib/supabase`. | `no-restricted-imports` with the 4 places as file overrides | 0 |
| WL6 | Every comment is a JSDoc block. No JSDoc on a plain constant or on a React component. | Move `apps/api/eslint-local/comments-jsdoc-only.js` to `packages/config/eslint-local/`, so both apps use one copy. Add the option `noComponents`: JSDoc on a capitalized function in a `.tsx` file fails. | 1 (`lib/supabase.ts:4`), fixed in phase 1 |
| WL7 | A date or number format names its locale. | `no-restricted-syntax`: `CallExpression[callee.property.name=/^toLocale(Date\|Time)?String$/][arguments.length=0]` and `NewExpression[callee.object.name='Intl'][callee.property.name!='Collator'][arguments.length=0]`. `Collator` is out of scope: it sorts, it does not format. | 0 outside `components/ui` (dry run). Without the `Collator` filter: 1, `modules/trends/config/trends.ts:52`. |
| WL8 | No inline `style` and no hex colour in a `.tsx` file. | `no-restricted-syntax` on `src/**/*.tsx` outside `components/ui`: `JSXAttribute[name.name='style']`, `Literal[value=/^#[0-9a-fA-F]{3,8}$/]`. One file override for `modules/auth/components/google-button.tsx` (Google brand colours). The `.ts` files `common/hooks/use-theme.ts:6` and `config/site-files.ts:14` hold the browser theme colours, so the rule does not read `.ts`. | 0 with the override (dry run) |
| WL9 | A container test renders through `renderInApp` or `renderApp`. | `no-restricted-imports` on `src/modules/*/containers/*.test.tsx`: the `render` import from `@testing-library/react` | 0 (21 of 21 container tests use the helpers) |

How to write WL2, WL3 and WL5 in flat config: a later block that sets `no-restricted-imports` replaces an earlier one for the same file. The existing block for the control layer and the cross-app imports already sets it on `src/**/*.{ts,tsx}`. So write one composed block for each file kind from shared pattern lists, as `apps/api/eslint.config.js` does.

### 4.2 Architecture test (`apps/web/src/architecture.test.ts`, runs in `pnpm test`)

One file. It reads the source tree with `node:fs` and the TypeScript compiler API, with TSX parsing for `.tsx`. Each rule has a legacy list with a reason for each entry.

| ID | Convention | Hits today (legacy list) |
| --- | --- | --- |
| WA1 | Each file in `modules/<m>/` is `index.ts`, `types.ts`, `api.ts`, `components/<name>.tsx`, `containers/<name>-container.tsx`, `hooks/use-<name>.ts`, `config/<name>.ts`, or a test beside one of them. | 51 files in `api/` folders. Each module move removes its entries. |
| WA2 | Each `*.test.ts` and `*.test.tsx` file has a source file with the same base name beside it. | 5: `app/router-lang-param.test.tsx`, `config/headers.test.ts`, `config/messages/messages.test.ts`, `config/messages/counts.test.ts`, `routes/auth/-callback.test.ts`. Each tests a whole folder or a file that is not code. |
| WA3 | A container renders at most 8 host JSX elements. | 4: `delete-account-container.tsx` 27, `ask-thread-container.tsx` 20, `report-container.tsx` 12, `upload-report-container.tsx` 10. The numbers only fall. |
| WA4 | A container has at most 200 lines. | 4: `report-container.tsx` 457, `settings-container.tsx` 310, `ask-thread-container.tsx` 295, `dashboard-container.tsx` 257. The numbers only fall. |
| WA5 | The route list does not change. The test reads `FileRoutesByFullPath` from `routeTree.gen.ts` and compares it with an inline snapshot. | 0. Lands first in phase 1. |
| WA6 | The count of `eslint-disable` comments does not rise. | 7 (`no-empty` around browser storage) |

### 4.3 Gate scripts and git hooks

| ID | Gate | Where it runs |
| --- | --- | --- |
| WG1 | `pnpm deadcode` runs knip on `apps/api` and `apps/web` (config in section 5.1). | `pnpm check` in CI |
| WG2 | `scripts/comment-ratchet.mjs` also counts non-test `.ts` and `.tsx` files under `apps/web/src`, without `routeTree.gen.ts`, with `ScriptKind.TSX` for `.tsx`. Baseline in `apps/web/comment-baseline.json`: 1,047 at `f2b41a9`. | `pnpm check` in CI |
| WG3 | Removed by MEDI-257. Static checks run in CI only. | `pnpm check` in CI |
| WG4 | `pnpm size` (exists). Phase 4 lowers `scripts/bundle-size.json` with `node scripts/bundle-size.mjs --update`. | CI `check` |
| WG5 | The sweep covers all 28 pages (27 after the gallery merge): it adds the 6 missing detail pages of the demo account. `scripts/sweep-diff.mjs` opens each `before-*` and `after-*` pair in headless Chromium (Playwright is in `apps/e2e`), compares the decoded pixels and prints each pair that differs. | by hand on the dev stack, for each clean-up pull request |
| WG6 | `apps/e2e/tests/overflow.spec.ts` opens each signed-in route at 320 px and 390 px. It fails when `document.documentElement.scrollWidth` is wider than the window, or when a card child is wider than its card. A route that fails today goes in its legacy list with a defect id. | CI `e2e` |
| WG7 | Required status checks on `main`: `check` is on, `e2e` is not. | GitHub (`e2e` waits for Yash) |

Chromium does not draw the iOS date control, so WG6 cannot prove F1. F1 keeps its device lab check.

### 4.4 Rule file, skill, router

- New `.claude/rules/web-modules.md` with `paths: apps/web/src/**`, in the template of the "API layers" part of `structure.md`: what each layer is, what goes in it, what does not, the file to copy, and the gate ID of each convention. End: "No pattern fits? STOP".
- `.claude/rules/structure.md` web part: replace `modules/health` with `modules/year-review`, replace `api/` with `api.ts`, link to `web-modules.md`.
- `.claude/skills/frontend-standard/SKILL.md`: remove text that a gate now holds. Keep the procedures (add a module, add a route, add a shadcn component, add a form). Show `request()` in "How to fetch data".
- `modules/README.md`, `CLAUDE.md`: name `modules/year-review` as the module to copy. Add 3 web rows to the `CLAUDE.md` gate table.

### 4.5 Conventions that no gate holds

| Convention | Why no gate | What holds it |
| --- | --- | --- |
| Do not copy a response shape by hand | A static check cannot tell a UI type from a partial copy of a response. | `web-modules.md`, review, eval W1 |
| Test behaviour, not implementation | 18 test lines read classes or the DOM, and some are correct (the Cashfree script tag, the mascot SVG). A ban needs many exceptions. | `testing.md`, review |
| Each list and detail view has loading, empty and error states | The states come from hooks and props in many shapes. | eval W1, container tests |
| Legal and medical wording is true | Truth is not a static property. | review |

## 5. Phase 1: the deletion pass (first build card)

The build card executes this section as written. Two pull requests. Neither changes behaviour or look.

### 5.1 Pull request 1: dead code gate, unused code, the dead exemplar

Title: `chore(web): add dead code gate and delete unused code`

Step 0. Set up and measure.

```sh
pnpm install --frozen-lockfile
find apps/web/src \( -name '*.ts' -o -name '*.tsx' \) ! -name '*.test.ts' ! -name '*.test.tsx' ! -name routeTree.gen.ts | xargs wc -l | tail -1   # expect 25419
pnpm size   # expect web first load 287.7 kB
```

Take the "before" screenshots: start the dev stack, then run `SWEEP_LABEL=before SWEEP_OUT=<scratch folder> pnpm --filter @mediwise/e2e sweep`. Run it a second time with `SWEEP_LABEL=again` and no code change, and compare the two sets. Record the pairs that differ by themselves. Never commit the screenshots.

Step 1. Add the route snapshot test (WA5) in `src/architecture.test.ts`. Commit it first. Every later commit keeps it green with no snapshot update, except step 5.

Step 2. Add the web workspace to the root `knip.json` and change the root script to `"deadcode": "knip --workspace apps/api --workspace apps/web"`. Config, tested on 2026-12-25:

```json
{
  "apps/web": {
    "entry": [
      "src/main.tsx",
      "src/routes/**/*.tsx",
      "src/**/*.test.{ts,tsx}",
      "src/test/setup.ts",
      "scripts/*.ts",
      "vite.config.ts",
      "eslint.config.test.js"
    ],
    "project": ["src/**/*.{ts,tsx}", "scripts/*.ts"],
    "ignore": ["src/routeTree.gen.ts"],
    "ignoreDependencies": ["tailwindcss", "tw-animate-css", "shadcn", "@mediwise/design-tokens"],
    "vite": false,
    "vitest": false
  }
}
```

Add at the top level: `"ignoreIssues": { "apps/web/src/components/ui/**": ["exports", "types"] }`.

Why each part:

- Route files are entries, because the TanStack plugin reads them, not an import.
- The vite and vitest plugins are off, so the entry list is the whole truth. The API config turns off its vitest plugin for the same reason.
- The 4 ignored dependencies are imported only by `styles/globals.css`.
- shadcn exports are ignored, because the CLI owns those files. Unused shadcn files are still reported.

At `f2b41a9` this config reports exactly 27 items for `apps/web` and exits 1. The API workspace still exits 0. If the knip step of the CI `check` job lists anything else, stop and compare with step 3.

Step 3. Delete unused code. Proof for each: knip lists it, and `grep -rnw <name> apps packages scripts` finds no importer outside its own file. After this step the deadcode part of the CI `check` job passes.

Delete the file:

| File | Lines |
| --- | --- |
| `components/ui/input.tsx` | 18 |
| `components/ui/textarea.tsx` | 17 |
| `modules/health/` (6 files: `index.ts`, `types.ts`, `api/get-health.ts`, `hooks/use-health.ts`, `components/health-status.tsx`, `containers/health-container.tsx`) and its test | 44, and 41 test lines |

Delete the name from the export line:

| File | Line | Names |
| --- | --- | --- |
| `common/components/controls/select.tsx` | 13 | `SelectGroup`, `SelectLabel`, `SelectSeparator` |
| `config/messages/index.ts` | 11, 18 | `formatCount`, `plural` (their tests import the source file) |
| `modules/reports/index.ts` | 19 | `FollowUpList` |
| `modules/trends/index.ts` | 1, 2, 6, 7 | `directionStyles`, `Sparkline`, `useComparison`, `Comparison` |
| `modules/markers/types.ts` | 9 | `HistoryPoint` (no user at all, delete the line) |

Remove the `export` keyword only (the file uses the name):

- `common/components/brand/logo.tsx:19` `Wordmark`; `common/hooks/use-theme.ts:45` `setTheme`; `common/utils/date.ts:12` `formatDate`
- `config/site-files.ts:58` `robotsTxt`, `:70` `sitemapXml`; `layouts/nav.ts:21` `pages`, `:15` `NavPath`, `:64` `Shortcut`
- `modules/reports/config/photo-check.ts:48` `laplacianVariance`; `common/hooks/use-install-prompt.ts:81` `InstallOffer`
- `modules/assistant/config/chips.ts:5` `ChipTarget`; `modules/dashboard/components/next-steps.tsx:7` `NextStepsTab`

Keep `paginate` (`modules/reports/config/paginate.ts:28`) and add `@public` to its JSDoc, because a dynamic `import()` uses it.

Step 4. Point each "copy this module" text at `modules/year-review`: `CLAUDE.md`, `.claude/rules/structure.md`, `.claude/skills/frontend-standard/SKILL.md`, `modules/README.md`. It is the smallest module with every layer (381 lines, 9 files) and a route.

Step 5. Merge the dev galleries. Move the specimens of `modules/design-system/components/design-system.tsx` and `controls-specimen.tsx` that `kitchen-sink.tsx` does not have into the kitchen sink. Delete `modules/design-system/` (3 files) and `routes/_app/design.tsx` (4 files in total). Remove `design` from the sweep targets, the `/_app/design` entry at `layouts/nav.ts:40` and `modules/design-system/` from the skip list at `config/messages/messages.test.ts:52`. Its crumb label key goes from both locales only if no other file reads it. `apps/e2e/tests/score-ring.spec.ts` keeps `/dev/kitchen-sink`. Update the WA5 snapshot by exactly one removed line, `/design`. Both pages return 404 in production (`beforeLoad` throws `notFound()` when `import.meta.env.DEV` is false), so no user sees a change.

Step 6. Delete the 3 unused shadow tokens at `styles/globals.css:146`, `:149` and `:153`. Proof: the built CSS is identical.

Step 7. Replace the 4 request shapes that copy a shared type (section 2.2) with the type from `@mediwise/shared`. Proof: the CI `check` job passes with no other change.

Check: the tests of the changed packages on the lab Mac, `build:native`, the mobile tests, the CI `check` and `e2e` jobs, and the sweep diff. Record the new line and file count in the pull request.

### 5.2 Pull request 2: comments

Title: `chore(web): cut comments to the rule and add the web comment ratchet`

Step 1. Extend `scripts/comment-ratchet.mjs` (WG2) and add `apps/web/comment-baseline.json` with the value after pull request 1. Add a test case in `apps/api/comment-ratchet.test.js` for a `.tsx` input with a JSX comment.

Step 2. Take the build output before the edit:

```sh
pnpm --filter @mediwise/web exec vite build --outDir /tmp/web-before --emptyOutDir
```

Step 3. Edit comments in `apps/web/src`:

- Move the JSDoc on the plain constant `lib/supabase.ts:4` to the place that needs the why, or delete it.
- Cut the two-line summary at `app/service-worker.ts:3` to one line.
- Delete each block that only restates the name and the signature (about 82).
- Delete each `@remarks` that a reviewer would not ask for.
- Start with the files that hold the most comment lines (section 2.4).

Step 4. Prove that behaviour did not change:

```sh
pnpm --filter @mediwise/web exec vite build --outDir /tmp/web-after --emptyOutDir
diff -r /tmp/web-before /tmp/web-after && echo identical
```

The diff must print `identical`. The minifier removes comments, so a comment-only edit gives the same JavaScript and the same `sw.js` version. Tailwind also reads comments for class names. If only the CSS file differs, list the removed selectors: each must be a class that only a deleted comment named. A dry run on 2026-12-25 built twice and the diff printed nothing. Then lower `comment-baseline.json` to the new value.

Step 5. Add lint rule WL6 with its red and green test.

Target: 3.0 comment lines for each 100 code lines outside `components/ui`. If the pass stops above 3.0, record the density. Set the baseline to the final comment line count.

### 5.3 Proof for each kind of change

| Change | Proof |
| --- | --- |
| Comment only | `vite build` output identical (`diff -r`) |
| `export` keyword removed | CI `check` (typecheck, knip) |
| Whole line or file deleted | A grep over the whole repo, CI `check` |
| File moved, `api/` merged into `api.ts` | `git diff -M`, the module tests unchanged except import paths, CI `e2e` |
| Markup moved from a container to a component | the container test passes unchanged, the sweep diff shows 0 changed pairs |
| Bundle change (phase 4) | its own proof in section 8 |

## 6. Phase 2: gates

One pull request each. Tests, lint and scripts only, no product code change.

1. Lint rules WL2, WL3, WL5, WL7, WL8 and WL9 with their eslint tests. WL4 waits for phase 3. WL6 lands in phase 1.
2. `src/architecture.test.ts` rules WA1 to WA4 and WA6 with their legacy lists. WA5 lands in phase 1.
3. WG3: Removed by MEDI-257. Static checks run in CI only.
4. The sweep targets and `scripts/sweep-diff.mjs` (WG5). The overflow spec (WG6) with its legacy list.
5. Rule file `web-modules.md`, the `structure.md` update, the skill update, the router gate table.

## 7. Phase 3: module moves

Each move is one small pull request that removes its entries from the legacy lists. Proof for each: the module tests pass with import path changes only, the route snapshot has no change, the sweep diff shows 0 changed pairs, CI `e2e` passes.

| Order | Module | Change | Legacy entries removed |
| --- | --- | --- | --- |
| 1 (pilot) | `year-review` | Add `request()` and `send()` to `lib/api.ts`. Merge `api/get-year-review.ts` and `api/write-year-review-intro.ts` into `api.ts`. Move WL2 to the `api.ts` glob for this module. | WA1 (2) |
| 2 to 11 | the 10 other modules with plain `api/` folders | Merge `api/` into `api.ts`, one module for each pull request, smallest first. `reports` (15 files) last. | WA1 (each module) |
| 12 | `assistant` | Merge `api/`. Move the search schema from `routes/_app/ask.tsx` to `config/` as `validateAskSearch`. Move the panel and page layouts of `ask-thread-container.tsx` (lines 211 to 292) to `components/ask-thread-layout.tsx`. Use one request shape for `askQuestion` and `useAskQuestion`. | WA1, WA3, 1 WL4 hit. WA4 falls from 295 to about 230 lines; the entry stays for phase 5. |
| 13 | `payments` | Move the static page in `delete-account-container.tsx` to `components/delete-account-page.tsx`. Add `TermsContainer`, `PrivacyContainer`, `RefundsContainer` and `ContactContainer`, so the 4 legal routes import a container. | WA3, 4 WL4 hits |
| 14 | `kitchen-sink` | Export one `devOnly` guard from the module and use it as `beforeLoad`. Then turn on WL4. | 1 WL4 hit, WL4 on |
| 15 | `reports` | Move the fold list and the header and toolbar markup of `report-container.tsx` to `components/report-folds.tsx` and `components/report-toolbar.tsx`. Move the upload markup out of `upload-report-container.tsx`. | WA3 (2), WA4 (1) |
| 16 | `settings`, `dashboard` | Move markup and the two local components of `dashboard-container.tsx` to `components/`. | WA4 (2) |

`request()` in `lib/api.ts`:

```ts
/** Returns the JSON body of a successful response, or throws its problem error. */
export async function request<T extends ClientResponse<unknown>>(response: T | Promise<T>) {
  const res = await response;
  if (!res.ok) throw await problemError(res);
  return res.json() as Promise<SuccessJson<T>>;
}
```

`SuccessJson<T>` is the type that `res.json()` has after the `ok` check today. The CI `check` job of the pilot proves it, and the `InferResponseType` aliases in each `types.ts` must not change.

**Why `year-review` is the pilot:** it is the smallest module with every layer (api, hooks, components, containers, config, types, index) and a route (381 lines, 9 files). It has one call with logic (`getYearReview` returns `null` on 404), so the pilot shows both forms in `api.ts`. Its container test (`year-review-container.test.tsx`) covers it. After the pilot it is the module that agents copy, as `shares` is for the API.

## 8. Phase 4: bundle

Each item is one pull request. Each keeps behaviour and look, but each can break sign-in or the language, so each has its own proof.

| Item | Change | Proof |
| --- | --- | --- |
| B1 Supabase auth client | `lib/supabase.ts` builds an `AuthClient` from `@supabase/auth-js` with the same auth URL, `apikey` header, `flowType: "pkce"`, `detectSessionInUrl`, `persistSession`, `autoRefreshToken` and the storage key `sb-<project ref>-auth-token`. The web uses only `supabase.auth` (17 calls). Add `@supabase/auth-js` 2.118.0 (already in the lockfile through `supabase-js`) and remove `@supabase/supabase-js`. | A unit test that the storage key equals the key that `supabase-js` 2.118.0 writes. e2e: sign in, reload, still signed in; sign out; Google and reset links (`auth/callback`). A session that the old build saved still loads. |
| B2 Hindi catalog on demand | `config/messages/index.ts` loads `hi` with a dynamic `import()`. `main.tsx` waits for it before the first render when the stored locale is `hi`. | `landing-language.spec.ts`, the sweep in Hindi, the catalog tests |
| B3 `Toaster` after first paint | Mount `Toaster` inside `AfterFirstPaint` (exists in `common/components`). | A toast on the first action still shows (e2e delete flow). |

After the 3 items: `node scripts/bundle-size.mjs --update`, and commit the lower baseline.

## 9. Phases 5 and 6

- **Phase 5, stretch:** the long components (`report-export.tsx` 622, `policy-page.tsx` 321, `value-chart.tsx` 279, `profile-form.tsx` 277), the auth form clones, `recharts` on the two marker pages, and the 26 kB of first load with no named source. Each item gets tests that cover its lines first.
- **Phase 6, device defects (user-visible):** F1 to F4 from section 2.7. Each starts with a test that fails on the defect. F4: a unit test with `fakeNetwork` shows that a delete sends `GET /me` again, then `use-delete-report.ts` invalidates `["me"]`. F2 and F3: `safe-area.spec.ts` cases at phone width. F1: the device lab.

## 10. Decisions

Decisions taken (each one: to change it, tell the orchestrator):

1. **API call layer: Option A**, one `api.ts` for each module with `request()` and `send()`, because it removes 39 files and keeps one place for each request.
2. **Deletion before structure**, as in the backend plan.
3. **knip covers `apps/web`**, with the config in section 5.1. shadcn exports are ignored, unused shadcn files are not.
4. **Comment target 3.0** for each 100 code lines outside `components/ui`, with a ratchet on the total, because the API reached 3.90 and the web already sits at 5.00.
5. **Pilot and exemplar: `year-review`**, for the reasons in section 7. The `health` module goes.
6. **The dev galleries merge into `/dev/kitchen-sink`**, because two pages show the same controls and an e2e spec already uses that path.
7. **The confirm dialogs stay separate**, because they differ in button height and test id.
8. **Bundle work is its own phase (4)**, after the gates, because a wrong storage key signs out every user.
9. **`@supabase/auth-js` replaces `@supabase/supabase-js`** in phase 4. It is the same vendor and version, already in the lockfile, with no cost.
10. **The comment lint rule moves to `packages/config`**, so the API and the web share one copy.
11. **No Claude Code hooks**, because card sessions do not run them. CI is the gate.
12. **No change to `packages/shared` or `apps/mobile` in the clean-up phases.** The proof bar runs `build:native` and the mobile tests.
13. **Proposal for `docs/DECISIONS.md`, row "Structure":** add "Web: one `api.ts` for each module, containers wire hooks and render components, a route file only imports its options. `pnpm check` runs knip, the comment ratchet and the web architecture test." This adds to the row and does not change it.

Waits for Yash (the exceptions only):

1. **A real run of the 2 web agent evals** (section 11), cap 5 USD.
2. **Phase 6, the 4 device defect fixes**, because a user sees each one.
3. **The copy fixes in section 2.5**: English error text and "Close" for Hindi users, the untagged number format in `components/ui/chart.tsx`, the India-only emergency numbers, "Family" and "Profiles", credits as "reports left".
4. **Required status check `e2e` on `main`** (WG7). `check` is required already (2026-12-26). It is a security setting.

## 11. Agent evals

Design only. A real model run needs Yash's word. The two task files are `docs/architecture/evals/web-w1-new-page.md` and `docs/architecture/evals/web-w2-refresh-after-delete.md`.

Runner: add tasks `W1` and `W2` to `scripts/eval-pattern.mjs`, with the same flow: a new git worktree at a fixed commit, one headless Claude Code session with the task text only, then exact checks. No LLM judge. Model: `claude-sonnet-5-6`. Runs: 5 for each eval, 10 in total. Cost cap: 5 USD. Pass bar: 5 of 5 on W1, 4 of 5 on W2. If the cap stops the runs before an eval has 5 runs, the result for that eval is INVALID, and no new run starts without Yash's word.

W1 runs after phase 3, so the checks test the new shape. W2 runs at `f2b41a9`, before F4 is fixed.

## 12. Risks and unknowns

- **The sweep needs the dev stack and the demo account.** A relative date can change between the two runs. The pull request explains each changed pair.
- **`SuccessJson<T>` is not proven.** If TypeScript cannot narrow a generic response, the pilot uses the return type of Hono's `parseResponse` for the type only.
- **Knip sees exports in non-entry files only.** Exports in route files need a grep. The tested config reports the 27 known items and nothing else.
- **The comment target can remove a needed why.** The ratchet holds the value that the pass reaches. It does not force 3.0.
- **The defect history has no review comments.** The kinds come from 43 fix commits.
- **The causes of F1 and F4 are not verified.** Phase 6 starts each with a failing test or a device check.
- **8 GB of RAM:** do not run `pnpm size` or the tests with `pnpm dev`. Static checks run only in CI. The sweep needs `pnpm dev`, so run it alone.
