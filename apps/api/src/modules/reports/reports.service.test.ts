import { policyVersion, reportStatuses } from "@mediwise/shared";
import { expect, test, vi } from "vitest";
import { createReport, deleteReport, isUnfinished, markReportUploaded } from "./reports.service.js";

const edge = vi.hoisted(() => {
  const queued = new Set<string>();
  const drop = async () => {
    queued.add("file");
    return { deletedCount: 1 };
  };
  const findReportById = vi.fn(async () => ({ status: "draft" }));
  return { queued, drop, remove: vi.fn(), findReportById };
});

vi.mock("./reports.repo.js", () => ({
  findReportById: edge.findReportById,
  listReportFiles: async () => [{ storagePath: "owner/id/0.pdf", size: 1 }],
  queueDraftReport: async () => {},
  deleteReport: edge.drop,
  deleteDraftsCreatedBefore: edge.drop,
  insertDraftReport: async () => {},
}));

vi.mock("../profiles/profiles.repo.js", () => ({
  findProfileById: async () => ({ id: "profile" }),
}));

vi.mock("../consents/consents.repo.js", () => ({
  listConsentsByUser: async () => [{ kind: "health_data", policyVersion, withdrawnAt: null }],
}));

vi.mock("../storage-deletions/storage-deletions.repo.js", () => ({
  listRemovablePaths: async (after?: string) => (after ? [] : [...edge.queued]),
  finishDeletions: async () => {},
}));

vi.mock("../../lib/storage.js", () => ({
  remove: edge.remove,
  list: async () => [{ name: "0.pdf", metadata: { size: 1 } }],
  createSignedUploadUrl: async () => ({ signedUrl: "https://storage/upload" }),
}));

test.each(["report", "stale draft"])(
  "%s deletion survives a storage outage and the next drain retries",
  async (kind) => {
    edge.queued.clear();
    const objects = new Set(["file"]);
    edge.remove
      .mockRejectedValueOnce(new Error("offline"))
      .mockImplementation(async (paths: string[]) => paths.forEach((p) => objects.delete(p)));
    if (kind === "report") await deleteReport("owner", "id");
    else {
      await createReport("owner", {
        profileId: "profile",
        files: [{ name: "report.pdf", mime: "application/pdf", size: 1024 }],
      });
    }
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

test("a complete upload that stays a draft after confirmation requires a new upload", async () => {
  await expect(markReportUploaded("owner", "id")).rejects.toMatchObject({
    status: 409,
    message: "This upload is too old. Upload the report again.",
  });
});

test.each(["queued", "done"])(
  "confirmation succeeds when another request already moved the draft to %s",
  async (status) => {
    edge.findReportById
      .mockResolvedValueOnce({ status: "draft" })
      .mockResolvedValueOnce({ status });
    expect(await markReportUploaded("owner", "id")).toMatchObject({ status });
  },
);
