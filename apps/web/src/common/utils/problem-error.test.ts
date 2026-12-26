/** @vitest-environment jsdom */
import { setLocale } from "@/common/hooks/use-locale";
import { expect, test } from "vitest";
import { problemError } from "./problem-error";

const response = (status: number, body: unknown) => ({ status, json: async () => body });

test("a problem body becomes its title and detail", async () => {
  const error = await problemError(response(409, { title: "Conflict", detail: "Try again." }));
  expect(error.message).toBe("Conflict. Try again.");
});

test("a Hindi title and detail have only a space after the danda", async () => {
  const error = await problemError(
    response(401, { title: "साइन इन ज़रूरी है।", detail: "आगे बढ़ने के लिए साइन इन करें।" }),
  );
  expect(error.message).toBe("साइन इन ज़रूरी है। आगे बढ़ने के लिए साइन इन करें।");
});

test("a server error shows a plain message instead of the API title", async () => {
  const error = await problemError(response(500, { title: "Internal Server Error" }));
  expect(error.message).toBe("We could not complete this request. Try again in a few minutes.");
});

test("a 503 problem keeps the message the API wrote, and the error carries the status", async () => {
  const error = await problemError(
    response(503, { title: "We do not accept new reports at the moment. Try again later." }),
  );
  expect(error.message).toBe("We do not accept new reports at the moment. Try again later.");
  expect(error.status).toBe(503);
});

test("fallback errors use the language active at the time of failure", async () => {
  expect((await problemError(response(404, {}))).message).toBe("Something went wrong (HTTP 404)");
  try {
    await setLocale("hi");
    expect((await problemError(response(502, {}))).message).toBe(
      "हम आपका अनुरोध पूरा नहीं कर सके। कुछ मिनट बाद फिर से कोशिश करें।",
    );
    expect((await problemError(response(404, {}))).message).toBe("कुछ गड़बड़ हुई (HTTP 404)");
  } finally {
    await setLocale("en");
  }
});
