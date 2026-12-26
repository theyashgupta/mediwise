# Structure

One folder structure per app. ESLint enforces the import rules, so `pnpm lint` fails when a file breaks them.

## Why this structure

- The web app groups files by feature. Containers connect hooks to components. Routes select containers.
- Each web module exposes one public interface through `index.ts`. ESLint checks imports with `import/no-restricted-paths`.
- API follows the best practices of Hono. Each module has one `Hono` instance, mounted with `app.route()`. Write each handler inline after the path. A controller function loses type inference. Chain the routes, so that `AppType` carries each route to `hc`.

## Web: `apps/web/src`

Copy the pattern from `modules/year-review/`.
Use the [web module rules](web-modules.md) for each layer and its gates.

```
main.tsx            React entry point
app/                router, providers and service worker registration
routes/             TanStack file routes
modules/<feature>/
  components/       feature views and controls
  containers/       connections between hooks and components
  hooks/            TanStack Query hooks and local hooks
  api.ts            API calls for this feature
  config/           feature constants, formatters and validators
  types.ts          types for this feature
  index.ts          public interface
common/
  components/       shared components and control wrappers
  hooks/            shared hooks
  platform/         platform support
  utils/            shared utilities
components/ui/      shadcn CLI output
layouts/            AppShell, AuthLayout and navigation
config/             environment, query client, message catalogs and site configuration
lib/                Hono client, Supabase client and library functions
styles/             globals.css with Tailwind tokens
test/               test setup and rendering helpers
```

## API: `apps/api/src`

```
index.ts            bootstrap only.
app.ts              mounts the module routes, error handlers, exports AppType.
modules/<feature>/
  <feature>.routes.ts    HTTP layer.
  <feature>.service.ts   rules layer.
  <feature>.<part>.ts    helpers of the service. The service rules apply.
  <feature>.repo.ts      query layer.
  <feature>.schemas.ts   zod schemas of this module.
  index.ts               the public API of the module.
common/             errors.ts (AppError), problem.ts (error responses), validate.ts, locale.ts
middleware/         auth.ts, logger.ts, rate-limit.ts
db/                 client.ts, schema.ts, fragments.ts (shared SQL), account lock, encryption, operator scripts, migrations/
config/             env.ts, constants.ts (fixed values such as dayMs, not business limits).
lib/                clients of outside systems (Supabase, Anthropic, storage, PDF).
jobs/               worker.ts, budget.ts and one file for each job handler.
eval/               eval scripts. No module imports them.
```

Create a file only when it has content.

## API layers

Each module has one pattern. Copy `modules/shares`.

### Routes: `<feature>.routes.ts`

It is the HTTP edge of the module.

- Put here:
  - the path
  - `validate()` and `c.req.valid()`
  - one service call
  - `c.json(data, status)`
  - response headers
- Do not put here:
  - a rule or a loop on data
  - Drizzle, `db/` or a repo
  - `c.req.param()`, `c.req.json()` or `c.req.query()`
- Copy: `modules/shares/shares.routes.ts`.
- Gates: lint (imports, L5). `module-boundaries.test.ts` counts decisions and loops. A route before `auth` fails `routes.snapshot.test.ts`.

### Service: `<feature>.service.ts` and `<feature>.<part>.ts`

It holds the rules of the feature.

- Put here:
  - each decision
  - `AppError`
  - calls to the repo of this module
  - calls to another module through its `index.ts`
  - Claude calls through `callTool`
- Do not put here: Hono, Drizzle, `db/client.js`, SQL.
- Copy: `modules/shares/shares.service.ts`.
- Gates: lint (imports). Only `extraction.service.ts` imports `lib/anthropic.js`.

#### Business limits

A business limit is a maximum on what a user can have or do, such as profiles for each account.

- Put the number in a named constant in a service file of the module that decides. Example: `readsPerDay` in `credits.service.ts`.
- If the web also reads the number, put it in `packages/shared` instead. Example: `maxProfilesPerUser`.
- Do not put it in `config/constants.ts`, a repo or a routes file.
- A length or size limit of a request field stays in its zod schema, in `*.schemas.ts` or `packages/shared`.
- An hourly request limit of a route stays in `middleware/rate-limit.ts`, with `hourlyLimit`.
- Gate: no automatic check finds the place of the number. The code review checks it.

### Repo: `<feature>.repo.ts`

It reads and writes rows. It does not decide.

- Put here:
  - Drizzle queries, with the owner filter in the query
  - `db.transaction` and `lockActiveAccount`
  - row encryption
  - a call to a rule function that the service passes in (see `debitQuestionPack` in `credits.repo.ts`)
