import { expect, test } from "vitest";
import { links } from "./catalog.js";

test("the kidney stone link asks which kidney tests to repeat", () => {
  expect(links.find(({ key }) => key === "kidney_stone_on_scan")?.whatToDo).toBe(
    "Speak with your doctor about the scan result. Ask which kidney tests to repeat.",
  );
});
