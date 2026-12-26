# Testing

- Use Vitest. `pnpm --filter <package> test` runs the tests of one package. Typecheck and lint run only in GitHub CI.
- Put one test file next to the file it tests: `use-year-review.ts` and `use-year-review.test.ts`.
- Test behaviour, not implementation. Assert on inputs and outputs (an HTTP response, a returned value, rendered text), never on private calls or internal state.
- Name each test as a sentence that states the behaviour: `test("an unknown path returns a 404 problem", ...)`.
- API routes: call `app.request(path)`, or mount `<feature>Routes` in a test app with a user and `.onError(handleError)`. A bare `<feature>Routes.request(path)` answers 500 where the app answers 404. Use `testClient` from `hono/testing` when you need typed input.
- Engine tests use fixtures in `packages/engine/fixtures/`. A fixture is a profile plus extracted markers and the expected output. Same input, same output.
- Do not mock what you own. Mock only the edge: network, Supabase, Anthropic, the clock.
- One exception: a unit test of a route, service or job mocks the repo files, so it runs without a database.
- A bug fix starts with a test that fails on the bug.
