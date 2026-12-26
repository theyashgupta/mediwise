import { expect, test } from "vitest";
import { app } from "./app.js";
import { auth } from "./middleware/auth.js";

test("the app registers routes and middleware in the expected order", () => {
  const routes = app.routes.map(({ method, path }) => `${method} ${path}`).join("\n");
  expect(routes).toMatchInlineSnapshot(`
    "ALL /*
    ALL /*
    ALL /*
    ALL /*
    ALL /*
    ALL /*
    ALL /*
    GET /health
    GET /health/reads
    ALL /payments/*
    POST /payments/webhook
    ALL /share/:token
    GET /share/:token
    GET /share/:token
    ALL /*
    ALL /reports
    ALL /me
    ALL /me/export
    GET /dashboard
    GET /dashboard
    GET /dashboard/status
    GET /dashboard/status
    GET /dashboard/family
    GET /me
    PATCH /me
    PATCH /me
    DELETE /me
    DELETE /me
    POST /me/question-packs
    POST /me/question-packs
    GET /me/consents
    POST /me/consents
    POST /me/consents
    GET /me/export
    GET /me/export
    GET /profiles
    POST /profiles
    POST /profiles
    PATCH /profiles/:id
    PATCH /profiles/:id
    PATCH /profiles/:id
    GET /profiles/:id/export.csv
    GET /profiles/:id/export.csv
    DELETE /profiles/:id
    DELETE /profiles/:id
    GET /profiles/:id/year-review
    GET /profiles/:id/year-review
    POST /profiles/:id/year-review/intro
    POST /profiles/:id/year-review/intro
    GET /profiles/:id/episodes
    GET /profiles/:id/episodes
    POST /profiles/:id/episodes
    POST /profiles/:id/episodes
    POST /profiles/:id/episodes
    POST /profiles/:id/episodes/dismiss
    POST /profiles/:id/episodes/dismiss
    POST /profiles/:id/questions
    POST /profiles/:id/questions
    POST /profiles/:id/questions
    POST /profiles/:id/questions
    GET /profiles/:id/questions
    GET /profiles/:id/questions
    GET /profiles/:id/questions
    DELETE /profiles/:id/questions
    DELETE /profiles/:id/questions
    DELETE /profiles/:id/questions
    GET /profiles/:id/suggestions
    GET /profiles/:id/suggestions
    GET /profiles/:id/suggestions
    POST /questions/:id/flag
    POST /questions/:id/flag
    POST /questions/:id/flag
    GET /episodes/:id
    GET /episodes/:id
    PATCH /episodes/:id
    PATCH /episodes/:id
    PATCH /episodes/:id
    DELETE /episodes/:id
    DELETE /episodes/:id
    GET /reports
    GET /reports
    POST /reports
    POST /reports
    POST /reports/:id/uploaded
    POST /reports/:id/uploaded
    POST /reports/:id/retry
    POST /reports/:id/retry
    GET /reports/:id
    GET /reports/:id
    POST /reports/:id/translation
    POST /reports/:id/translation
    PUT /reports/:id/note
    PUT /reports/:id/note
    PUT /reports/:id/note
    PUT /reports/:id/title
    PUT /reports/:id/title
    PUT /reports/:id/title
    GET /reports/:id/markers/:markerKey
    GET /reports/:id/markers/:markerKey
    DELETE /reports/:id
    DELETE /reports/:id
    GET /reports/:id/share
    GET /reports/:id/share
    POST /reports/:id/share
    POST /reports/:id/share
    POST /reports/:id/share
    DELETE /reports/:id/share/:shareId
    DELETE /reports/:id/share/:shareId
    POST /reports/:id/links
    POST /reports/:id/links
    POST /reports/:id/links
    PATCH /reports/:id/links/:linkId
    PATCH /reports/:id/links/:linkId
    PATCH /reports/:id/links/:linkId
    PUT /reports/:id/episode
    PUT /reports/:id/episode
    PUT /reports/:id/episode
    GET /trends
    GET /trends
    GET /trends/:markerKey
    GET /trends/:markerKey
    GET /trends/:markerKey
    GET /compare
    GET /compare
    GET /compare/earlier
    GET /compare/earlier
    ALL /payments/*
    GET /payments/packs
    POST /payments/orders
    POST /payments/orders
    GET /payments/orders/:id
    GET /payments/orders/:id
    GET /admin/spend
    ALL /admin/*
    GET /admin/credits
    GET /admin/credits
    GET /admin/failed-reports
    POST /admin/reports/:id/retry
    POST /admin/reports/:id/retry
    POST /admin/reports/:id/release
    POST /admin/reports/:id/release"
  `);
});

function publicRoutes(routes: typeof app.routes) {
  const boundary = routes.findIndex(({ handler }) => handler === auth);
  if (boundary < 0 || routes[boundary]?.method !== "ALL" || routes[boundary]?.path !== "/*")
    throw new Error("Missing global auth middleware");
  return routes.slice(0, boundary).map(({ method, path }) => `${method} ${path}`);
}

const beforeAuth = [
  "ALL /*",
  "ALL /*",
  "ALL /*",
  "ALL /*",
  "ALL /*",
  "ALL /*",
  "ALL /*",
  "GET /health",
  "GET /health/reads",
  "ALL /payments/*",
  "POST /payments/webhook",
  "ALL /share/:token",
  "GET /share/:token",
  "GET /share/:token",
];

test("A6 pins every route and middleware before global auth", () => {
  expect(publicRoutes(app.routes)).toEqual(beforeAuth);
});

test("A6 detects another handler inside a public sub-app and missing auth", () => {
  const routes = [...app.routes];
  const index = routes.findIndex((route) => route.path === "/health");
  routes.splice(index, 0, { ...routes[index]!, path: "/health/debug" });
  expect(publicRoutes(routes)).not.toEqual(beforeAuth);
  expect(() => publicRoutes(routes.filter((route) => route.handler !== auth))).toThrow(
    "Missing global auth",
  );
});
