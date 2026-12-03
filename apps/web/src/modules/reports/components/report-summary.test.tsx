import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { messages } from "@/config/messages";
import type { ReportDetail } from "../types";
import { ReportSummary } from "./report-summary";

const header = {
  title: "29 Mar 2025 · blood panel (109 markers)",
  score: 89,
  tier: "platinum",
  coverage: { measured: 14, core: 16, pct: 88 },
  capped: false,
  formula: "",
} as unknown as ReportDetail["header"];
const hint = messages.en.report.summary.verdictHint;

const render = (verdict: string | null) =>
  renderToStaticMarkup(
    <TooltipProvider>
      <ReportSummary header={header} verdict={verdict} />
    </TooltipProvider>,
  );

test("a verdict with a marker count explains which markers it counts", () => {
  const html = render(
    "67 of 81 markers sit in your calibrated ranges. Urine albumin is the one to move first.",
  );
  expect(html).toContain(hint);
});

test("a verdict without a number and a report without a verdict show no hint", () => {
  expect(
    render("We could not check any marker on this report against a calibrated range."),
  ).not.toContain(hint);
  expect(render(null)).not.toContain(hint);
});
