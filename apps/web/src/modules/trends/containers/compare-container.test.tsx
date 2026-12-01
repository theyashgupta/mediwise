/** @vitest-environment jsdom */
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { messages } from "@/config/messages";
import { familyNetwork, renderApp, resetApp } from "@/test/render-app";

vi.setConfig({ testTimeout: 15_000 });

const report = (id: string, collectedAt: string) => ({
  id,
  title: null,
  fileName: `${id}.pdf`,
  collectedAt,
  createdAt: `${collectedAt}T08:00:00Z`,
});

const row = (name: string, statusA: string, statusB: string, verdictChange: string) => ({
  markerKey: name.toLowerCase(),
  name,
  unit: "mg/dL",
  precision: 0,
  valueA: 100,
  valueB: 120,
  statusA,
  statusB,
  change: { absolute: 20, percent: 20 },
  verdictChange,
});

afterEach(resetApp);

test("compare starts with the changed rows only, and Show all adds the unchanged rows", async () => {
  const a = report("a", "2024-03-09");
  const b = report("b", "2025-03-29");
  familyNetwork({
    "GET /compare": () => ({
      reports: [b, a],
      a,
      b,
      summary: { improved: 0, worsened: 1, same: 2, new: 0, gone: 0 },
      groups: [
        {
          key: "lipids",
          label: "Cholesterol and lipids",
          rows: [
            row("Triglycerides", "optimal", "risk", "worsened"),
            row("Cholesterol", "optimal", "optimal", "same"),
          ],
        },
        { key: "kidney", label: "Kidney", rows: [row("Creatinine", "optimal", "optimal", "same")] },
      ],
    }),
  });
  await renderApp("/compare");

  expect(await screen.findByRole("link", { name: "Triglycerides" })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Cholesterol" })).toBeNull();
  expect(screen.queryByText("Kidney")).toBeNull();

  await userEvent.click(screen.getByRole("button", { name: messages.en.common.showAll(3) }));

  expect(screen.getByRole("link", { name: "Cholesterol" })).toBeTruthy();
  expect(screen.getByText("Kidney")).toBeTruthy();
  expect(screen.getByRole("button", { name: messages.en.trends.compare.changedOnly })).toBeTruthy();
});
