import type { TransformedToken } from "style-dictionary/types";
import { expect, test } from "vitest";
import { cssFormat } from "./formats.ts";

function shadow(theme: "light" | "dark", blur: number) {
  const zero = { value: 0, unit: "px" };
  const layer = {
    color: { colorSpace: "oklch", components: [0, 0, 0] },
    offsetX: zero,
    offsetY: zero,
    blur: { value: blur, unit: "px" },
    spread: zero,
  };
  return {
    path: ["shadow", theme, "card"],
    $type: "shadow",
    $value: layer,
    original: { $value: layer },
  } as TransformedToken;
}

test("a themed token requires a dark value", () => {
  expect(() => cssFormat([shadow("light", 4)])).toThrow("shadow.light.card has no dark value");
});

test("light and dark shadows must have the same blur radius", () => {
  expect(() => cssFormat([shadow("light", 4), shadow("dark", 8)])).toThrow(
    "shadow.light.card: light and dark shadows must share their geometry",
  );
});
