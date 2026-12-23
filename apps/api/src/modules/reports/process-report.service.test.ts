import sharp from "sharp";
import { beforeEach, expect, test, vi } from "vitest";
import { reportUsage } from "../extraction/index.js";
import { processReport, readReport } from "./process-report.service.js";

const edge = vi.hoisted(() => ({ create: vi.fn() }));

vi.mock("../../lib/anthropic.js", () => ({ anthropic: { messages: { create: edge.create } } }));

beforeEach(() => edge.create.mockReset());

test("each row keeps the printed value and unit beside the canonical value, and HbA1c in two units is one row with the other unit in its note", async () => {
  edge.create.mockResolvedValueOnce({
    content: [
      {
        type: "tool_use",
        id: "toolu_1",
        name: "record_extraction",
        input: {
          collectedAt: "2025-03-14",
          age: 46,
          panels: [
            {
              name: "U&E",
              rows: [
                ["Creatinine", 88.4, "umol/L", "59 - 104", 1],
                ["HbA1c", 6.5, "%", null, 1],
                ["HbA1c", 48, "mmol/mol", null, 1],
              ],
            },
          ],
        },
      },
    ],
    stop_reason: "tool_use",
    usage: { input_tokens: 10, output_tokens: 10 },
  });
  edge.create.mockResolvedValue({
    content: [],
    stop_reason: "end_turn",
    usage: { input_tokens: 1, output_tokens: 1 },
  });

  const read = await readReport(
    "report-1",
    [{ text: "U&E" }],
    { dateOfBirth: "1979-04-09", sex: "female", ancestry: "unknown" },
    reportUsage(),
  );

  expect(read.markerRows).toMatchObject([
    {
      markerKey: "creatinine",
      value: 1,
      unit: "mg/dL",
      printedValue: 88.4,
      printedUnit: "umol/L",
      labRangeLow: 0.67,
      labRangeHigh: 1.18,
    },
    {
      markerKey: "hba1c",
      value: 6.5,
      unit: "%",
      printedValue: 6.5,
      printedUnit: "%",
      note: "48 mmol/mol",
    },
  ]);
  expect(read.markerRows[1]?.status).not.toBeNull();
  expect(read.output.markers.filter((m) => m.markerKey === "hba1c")).toHaveLength(1);
});

test("the AU fixture stores one HbA1c row with the mmol/mol print kept as the alternate", async () => {
  edge.create.mockResolvedValueOnce({
    content: [
      {
        type: "tool_use",
        id: "toolu_1",
        name: "record_extraction",
        input: {
          collectedAt: "2025-03-14",
          age: 52,
          panels: [
            {
              name: "Biochemistry",
              rows: [
                ["HbA1c", "6.6 H", "%", "< 6.0", 1],
                ["HbA1c", "49 H", "mmol/mol", "< 42", 1],
                ["Glucose (fasting)", "6.4 H", "mmol/L", "3.0 - 6.0", 1],
                ["Urea", 6.2, "mmol/L", "2.5 - 8.0", 1],
                ["Creatinine", 81, "umol/L", "60 - 110", 1],
                ["eGFR (CKD-EPI 2021)", ">90", "mL/min/1.73m2", "> 60", 1],
                ["Uric acid", 0.38, "mmol/L", "0.20 - 0.42", 1],
                ["Calcium", 2.38, "mmol/L", "2.10 - 2.60", 1],
                ["Cholesterol", 5.1, "mmol/L", "< 5.5", 1],
                ["HDL cholesterol", 1.1, "mmol/L", "> 1.0", 1],
                ["LDL cholesterol", 3.2, "mmol/L", "< 3.5", 1],
                ["Triglycerides", "1.9 H", "mmol/L", "< 1.5", 1],
                ["Haemoglobin", 152, "g/L", "130 - 180", 1],
                ["Ferritin", 210, "ug/L", "30 - 500", 1],
              ],
            },
          ],
        },
      },
    ],
    stop_reason: "tool_use",
    usage: { input_tokens: 10, output_tokens: 10 },
  });
  edge.create.mockResolvedValue({
    content: [],
    stop_reason: "end_turn",
    usage: { input_tokens: 1, output_tokens: 1 },
  });

  const read = await readReport(
    "report-au",
    [{ text: "Wattle Creek Pathology" }],
    { dateOfBirth: "1972-11-03", sex: "male", ancestry: "unknown" },
    reportUsage(),
  );
  const keys = read.markerRows.map((row) => row.markerKey).filter(Boolean);

  expect(read.markerRows).toHaveLength(13);
  expect(new Set(keys).size).toBe(keys.length);
  expect(read.markerRows.filter((row) => row.markerKey === "hba1c")).toEqual([
    expect.objectContaining({
      value: 6.6,
      unit: "%",
      printedValue: 6.6,
      printedUnit: "%",
      labRangeHigh: 6,
      note: "49 mmol/mol",
    }),
  ]);
});

const files = vi.hoisted(() => ({
  raw: Buffer.alloc(0) as Buffer,
  known: false,
  queued: new Set<string>(),
  events: [] as string[],
  remove: vi.fn(),
}));

vi.mock("./reports.repo.js", () => ({
  findReportForProcessing: async () => ({
    id: "r",
    ownerUserId: "owner",
    profileId: "p",
    files: [{ id: "f", storagePath: "path", mime: "image/jpeg", sha256: "hash" }],
  }),
  updateReportStatus: async () => {},
  listProfileFileHashes: async () => (files.known ? ["hash"] : []),
  updateReportFile: async (_: string, row: { skipReason?: string }) => {
    if (!row.skipReason) return false;
    files.events.push(row.skipReason);
    files.queued.add("path");
    return true;
  },
}));

vi.mock("../../lib/storage.js", () => ({
  download: async () => files.raw,
  remove: files.remove,
}));

vi.mock("../storage-deletions/storage-deletions.repo.js", () => ({
  listRemovablePaths: async (after?: string) => (after ? [] : [...files.queued]),
  finishDeletions: async () => {},
}));

function classify(...pages: string[]) {
  edge.create.mockResolvedValueOnce({
    content: [{ type: "tool_use", id: "toolu_1", name: "classify_pages", input: { pages } }],
    stop_reason: "tool_use",
    usage: { input_tokens: 100, output_tokens: 10 },
  });
}
beforeEach(() => {
  files.known = false;
  files.events.length = 0;
  files.queued.clear();
  files.remove.mockReset().mockImplementation(async () => {
    files.events.push("remove");
  });
});

test.each(["identity", "duplicate"])(
  "%s files are marked before removal and retried after a storage outage",
  async (reason) => {
    files.raw = await sharp({
      create: { width: 40, height: 25, channels: 3, background: "#ffffff" },
    })
      .jpeg()
      .toBuffer();
    files.known = reason === "duplicate";
    if (!files.known) classify("identity_document");
    files.remove.mockImplementationOnce(async () => {
      files.events.push("failed");
      throw new Error("offline");
    });
    await expect(processReport("r", reportUsage())).rejects.toMatchObject({
      status: files.known ? 409 : 422,
    });
    expect(files.events).toEqual([reason, "failed"]);
    const { drainStorageDeletions } = await import("../storage-deletions/index.js");
    await drainStorageDeletions();
    expect(files.remove).toHaveBeenNthCalledWith(2, ["path"]);
  },
);
