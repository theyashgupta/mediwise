import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { FormError } from "./form-error";

test("a form error renders the message in an alert paragraph", () => {
  expect(renderToStaticMarkup(<FormError message="Enter a name." />)).toBe(
    '<p role="alert" class="text-sm text-destructive">Enter a name.</p>',
  );
});

test("an empty or omitted message renders nothing", () => {
  expect(renderToStaticMarkup(<FormError message="" />)).toBe("");
  expect(renderToStaticMarkup(<FormError />)).toBe("");
});
