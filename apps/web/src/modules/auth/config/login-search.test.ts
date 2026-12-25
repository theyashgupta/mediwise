import { expect, test } from "vitest";
import { z } from "zod";
import { loginSearchSchema } from "./login-search";

const original = z.object({ next: z.string().optional(), error: z.string().optional() });

const inputs = [
  {},
  { next: "/reports", extra: true },
  { error: "", next: undefined },
  { error: undefined },
  { next: 42 },
  { error: null },
  { next: [], error: "invalid" },
  null,
  [],
  "login",
];

test.each(inputs.map((input) => ({ input })))(
  "login search matches Zod for case %#",
  ({ input }) => {
    const result = original.safeParse(input);
    if (result.success) expect(loginSearchSchema(input)).toStrictEqual(result.data);
    else expect(() => loginSearchSchema(input)).toThrow();
  },
);
