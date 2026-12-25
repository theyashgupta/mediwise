---
paths: apps/web/src/**
---

# Web modules

Source paths start at `apps/web/src/`.
Paths with `apps/`, `packages/` or `scripts/` start at the repository root.
Use one folder per feature under `modules/`.
Copy the pattern from `modules/year-review/`.
Create a folder only when it has a file.

Use the [frontend skill](../skills/frontend-standard/SKILL.md) for procedures.
See [structure.md](structure.md#import-rules) for import rules.
See `apps/web/eslint.config.js` for lint rules.
See `architecture.test.ts` for the numbered checks and snapshots.

- `architecture.test.ts` compares all names directly under `src/` with `sourceEntries`.
- `web/data-layer` checks imports and exports with literal paths, including dynamic imports with literal paths.
  In `modules/`, only test files can import from `test/`.
  Files in `app/` and `layouts/` import a module only through its `index.ts`.
- ESLint checks locale arguments in formatting calls and case conversions.
  Use the app locale. Avoid literal locales, locale arrays and browser language properties.
  ESLint also checks indexed browser languages and locale fallbacks.
  Call `Intl` members directly. Do not use `toDateString` or `toTimeString`.
  The checks permit `new Intl.Collator()` and `new Intl.Segmenter(undefined)`.
- ESLint checks JSX `style` attributes in TSX.
  In TS and TSX, it checks strings and templates for hex colours, colour functions and numbered Tailwind palettes.
  The colour function check requires `(` immediately after the name.
  TS permits `#FBFAF7` and `#181715` for the manifest and theme.
  The Google button can use its four logo colours.
  The locale and style checks exclude `components/ui/`.
- ESLint blocks `WebSocket`, `EventSource` and access to `sendBeacon` members across source files.
  It blocks `fetch` only in containers and components.
  It blocks `XMLHttpRequest` in containers, components and hooks.
- `WA1` checks module file names and locations.
- `WA2` checks for a source file beside each test with the same base name.
- `WA6` counts each ESLint rule in a disable directive.
  A disable directive without a rule name fails.
- `tags` counts Knip tags in comments.
  Do not add a tag to hide unused code.

## Routes

A route connects a URL to a container or layout.

- Put here: imports and one `export const Route` declaration.
  Use `createFileRoute` with a literal route ID.
  Use `createRootRoute` for `routes/__root.tsx` only.
  Use imported names for all options, including `component`, `validateSearch`, `beforeLoad` and `loader`.
- Do not put here: JSX, inline functions, schemas or other declarations.
- Copy: `routes/_app/year-review.tsx`.
- Gates: `import/no-restricted-paths`, `WA7` and the snapshots for full paths, route IDs and option bindings.

## Containers

A container connects hooks to components.

- Put here: route parameters, hook calls, state, event handlers and props for components.
  Use `containers/<name>-container.tsx`.
  Select the loading, empty, error or data state for each list or detail view.
- Do not put here: API calls, component definitions or large blocks of JSX.
  Do not import `@tanstack/react-query` or a module API file in a container or its tests.
- In container tests, use `renderApp` or `renderInApp` from `test/render-app.tsx`.
  Do not import `render` from `@testing-library/react` in these tests.
- Copy: `modules/year-review/containers/year-review-container.tsx`.
- Gates: `WA1`, `WA2`, `WA3`, `WA4`, `web/data-layer` and `no-restricted-imports`.
  `apiExports` blocks API values from any module index in containers and their tests.
  This includes the container's own module.
  It checks named imports, aliases, namespace imports and literal dynamic imports.
  `WA3` permits at most eight JSX elements with lowercase tag names per container file.
  It counts each opening or self-closing tag once.
  `WA4` permits at most 200 lines per container file.
  It counts newline characters.
  Both checks exclude tests.

## Components

A component renders props as JSX.

- Put here: markup, local UI state and callbacks to the container.
  Use `components/<name>.tsx`.
  Define each component at module scope.
  Define `<Name>Props` above the component.
- Do not put here: data hooks, TanStack Query, `fetch`, Supabase or imports from a module API or `@/lib/api`.
  Do not import from a module's `hooks/` folder.
  Only `modules/reports/components/report-sections.tsx` can import `useOpenSections` and `useRevealHash` from their files in `modules/reports/hooks/`.
  Do not import names that start with `use` from module indexes.
  Use named imports from module indexes.
- Copy: `modules/year-review/components/year-review-view.tsx`.
- Gates: `WA1`, `no-restricted-imports`, `web/data-layer`, `no-restricted-globals` and `no-restricted-syntax`.
  `apiExports` blocks API values from any module index in module components and their tests.
  This includes the component's own module.

## Hooks

A hook manages feature state or cached data.

- Put here: local hooks, queries, mutations, query keys and cache updates.
  Use `hooks/use-<name>.ts`.
  Call functions from the module's `api.ts`.
- Do not put here: JSX, HTTP requests or explicit type arguments for `useQuery` or `useMutation`.
- Copy: `modules/year-review/hooks/use-year-review.ts`.
- Gates: `WA1`, `WA9`, `no-restricted-imports` and `web/data-layer`.

  `WA9` rejects inline object types and local types in query data calls.
  It checks object properties and methods named `queryFn`, `mutationFn` or `select`.
  It rejects explicit return types on these callbacks.
  It also rejects annotations on standalone variables and functions named `queryFn` or `mutationFn`.
  Standalone `select` variables and functions can specify a return type.

## Module API (`api.ts`)

This file contains the API calls for one feature.

- Put here: calls through the Hono client, request parameters and special cases for HTTP status codes.
  Import the `api` value from `@/lib/api` only in module API files or `lib/`.
- Do not put here: JSX, hooks, cache updates, type assertions or explicit return types.
  For JSON, return `request(res)` after any special status check.
  Use `send()` when the caller needs no response body.
  Do not call `.json()` directly.
  Let TypeScript infer each response.
- Copy: `modules/year-review/api.ts`.
- Gates: `WA1`, `WA9`, `no-restricted-imports` and `web/data-layer`.

  `WA9` rejects type aliases and interfaces in module API files.
  The `json` check counts access to `json` and `text` members, destructuring and the `JSON` identifier.
  It permits `JSON.stringify` and destructuring in parameters with a type annotation.
  Three legacy functions throw an HTTP status error before they read JSON.
  They keep that error because `request()` would parse the problem body.

## Module configuration (`config/`)

This folder contains constants and functions for one feature.

- Put here: feature constants, formatters and validators for search parameters.
  Use `config/<name>.ts`.
- Do not put here: JSX, hooks, API calls or settings for the entire app.
- Copy: `modules/year-review/config/year-review.ts`.
- Gates: `WA1`, `import/no-restricted-paths` and `no-restricted-syntax`.

## Module types (`types.ts`)

This file contains types that multiple files in one module use.

- Put here: shared UI types and types that you derive from the API.
  Use a type from `packages/shared` when it matches the data.
  Otherwise, use `InferRequestType` or `InferResponseType` from `hono/client`.
  Use `import type` for `api`.
  Select fields from the inferred type for partial data.
- Do not put here: copies of request or response fields, runtime values or a component's props.
- Copy: `modules/year-review/types.ts`.
- Gates: `WA1` checks the file name.
  `WA9` checks response annotations, assertions and explicit type arguments in specific expressions.
  It cannot distinguish a handwritten copy of response fields from a UI type.
  Check each type against the API during review.

## Module index (`index.ts`)

This file defines the public interface of one module.

- Put here: named exports that a route or another module needs.
- Do not put here: implementation code, private helpers or unused exports.
- Copy: `modules/year-review/index.ts`.
- Gates: `WA1`, `apiExports`, `import/no-restricted-paths` and `pnpm deadcode`.

  The index can contain only imports, re-exports and export lists.
  Only the index can re-export values from the module API.
  No module file can re-export a value from another module.
  The check includes exported variables that refer to imported values or their members.
  Routes can import guards from the index.

## Shared code (`common/`)

This folder contains code that multiple features can use.

- Put here: shared components, hooks, utilities, platform code and wrappers for shadcn components.
  Import `Button`, `Input`, `Select` and `Textarea` from their files in `common/components/controls/` in feature code.
  The import checks also cover relative paths to these four shadcn controls.
  The wrappers in `common/components/controls/` can import the shadcn controls.
- Do not put here: feature logic or imports from modules, routes, layouts or `app/`.
- Copy: `common/components/controls/button.tsx`.
- Gates: `import/no-restricted-paths`, `no-restricted-imports`, `web/data-layer` and `no-restricted-globals`.

## Clients and utilities (`lib/`)

This folder connects the app to libraries and services.

- Put here: the Hono client, the Supabase client and shared library functions.
  Use Supabase only for authentication.
  Use the API for all feature data.
  Never connect the web app directly to Postgres.
- Do not put here: feature requests or imports from modules, routes, layouts or `app/`.
- Copy: `lib/api.ts`.
- Gates: `import/no-restricted-paths`, `no-restricted-imports` and `web/data-layer`.
  The client restrictions cover `@supabase/supabase-js`, `@supabase/auth-js`, `hono/client` and their subpaths.
  Only `lib/api.ts`, `lib/supabase.ts` and library tests can import client values.
  Call the client directly, construct it with `new` or extend it in a local class.
  Do not export the subclass in its declaration. Re-export only types from client packages.
  The architecture test pins library files, their exports and the packages that production code imports by value.
  Only `modules/auth/`, `app/router.ts` and `common/hooks/use-locale.ts` can import `@/lib/supabase` in production outside `lib/`.
  The component restrictions also apply to `modules/auth/components/`.
  `WL5` checks the existing import in `app/router.test.tsx`.
  `WA9` excludes `lib/`.

## App configuration (`config/`)

This folder contains settings for the entire app.

- Put here: environment variables, the query client, message catalogs and site configuration.
- Do not put here: feature constants or imports from modules, routes, layouts or `app/`.
- Copy: `config/query-client.ts`.
- Gates: `import/no-restricted-paths`, `no-restricted-imports` and `web/data-layer`.

## shadcn components (`components/ui/`)

The shadcn CLI generates these components.

- Put here: files from the shadcn CLI.
- Do not put here: manual changes, wrappers or components from another UI kit.
- Copy: `components/ui/badge.tsx` shows the CLI output.
  Use the CLI for each addition or change.
- Gates: `uiHashes` in `architecture.test.ts` checks the SHA-256 hash of each file against a snapshot.
  The snapshot detects additions, changes and deletions.
  It cannot tell who changed a file or whether the CLI generated it.

## What these checks cannot see

- Computed member names and import paths that depend on runtime values.
- A helper that reads the response body.
- A wrapper in `config/` or `hooks/`.
- A wrapper or subclass method behind an existing library export.
- Named CSS colours, CSS files, black and white classes, and colours split across expressions.
- ESLint can mistake a number such as `#1234` in text for a hex colour.
- `localeCompare` and the value of a locale variable.
- `fetch` in hooks and network calls through indirect references.
- Handwritten copies of response fields in `types.ts` or `config/`.

## No pattern fits? STOP

Do not create a new file kind, folder or layer.
Tell the maintainer which requirement does not fit.

## Legacy lists

- `apps/web/src/architecture.test.ts` contains `legacy` for architecture rules, lint directives, Knip tags and the router test.
- `scripts/web-deadcode.mjs` contains `legacy` for production Knip findings.
  Each listed export must have a use in its own file.
- `apps/e2e/tests/overflow.spec.ts` contains `legacy` for known layout defects.

Do not copy a violation.
Do not add an entry.
Remove the entry when you correct the violation.
Give one reason for each entry that remains.
These checks reject new and stale entries.

Use `git merge-base HEAD origin/main` for the comparison.
`turbo run test` alone can replay old results for the merge-base checks and the repository source scan.
Use `pnpm test` or `pnpm check`. Both run `pnpm test:gates` outside Turbo.
This runs both merge-base checks and `printed-check-unconnected.test.ts` against the current source.
The architecture test applies the current rules to both trees.
Do not increase any architecture rule total above the merge base.
Apply the same limit to the production Knip total and the web comment baseline.
Do not raise a limit to make a check pass.
