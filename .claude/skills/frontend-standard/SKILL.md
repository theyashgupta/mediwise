---
name: frontend-standard
description: Use this skill before you add or change a file in apps/web/src.
---

# Frontend standard

Read the [structure](../../rules/structure.md), [naming](../../rules/naming.md), [testing](../../rules/testing.md), [comments](../../rules/comments.md) and [copy](../../rules/copy.md) rules first.
Read the [web module rules](../../rules/web-modules.md) for each layer and its example.

App paths start at `apps/web/`.

## How to add a module

1. Use `src/modules/year-review/` as the example.
2. Create `src/modules/<feature>/` with a noun that matches the API module.
3. Use only the layers that the feature needs.
4. For server data, follow [How to fetch data](#how-to-fetch-data).
5. Connect the container to the components through props.
6. For a list or detail view, follow [How to show each state](#how-to-show-each-state).
7. Export the public names from `index.ts`.
8. If the feature needs a URL, follow [How to add a route](#how-to-add-a-route).
9. Add a test beside each file that contains logic.
10. Use `src/modules/year-review/containers/year-review-container.test.tsx` as the example for a container test.

## How to add a route

1. Select the layout for the route.
2. Create the route file under `src/routes/`.
   For example, `src/routes/_app/reports/$reportId.tsx` serves `/reports/$reportId` under the authenticated layout.
3. Import the container and other route options from the module index.
4. Export `Route` with the route ID, including the layout.
   Use `src/routes/_app/year-review.tsx` as the example.
5. In the container, use the same ID with `getRouteApi()`.
   For example, `getRouteApi("/_app/reports/$reportId").useParams()` returns the report parameters.
6. Run `pnpm build` in `apps/web/` to generate `src/routeTree.gen.ts`.
7. Check the changes to full paths, route IDs and option bindings in `src/architecture.test.ts`.
8. Update only the snapshots that correspond to the intended route change.

Do not edit `src/routeTree.gen.ts` by hand.
Use a leading `-` to exclude a file or folder from the route tree.

## How to fetch data

1. Select the endpoint on `api` from `@/lib/api`.
2. In the module's `api.ts`, pass the call to `request()` for a JSON response.
   For example, `getReport(id)` returns `request(api.reports[":id"].$get({ param: { id } }))`.
3. If the caller needs no response body, use `send()` instead.
   For example, `deleteReport(id)` returns `send(api.reports[":id"].$delete({ param: { id } }))`.
4. If a status requires special handling, check it before you call the helper.
   See the 404 check in `src/modules/year-review/api.ts`.
   Both helpers throw the error from `problemError()` for unsuccessful responses.
5. In the hook, pass the module function to `useQuery` through `queryFn`.
6. Start the query key with the module name.
7. Add the IDs to the key, as in `["year-review", profileId]`.
8. For a write, pass the module function to `useMutation` through `mutationFn`.
9. On success, invalidate the affected queries.
   If the response contains the complete result, use `setQueryData` as in `src/modules/year-review/hooks/use-year-review.ts`.
10. Call the hook in the container.

## How to show each state

Test all four states in each list or detail view.

- While `isPending` is true, show a skeleton with `LoadingState` or a spinner.
- For an empty result, use `EmptyState` with one sentence and the next action.
- For an error, use `ErrorState` with one sentence and a retry button that calls `refetch()`.
  Never show a raw error or stack trace.
- For a successful result with data, show the data in the view.

## How to add a shadcn component

1. In `apps/web`, run `pnpm dlx shadcn@latest add <name>`.
2. Check the CLI output in `src/components/ui/`.
3. Update only the corresponding file hashes in the snapshot in `src/architecture.test.ts`.
4. Include the unchanged CLI output with the snapshot change.
5. If you need different behaviour, add a wrapper in `src/common/components/`.

## How to add a form

1. Use `src/modules/settings/components/name-form.tsx` as the example.
2. Reuse the Zod schema from `packages/shared` at the repository root when one exists.
3. Pass the schema to `zodResolver` in `useForm` from `react-hook-form`.
4. Use the shadcn form components for fields, labels and messages.
5. Connect the submit callback to the mutation hook in the container.
6. Disable the submit button while the mutation runs.
7. Show the user message that `problemError()` derives from the problem title and detail.

## Styling

- Use only Tailwind classes.
- Do not add inline styles, CSS modules or CSS files.
- Use tokens from `src/styles/globals.css` for colours, radii and fonts.
- Use token classes such as `bg-background` and `text-muted-foreground`.
- Do not use literal colour values.
- Support light and dark modes.
- Combine classes with `cn` from `@/lib/utils`.

## Security headers

- Add each new external origin to the content security policy in `public/_headers` in the same change.
- Load fonts only from `public/fonts/`.
- Prefer a module script to a new inline script.
- For each inline script in `index.html`, add its SHA-256 hash to `script-src`.
- Check the policy with `src/config/headers.test.ts`.

## TypeScript

- Do not use `any`.
- Narrow `unknown` values before use.
- Use the non-null assertion only on `document.getElementById("root")` in `src/main.tsx`.

## User text

- Use plain English for adults.
- Do not use diagnostic language.
- Use phrases specific to India only for payments.
- Use “doctor” instead of “GP” or “clinician”.
- Show this text in every report and marker view.
  “MediWise is for information, not diagnosis. It does not replace a doctor.”
- Use `getIntlTag()` for dates and numbers.
- Do not specify a fixed locale in the view.
  `getIntlTag()` uses the browser’s English variant or `en-US` for English.
  It uses `hi-IN-u-nu-latn` for Hindi.

## Before you finish

1. Check the changes against the [web module rules](../../rules/web-modules.md).
2. Run `pnpm --filter @mediwise/web test`. After the pull request opens, read the CI `lint-and-test` job. Do not run static checks on a machine.
