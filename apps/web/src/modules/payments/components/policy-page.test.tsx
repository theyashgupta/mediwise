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

test("the privacy policy opens as its section headings, with every section and regional notice collapsed", async () => {
  fakeNetwork({});
  await renderApp("/privacy");

  await screen.findByRole("heading", { level: 2, name: "Cookies" });
  expect(screen.queryByRole("navigation", { name: "On this page" })).toBeNull();
  const cookies = document.getElementById("cookies");
  expect(cookies?.tagName).toBe("DETAILS");
  expect((cookies as HTMLDetailsElement).open).toBe(false);
  expect(cookies?.textContent).toContain("third-party cookies");

  const unitedStates = screen.getByText("United States").closest("details");
  expect(unitedStates?.open).toBe(false);
  expect(unitedStates?.textContent).toContain("My Health My Data Act");
});

test("a URL hash opens the section that holds the target", async () => {
  fakeNetwork({});
  await renderApp("/privacy#washington");

  await screen.findByRole("heading", { level: 2, name: "Cookies" });
  const washington = document.getElementById("washington");
  expect(washington?.closest("details")?.open).toBe(true);
  expect(document.getElementById("where-you-live")).toHaveProperty("open", true);
  expect(document.getElementById("cookies")).toHaveProperty("open", false);
});

test("the refund policy keeps its short sections open", async () => {
  fakeNetwork({});
  await renderApp("/refunds");

  await screen.findByRole("heading", { level: 2, name: "How to ask for a refund" });
  expect(document.querySelector("main details")).toBeNull();
});

test("the Washington link opens the United States notice", async () => {
  fakeNetwork({});
  await renderApp("/privacy");

  await userEvent.click(
    await screen.findByRole("link", { name: t.payments.policy.washingtonLink }),
  );

  expect(document.getElementById("washington")?.closest("details")?.open).toBe(true);
  expect(document.getElementById("where-you-live")).toHaveProperty("open", true);
});

test("a policy page has one footer with the disclaimer, the policy links and the copyright line", async () => {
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
  expect(within(footers[0]!).getByText(`© ${new Date().getFullYear()} MediWise.`)).toBeTruthy();
});
