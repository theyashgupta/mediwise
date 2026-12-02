import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

const css = readFileSync(join(import.meta.dirname, "globals.css"), "utf8");

/**
 * Returns the body of every keyframes block in the stylesheet, by name.
 */
function keyframes() {
  return Object.fromEntries(
    [...css.matchAll(/@keyframes ([\w-]+) \{([\s\S]*?)\n\}/g)].map((match) => [
      match[1],
      match[2] ?? "",
    ]),
  );
}

test("no keyframe animates a filter or a background position", () => {
  const bodies = Object.values(keyframes());
  expect(bodies.length).toBeGreaterThan(0);
  expect(bodies.join("\n")).not.toMatch(/filter|background-position/);
});

test("reveals use the observer, never a view() timeline", () => {
  expect(css).not.toMatch(/animation-timeline:\s*view\(\);/);
  expect(css).toMatch(/\[data-reveal="hidden"\]\s*\{\s*opacity: 0;\s*transform: translateY/);
});

test("paused motion, reduced motion and print show every hidden reveal", () => {
  expect(css).toMatch(/:root\[data-motion="paused"\] \[data-reveal="hidden"\] \{\s*opacity: 1;/);
  const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
  expect(reduced).toMatch(/\[data-reveal="hidden"\] \{\s*opacity: 1;/);
  expect(css).toMatch(
    /@media print \{\s*\[data-reveal="hidden"\] \{\s*opacity: 1;\s*transform: none;\s*transition: none;/,
  );
});

test("the story has no pin or scroll timeline rules and skips rendering offscreen", () => {
  expect(css).not.toMatch(/view-timeline|timeline-scope|sticky/);
  expect(css).toMatch(
    /\.story-section \{\s*content-visibility: auto;\s*contain-intrinsic-size: auto \d+px/,
  );
});

test("no rule promises a long-running transform layer", () => {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, "");
  expect(bare).not.toMatch(/will-change/);
});

test("the vignette line draw moves the dash offset only", () => {
  expect(keyframes().draw?.match(/[\w-]+(?=:)/g)).toEqual(["stroke-dashoffset"]);
});

test("nothing on the page loops: no infinite animation and no hero or marquee keyframes", () => {
  expect(css).not.toMatch(/infinite/);
  expect(Object.keys(keyframes()).filter((name) => /drift|lab-|marquee|turn-/.test(name))).toEqual(
    [],
  );
});

test("the story screens crossfade and the phone does not turn", () => {
  expect(css).toMatch(/\.story-screen \{\s*transition: opacity 300ms/);
  expect(css).not.toMatch(/rotateY|story-phone/);
});
