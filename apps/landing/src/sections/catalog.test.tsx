import { derived, markers } from "@mediwise/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { catalogGroups } from "@/lib/facts";
import { MarkerCatalog } from "./catalog";

const escape = (text: string) => renderToStaticMarkup(<>{text}</>);

test("the catalog shows every category label and every name in both languages", () => {
  for (const locale of ["en", "hi"] as const) {
    const html = renderToStaticMarkup(<MarkerCatalog locale={locale} />);
    const groups = catalogGroups(locale);
    expect(html.match(/<dt /g)).toHaveLength(groups.length);
    for (const group of groups) {
      expect(html).toContain(escape(group.label));
      expect(html).toContain(escape(group.names.join(", ")));
    }
  }
});

test("the catalog is a still list with no marquee, animation or pills", () => {
  const html = renderToStaticMarkup(<MarkerCatalog locale="en" />);
  const classes = [...html.matchAll(/class="([^"]*)"/g)].flatMap((match) =>
    (match[1] ?? "").split(" "),
  );
  expect(classes.filter((name) => /marquee|animat|rounded-full/.test(name))).toEqual([]);
  expect(html).not.toContain("<button");
});

test("the catalog shows only marker names from the engine catalog", () => {
  const known = new Set(
    [...markers, ...derived].flatMap((marker) => [marker.name, marker.shortName]),
  );
  const names = catalogGroups("en").flatMap((group) => group.names);
  expect(names.length).toBeGreaterThan(40);
  expect(names.filter((name) => !known.has(name))).toEqual([]);
});
