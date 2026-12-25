import { reportStatuses } from "@mediwise/shared";
import { expect, test, vi } from "vitest";
import { deleteReport, isUnfinished, listReports } from "./reports.service.js";

const edge = vi.hoisted(() => {
  const queued = new Set<string>();
  const drop = async () => {
    queued.add("file");
    return { deletedCount: 1 };
  };
  return { queued, drop, remove: vi.fn() };
});

vi.mock("./reports.repo.js", () => ({
  findReportById: async () => ({ status: "draft" }),
  deleteReport: edge.drop,
  deleteDraftsCreatedBefore: edge.drop,
  listReportsByProfile: async () => [],
}));

vi.mock("../storage-deletions/storage-deletions.repo.js", () => ({
  listRemovablePaths: async (after?: string) => (after ? [] : [...edge.queued]),
  finishDeletions: async () => {},
}));

vi.mock("../../lib/storage.js", () => ({ remove: edge.remove }));

test.each(["report", "stale draft"])(
  "%s deletion survives a storage outage and the next drain retries",
  async (kind) => {
    edge.queued.clear();
    const objects = new Set(["file"]);
    edge.remove
      .mockRejectedValueOnce(new Error("offline"))
      .mockImplementation(async (paths: string[]) => paths.forEach((p) => objects.delete(p)));
    if (kind === "report") await deleteReport("owner", "id");
    else await listReports("owner", "profile");
    expect(objects.size).toBe(1);
    expect(edge.queued.has("file")).toBe(true);
    const { drainStorageDeletions } = await import("../storage-deletions/index.js");
    await drainStorageDeletions();
    expect(objects.size).toBe(0);
  },
);

test("only queued, paused and failed reports qualify for a refund check on deletion", () => {
  expect(reportStatuses.filter(isUnfinished)).toEqual(["queued", "paused", "failed"]);
});
