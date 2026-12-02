import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { messages } from "@/config/messages";
import { facts } from "@/lib/facts";
import { Hero } from "./hero";

const html = renderToStaticMarkup(<Hero locale="en" />);

test("the lab glassware is two still pieces, hidden from assistive technology, with no text", () => {
  const layer = html.slice(
    html.indexOf('<div aria-hidden="true" class="pointer-events-none'),
    html.indexOf('<div class="phone'),
  );
  expect(layer.match(/<svg /g)).toHaveLength(2);
  expect(layer.replace(/<[^>]+>/g, "").trim()).toBe("");
  expect(html).not.toMatch(/hero-lab-(wave|rise|drip|item)|hero-blob|hero-line|animate-/);
});

test("every glassware clip path has its own id", () => {
  const ids = [...html.matchAll(/<clipPath id="([^"]+)"/g)].map((match) => match[1]);
  expect(ids.length).toBe(4);
  expect(new Set(ids).size).toBe(ids.length);
});

test("the hero image loads first and nothing in the hero reveals or animates", () => {
  expect(html).toContain('fetchPriority="high"');
  expect(html).not.toMatch(/data-reveal|hero-motion|aria-pressed/);
});

test("each page shows the app screen captured in its own language", () => {
  const hindi = renderToStaticMarkup(<Hero locale="hi" />);
  expect(html).toContain('srcSet="/screens/report-dark.webp"');
  expect(html).toContain('src="/screens/report-light.webp"');
  expect(hindi).toContain('srcSet="/screens/hi/report-dark.webp"');
  expect(hindi).toContain('src="/screens/hi/report-light.webp"');
});

test("below 1024 px the phone moves after the facts row, so a phone screen shows text first", () => {
  expect(html).toMatch(/class="relative order-last [^"]*lg:order-none[^"]*"><div aria-hidden/);
  expect(html).toMatch(/<dl class="[^"]*lg:col-span-2/);
});

test("the facts row shows five counts from the code, each once, in both languages", () => {
  for (const locale of ["en", "hi"] as const) {
    const t = messages[locale].hero.callouts;
    const page = renderToStaticMarkup(<Hero locale={locale} />);
    const values = [
      t.files(facts.maxFiles),
      t.fileTypes(facts.fileTypes),
      t.markers(facts.markers),
      t.patterns(facts.patterns),
      t.sources(facts.sources),
    ];
    expect([...page.matchAll(/<dd [^>]*>([^<]+)<\/dd>/g)].map((match) => match[1])).toEqual(values);
  }
});

test("the hero copy renders in both languages, with no label above the headline and no closing stop", () => {
  for (const locale of ["en", "hi"] as const) {
    const t = messages[locale].hero;
    const page = renderToStaticMarkup(<Hero locale={locale} />);
    for (const text of [t.title, t.body, t.callouts.filesLabel, t.callouts.markersLabel]) {
      expect(page).toContain(text);
    }
    expect(t.title).not.toMatch(/[.।]$/);
    expect(page).not.toMatch(/uppercase/);
  }
});
