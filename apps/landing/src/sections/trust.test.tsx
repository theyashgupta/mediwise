import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Trust } from "./trust";

test("the trust block lists five items and links to the security page", () => {
  const html = renderToStaticMarkup(<Trust locale="hi" />);
  expect(html.match(/<li /g)).toHaveLength(5);
  expect(html).toContain('href="/hi/security"');
});

test("the trust icons are muted and no title is semibold", () => {
  const html = renderToStaticMarkup(<Trust locale="en" />);
  expect(html.match(/<svg[^>]*text-muted-foreground/g)).toHaveLength(5);
  expect(html).not.toMatch(/text-primary|font-semibold|data-reveal/);
});
