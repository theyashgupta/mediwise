import { existsSync } from "node:fs";
import { expect, test } from "vitest";
import { locales } from "@/config/messages";
import { type ScreenName, screenSrc } from "./phone";

const names: ScreenName[] = [
  "report",
  "upload",
  "marker",
  "trends",
  "alert",
  "findings",
  "move-first",
];

test("every app screen exists in both themes for each language", () => {
  for (const locale of locales)
    for (const name of names)
      for (const theme of ["light", "dark"] as const)
        expect(
          existsSync(new URL(`../../public${screenSrc(locale, name, theme)}`, import.meta.url)),
        ).toBe(true);
});
