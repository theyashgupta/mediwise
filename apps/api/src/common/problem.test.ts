import { Hono } from "hono";
import { expect, test } from "vitest";
import { AppError } from "./errors.js";
import { handleError, problem } from "./problem.js";
import { idParamsSchema, validate } from "./validate.js";

const app = new Hono()
  .get("/report", () => {
    throw new AppError(404, "We could not find this report", { code: "missing" });
  })
  .get("/private", (c) => problem(c, 401, "Unauthorized", "Sign in to continue."))
  .get("/unknown", () => {
    throw new Error("private");
  })
  .post("/", validate("json", idParamsSchema), (c) => c.json(c.req.valid("json")))
  .notFound((c) => problem(c, 404, "Not Found"))
  .onError(handleError);

const hi = { "Accept-Language": "hi" };

test.each([
  [
    "/report",
    404,
    { title: "We could not find this report", code: "missing" },
    { title: "हमें यह रिपोर्ट नहीं मिली।", code: "missing" },
  ],
  [
    "/private",
    401,
    { title: "Unauthorized", detail: "Sign in to continue." },
    { title: "साइन इन ज़रूरी है।", detail: "आगे बढ़ने के लिए साइन इन करें।" },
  ],
  ["/missing", 404, { title: "Not Found" }, { title: "नहीं मिला" }],
  ["/unknown", 500, { title: "Internal Server Error" }, { title: "सर्वर में गड़बड़ी हुई।" }],
] as const)("%s returns a problem in the requested language", async (path, status, en, hindi) => {
  const english = await app.request(path);
  const translated = await app.request(path, { headers: hi });
  expect(english.status).toBe(status);
  expect(translated.status).toBe(status);
  expect(await english.json()).toEqual({ type: "about:blank", status, ...en });
  expect(await translated.json()).toEqual({ type: "about:blank", status, ...hindi });
});

test("malformed JSON returns the Hono error in the requested language", async () => {
  const init = { method: "POST", body: "{", headers: { "Content-Type": "application/json" } };
  const english = await app.request("/", init);
  const hindi = await app.request("/", { ...init, headers: { ...init.headers, ...hi } });
  expect(await english.json()).toMatchObject({
    status: 400,
    title: "Malformed JSON in request body",
  });
  expect(await hindi.json()).toMatchObject({ status: 400, title: "अनुरोध में JSON सही नहीं है।" });
});