- Do not put here:
  - `AppError` or a service
  - Claude or storage
  - a comparison that decides a business result
- Copy: `modules/shares/shares.repo.ts`.
- Account lock: an insert takes the lock. Copy `debitQuestionPack` in `credits.repo.ts`. The two inserts in `shares.repo.ts` are exempt. Do not copy that part.
- Gates: lint (imports). `module-boundaries.test.ts` counts comparisons and decisions. The account lock in `architecture.test.ts`.

A9 counts comparisons in repos and `db/fragments.ts`. A9b counts decisions in module repos, module routes and `db/fragments.ts`, including standalone `&&` and `||` statements. It skips comparisons covered by A9 and direct calls to rule parameters. For an `if` or ternary, it also skips these whole conditions:

- `!name` for a plain identifier
- `rows.length === 0`, `rows.length > 0`, `!rows.length` or `rows.length`
- `await isAccountDeleted(...)` for the account lock

Property checks such as `!row.paid`, compound guards such as `!row && other` and other function calls still count.

### Schemas: `<feature>.schemas.ts`

- Put here: zod schemas for the params, query and body of this module.
- Do not put here: a schema that the web also uses (put it in `packages/shared`), the `{ id }` param (use `idParamsSchema` from `common/validate.ts`).
- Copy: `modules/shares/shares.schemas.ts`.

### Index: `index.ts`

- Put here: the route instance, service functions, types.
- Do not put here: a value from a `*.repo.ts` file. Make a service function for it.
- Copy: `modules/shares/index.ts`.
- Gate: `module-boundaries.test.ts`.

### Jobs: `jobs/`

- Put here: the parse of the payload, calls to services.
- Do not put here: a rule, Drizzle, `db/`. A query of a job goes in `jobs/<name>.repo.ts`.
- Gate: `module-boundaries.test.ts`.

### No pattern fits? STOP

Do not invent a new file kind, folder or layer. Stop and tell the maintainer what does not fit.

### Legacy lists

`module-boundaries.test.ts` and `architecture.test.ts` hold lists of old code that breaks a rule.

- Each entry gives a reason. Do not copy that code.
- `module-boundaries.test.ts` checks both trees with the same rules. No rule total or comment baseline may rise above the merge base of `HEAD` and `origin/main` (`git merge-base HEAD origin/main`) without a new entry in `apps/api/ratchet-override.json`. Each entry permits one rise for the named `total`, with `from` equal to the merge base, `to` equal to HEAD and a non-empty `reason`. Fetch `origin/main` with `git fetch origin main` if missing.
- Do not add an entry or raise a number to make a test pass.
- When you fix old code, remove the entry or lower the number.
- An entry in the account lock exemption list needs the approval of the maintainer.
- The `db/` and `eval/` entries in the pinned importer lists are permitted scripts. They do not count toward importer totals. A new script there adds one entry, with the approval of the maintainer.

## Import rules

Web (`apps/web/eslint.config.js`):

- Within `src/`, a module imports from its own folder, `common/`, `components/ui/`, `lib/`, `config/` or another module's `index.ts` only.
- Module tests can also import from `test/`.
- A module never imports from `routes/`, `layouts/` or `app/`.
- Files in `layouts/` and `app/` import a module only through its `index.ts`.
- Within `src/`, routes import only module indexes and layouts.
- Routes can import packages such as `@tanstack/react-router`.
- `common/`, `components/`, `lib/` and `config/` never import from `modules/`, `routes/`, `layouts/` or `app/`.
- See the [web module rules](web-modules.md) for additional restrictions on each layer.

API (`apps/api/eslint.config.js`):

- A module imports another module only through its `index.ts`, and never imports `app.ts`, `index.ts` or `jobs/`.
- `*.routes.ts` never imports `drizzle-orm`, `db/client.js`, a repo or `lib/anthropic.js`.
- A module file that is not a routes file never imports `hono` or `@hono/*`. Throw `AppError`.
- A module file that is not a repo never imports `drizzle-orm` or `db/client.js`.
- `*.repo.ts` never imports `common/errors.js`, a `*.service.js` file, `lib/anthropic.js` or `lib/storage.js`.
- Only a repo imports Drizzle or `db/client.js`. `module-boundaries.test.ts` pins the old exceptions.
- Only `modules/extraction/extraction.service.ts` imports `lib/anthropic.js`.
- A module file has no dynamic `import()`.

Both apps:

- `no-console` is an error. The API logs only through `src/middleware/logger.ts`.
- Use the `@/` alias (web) or a relative `.js` path (api) across folders.
