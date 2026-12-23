/** @vitest-environment jsdom */
import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { messages } from "@/config/messages";
import { contact } from "../config/policies";
import { fakeNetwork, renderApp, resetApp } from "@/test/render-app";

vi.setConfig({ testTimeout: 15_000 });

afterEach(resetApp);

const t = messages.en;

const toggle = (name: string) => screen.getByRole("button", { name, hidden: true });
const expanded = (name: string) => toggle(name).getAttribute("aria-expanded");

test("the privacy policy opens as heading buttons, with every section and regional notice collapsed", async () => {
  fakeNetwork({});
  await renderApp("/privacy");

  const heading = await screen.findByRole("heading", { level: 2, name: "Cookies" });
  expect(screen.queryByRole("navigation", { name: "On this page" })).toBeNull();
  const cookies = within(heading).getByRole("button", { name: "Cookies" });
  expect(cookies.getAttribute("aria-expanded")).toBe("false");
  const panel = document.getElementById(cookies.getAttribute("aria-controls")!);
  expect(panel?.getAttribute("hidden")).toBe("until-found");
  expect(panel?.textContent).toContain("third-party cookies");

  const unitedStates = within(
    screen.getByRole("heading", { level: 3, name: "United States", hidden: true }),
  ).getByRole("button", { hidden: true });
  expect(unitedStates.getAttribute("aria-expanded")).toBe("false");
  expect(
    document.getElementById(unitedStates.getAttribute("aria-controls")!)?.textContent,
  ).toContain("My Health My Data Act");
  expect(document.querySelector("main details, main summary")).toBeNull();
});

test("a heading button opens and closes its section", async () => {
  fakeNetwork({});
  await renderApp("/privacy");

  await userEvent.click(await screen.findByRole("button", { name: "Cookies" }));
  expect(expanded("Cookies")).toBe("true");
  expect(screen.getByText(/third-party cookies/).closest("[hidden]")).toBeNull();

  await userEvent.click(toggle("Cookies"));
  expect(expanded("Cookies")).toBe("false");
});

test("browser find opens the closed section that holds the matched text", async () => {
  fakeNetwork({});
  await renderApp("/privacy");
  const cookies = await screen.findByRole("button", { name: "Cookies" });
  const panel = document.getElementById(cookies.getAttribute("aria-controls")!)!;

  act(() => {
    panel.dispatchEvent(new Event("beforematch"));
  });

  expect(cookies.getAttribute("aria-expanded")).toBe("true");
  expect(panel.hasAttribute("hidden")).toBe(false);
});

test("a URL hash opens the section that holds the target", async () => {
  fakeNetwork({});
  await renderApp("/privacy#washington");

  await screen.findByRole("heading", { level: 2, name: "Cookies" });
  expect(expanded("United States")).toBe("true");
  expect(expanded("Where you live")).toBe("true");
  expect(expanded("Cookies")).toBe("false");
});

test("a URL hash with a bare percent sign opens no section and does not break the page", async () => {
  fakeNetwork({});
  await renderApp("/privacy#50%");

  expect(await screen.findByRole("heading", { level: 2, name: "Cookies" })).toBeTruthy();
  expect(expanded("Cookies")).toBe("false");
});

test("every closed section and notice opens for print and closes again after it", async () => {
  fakeNetwork({});
  await renderApp("/privacy");
  await screen.findByRole("heading", { level: 2, name: "Cookies" });
  const hidden = () => document.querySelectorAll("main [hidden]").length;
  expect(hidden()).toBeGreaterThan(0);

  act(() => {
    window.dispatchEvent(new Event("beforeprint"));
  });
  expect(hidden()).toBe(0);
  expect(expanded("United States")).toBe("true");

  act(() => {
    window.dispatchEvent(new Event("afterprint"));
  });
  expect(expanded("United States")).toBe("false");
  expect(hidden()).toBeGreaterThan(0);
});

test("the refund policy keeps its short sections open", async () => {
  fakeNetwork({});
  await renderApp("/refunds");

  await screen.findByRole("heading", { level: 2, name: "How to ask for a refund" });
  expect(screen.queryByRole("button", { expanded: false })).toBeNull();
  expect(document.querySelector("main [hidden]")).toBeNull();
});

test("the Washington link opens the United States notice", async () => {
  fakeNetwork({});
  await renderApp("/privacy");

  await userEvent.click(
    await screen.findByRole("link", { name: t.payments.policy.washingtonLink }),
  );

  expect(expanded("United States")).toBe("true");
  expect(expanded("Where you live")).toBe("true");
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
  expect(
    within(footers[0]!).getByText(
      `© ${new Date().getFullYear()} MediWise. MediWise is a brand of ${contact.businessName}.`,
    ),
  ).toBeTruthy();
});

test("a visitor can reach account deletion from the privacy policy", async () => {
  fakeNetwork({});
  await renderApp("/privacy", { signedIn: false });
  await userEvent.click(await screen.findByRole("link", { name: "Delete your MediWise account" }));
  expect(await screen.findByRole("heading", { name: "Delete your MediWise account" })).toBeTruthy();
  expect(screen.getByRole("link", { name: contact.email }).getAttribute("href")).toBe(
    `mailto:${contact.email}`,
  );
  expect(screen.getByRole("main").textContent).toContain("at least one year");
});
