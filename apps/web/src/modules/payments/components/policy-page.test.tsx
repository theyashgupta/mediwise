/** @vitest-environment jsdom */
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { messages } from "@/config/messages";
import { fakeNetwork, renderApp, resetApp } from "@/test/render-app";

/** Each test renders the whole app, and the first one loads its route, which can pass 5 s on a loaded 8 GB Mac. */
vi.setConfig({ testTimeout: 15_000 });

afterEach(resetApp);

const t = messages.en;

test("the privacy policy lists its sections at the top and keeps the regional notices collapsed", async () => {
  fakeNetwork({});
  await renderApp("/privacy");

  const contents = await screen.findByRole("navigation", { name: t.payments.policy.contents });
  const links = within(contents).getAllByRole("link");
  expect(links.map((link) => link.textContent)).toContain("Where you live");
  expect(links.map((link) => link.textContent)).not.toContain("India");
  expect(within(contents).getByRole("link", { name: "Cookies" }).getAttribute("href")).toBe(
    "#cookies",
  );
  expect(document.getElementById("cookies")?.textContent).toContain("third-party cookies");

  const unitedStates = screen.getByText("United States").closest("details");
  expect(unitedStates?.open).toBe(false);
  expect(unitedStates?.textContent).toContain("My Health My Data Act");
});

test("the Washington link opens the United States notice", async () => {
  fakeNetwork({});
  await renderApp("/privacy");

  await userEvent.click(
    await screen.findByRole("link", { name: t.payments.policy.washingtonLink }),
  );

  expect(document.getElementById("washington")?.closest("details")?.open).toBe(true);
});

test("a policy page has one footer with the disclaimer and the policy links", async () => {
  fakeNetwork({});
  await renderApp("/terms");

  const footers = await screen.findAllByRole("contentinfo");
  expect(footers).toHaveLength(1);
  expect(within(footers[0]!).getByText(t.common.disclaimer)).toBeTruthy();
  for (const page of ["terms", "privacy", "refunds", "contact"] as const) {
    expect(
      within(footers[0]!).getByRole("link", { name: t.payments.policyLinks[page] }),
    ).toBeTruthy();
  }
  expect(within(footers[0]!).queryByText(/brand of/)).toBeNull();
});
