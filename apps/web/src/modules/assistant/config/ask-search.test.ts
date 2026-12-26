import { expect, test } from "vitest";
import { z } from "zod";
import { validateAskSearch } from "./ask-search";

test("a valid report stays selected and the question is limited to 500 characters", () => {
  const report = "00000000-0000-4000-8000-0000000000c1";
  const q = "a".repeat(500);
  expect(validateAskSearch({ report, q: q + "b" })).toEqual({ report, q });
});

test("invalid report IDs and empty or non-string questions are ignored", () => {
  for (const q of ["", 3]) {
    expect(validateAskSearch({ report: "invalid", q })).toStrictEqual({
      report: undefined,
      q: undefined,
    });
  }
});

const original = z.object({
  report: z.uuid().optional().catch(undefined),
  q: z
    .string()
    .transform((q) => q.slice(0, 500) || undefined)
    .optional()
    .catch(undefined),
});

const inputs = [
  {},
  { extra: true },
  { report: undefined, q: undefined },
  { report: null, q: [] },
  { report: "00000000-0000-0000-0000-000000000000", q: "" },
  { report: "ffffffff-ffff-ffff-ffff-ffffffffffff", q: " " },
  { report: "FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF" },
  { report: "AAAA0000-0000-8000-B000-000000000000", q: "a".repeat(501) },
  { report: "00000000-0000-9000-8000-000000000000" },
  { report: "00000000-0000-4000-7000-000000000000" },
  null,
  [],
  false,
];

test.each(inputs.map((input) => ({ input })))("ask search matches Zod for case %#", ({ input }) => {
  const result = original.safeParse(input);
  if (result.success) expect(validateAskSearch(input)).toStrictEqual(result.data);
  else expect(() => validateAskSearch(input)).toThrow();
});
