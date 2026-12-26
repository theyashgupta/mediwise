/** @vitest-environment jsdom */
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { ReportDetail } from "../types";
import { DeleteReportDialog } from "./delete-report-dialog";
import { ReportToolbar } from "./report-toolbar";

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const detail: ReportDetail = {
  id: "report-1",
  profileId: "profile-1",
  status: "failed",
  error: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  header: {
    title: "Sample report",
    titleEdited: false,
    labName: null,
    collectedAt: null,
    reportedAt: null,
    dateAmbiguous: false,
    markerCount: 0,
    score: null,
    tier: null,
    coverage: { measured: 0, core: 16, pct: null },
    capped: false,
    formula: "",
  },
  verdict: null,
  note: null,
  moveFirst: [],
  categories: [],
  derived: [],
  unmapped: [],
  followUps: [],
  unmeasured: [],
  patterns: [],
  doctorQuestions: [],
  narrative: null,
  findings: [],
  settled: [],
  studies: [],
  labs: [],
  files: { otherDocuments: [], images: [], duplicates: [], identityRemoved: false },
  links: [],
};

function ReportToolbarHarness() {
  const [open, setOpen] = useState(false);
  const focusTitleRef = useRef(false);
  return (
    <TooltipProvider>
      <ReportToolbar
        detail={detail}
        reportId={detail.id}
        assistantOn={false}
        title={<input id="report-title" defaultValue={detail.header.title ?? ""} />}
        share={null}
        focusTitleRef={focusTitleRef}
        onRename={vi.fn()}
        onDelete={() => setOpen(true)}
      />
      <DeleteReportDialog open={open} deleting={false} onConfirm={vi.fn()} onOpenChange={setOpen} />
    </TooltipProvider>
  );
}

test("Escape closes Delete report and returns focus to More actions", async () => {
  const user = userEvent.setup();
  render(<ReportToolbarHarness />);
  const button = screen.getByRole("button", { name: "More actions" });
  button.focus();
  await user.keyboard("{Enter}");
  const deleteReport = await screen.findByRole("menuitem", { name: "Delete report" });
  await user.keyboard("{End}");
  await waitFor(() => expect(document.activeElement).toBe(deleteReport));
  await user.keyboard("{Enter}");

  expect(await screen.findByRole("dialog", { name: "Delete this report?" })).toBeTruthy();
  expect(screen.queryByRole("menu", { hidden: true })).toBeNull();
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog", { hidden: true })).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(button));
});

test("choosing Rename with the keyboard moves focus to the report title", async () => {
  const user = userEvent.setup();
  render(<ReportToolbarHarness />);
  const button = screen.getByRole("button", { name: "More actions" });
  const title = screen.getByRole("textbox");
  button.focus();
  await user.keyboard("{Enter}");
  const rename = await screen.findByRole("menuitem", { name: /^Rename/ });
  await waitFor(() => expect(document.activeElement).toBe(rename));
  await user.keyboard("{Enter}");

  await waitFor(() => expect(screen.queryByRole("menu", { hidden: true })).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(title));
  expect(document.activeElement).not.toBe(button);
});
