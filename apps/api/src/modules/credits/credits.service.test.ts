import { beforeEach, expect, test, vi } from "vitest";

const edge = vi.hoisted(() => ({
  held: 0,
  balance: 0,
  pages: [] as { users: { id: string; email?: string }[] }[],
  error: null as Error | null,
  grants: [] as { userId: string; delta: number; note: string }[],
}));

vi.mock("../../lib/supabase.js", () => ({
  supabase: {
    auth: {
      admin: {
        listUsers: async ({ page }: { page: number }) => ({
          data: edge.pages[page - 1] ?? { users: [] },
          error: edge.error,
        }),
      },
    },
  },
}));
vi.mock("./credits.repo.js", () => ({
  debitReportCredit: async (
    _reportId: string,
    isHeld: (held: number) => boolean,
    insufficientBalance: (balance: number) => boolean,
  ) => {
    if (isHeld(edge.held)) return true;
    if (insufficientBalance(edge.balance)) return false;
    edge.balance--;
    return true;
  },
  refundReportCredit: async (_reportId: string, skipRefund: (held: number) => boolean) => {
    if (!skipRefund(edge.held)) edge.balance++;
  },
  insertGrant: async (userId: string, delta: number, note: string) => {
    edge.grants.push({ userId, delta, note });
  },
}));

const { findUserIdByEmail } = await import("../../lib/supabase-users.js");
const { assertCanRetryReport, chargeReport, grantCredits, refundReport } =
  await import("./credits.service.js");

test("a retry counts waiting reports toward the daily limit of ten reads", () => {
  expect(() => assertCanRetryReport(8, 1)).not.toThrow();
  expect(() => assertCanRetryReport(9, 1)).toThrow(
    expect.objectContaining({
      status: 429,
      message: "You reached the limit of 10 report reads in one day. Try again tomorrow.",
    }),
  );
  expect(() => assertCanRetryReport(11, 0)).toThrow();
});

/** Makes a full page of 1000 accounts, so the lookup asks for the next page. */
function fullPage(prefix: string) {
  return {
    users: Array.from({ length: 1000 }, (_, i) => ({
      id: `${prefix}-${i}`,
      email: `${prefix}${i}@example.com`,
    })),
  };
}

beforeEach(() => {
  edge.balance = 0;
  edge.held = 0;
  edge.pages = [];
  edge.error = null;
  edge.grants = [];
});

test("a grant finds the account on a later page by its email in any case and adds the credits", async () => {
  edge.pages = [fullPage("a"), { users: [{ id: "user-1", email: "Arjun.Demo@example.com" }] }];

  expect(await grantCredits("  arjun.demo@EXAMPLE.com ", 3, "beta tester")).toBe("user-1");
  expect(edge.grants).toEqual([{ userId: "user-1", delta: 3, note: "beta tester" }]);
});

test("an email that no account has fails after the last page", async () => {
  edge.pages = [fullPage("a"), { users: [{ id: "user-1" }] }];

  await expect(findUserIdByEmail("nobody@example.com")).rejects.toThrow(
    "No account has the email nobody@example.com",
  );
});

test("a Supabase error stops the lookup", async () => {
  edge.error = new Error("service unavailable");

  await expect(findUserIdByEmail("arjun.demo@example.com")).rejects.toThrow("service unavailable");
});

test("a retry reuses a held credit even with no balance left", async () => {
  edge.held = -1;
  expect(await chargeReport("report")).toBe(true);
  expect(edge.balance).toBe(0);
});

test("a new read requires a credit and can use the last one", async () => {
  await expect(chargeReport("report")).rejects.toThrow("You have no report credits left.");
  edge.balance = 1;
  expect(await chargeReport("report")).toBe(true);
  expect(edge.balance).toBe(0);
});

test("a refund restores a held credit only while the report has a net debit", async () => {
  edge.held = -1;
  await refundReport("report");
  expect(edge.balance).toBe(1);
  edge.held = 0;
  await refundReport("report");
  expect(edge.balance).toBe(1);
});
