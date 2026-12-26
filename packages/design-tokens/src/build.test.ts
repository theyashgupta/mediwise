import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { createDictionary } from "./build.ts";

test("the committed CSS matches the tokens", async () => {
  const [file] = await createDictionary().formatPlatform("css");
  const committed = readFileSync(file!.destination!, "utf8");
  expect(committed).toBe(file!.output);
});

test("the css output carries the rounder radius steps", async () => {
  const [file] = await createDictionary().formatPlatform("css");
  for (const line of [
    "--radius: 0.75rem;",
    "--radius-lg: 0.75rem;",
    "--radius-xl: 1rem;",
    "--radius-2xl: 1.5rem;",
  ]) {
    expect(String(file!.output)).toContain(line);
  }
});
