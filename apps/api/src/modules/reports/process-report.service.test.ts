import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import sharp from "sharp";
import { beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { ClaimLostError, ReadStoppedError } from "../../common/errors.js";
import { jobClaim } from "../../lib/job-claim.js";
import { log } from "../../middleware/logger.js";
import { reportUsage } from "../extraction/index.js";
import { processReport, readReport } from "./process-report.service.js";

const edge = vi.hoisted(() => ({ create: vi.fn() }));

vi.mock("../../lib/anthropic.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/anthropic.js")>()),
  anthropic: { messages: { create: edge.create } },
}));

beforeEach(() => {
  edge.create.mockReset();
});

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
  rows: [] as {
    id: string;
    storagePath: string;
    mime: string;
    sha256?: string;
    pageClasses?: string[];
  }[],
  raw: new Map<string, Buffer>(),
  skipped: new Map<string, string>(),
  saveErrors: new Map<string, Error>(),
  saveError: new TypeError("Save failed"),
  known: false,
  queued: new Set<string>(),
  events: [] as string[],
  saved: [] as string[],
  missing: false,
  downloads: 0,
  drains: 0,
  upload: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("./reports.repo.js", () => ({
  findReportForProcessing: async () => ({
    id: "r",
    ownerUserId: "owner",
    profileId: "p",
    files: files.rows,
  }),
  updateReportStatus: async () => {},
  listProfileFileHashes: async () => (files.known ? ["hash"] : []),
  updateReportFile: async (id: string, row: { skipReason?: string }) => {
    files.saved.push(id);
    if (files.missing) return false;
    const error = files.saveErrors.get(id);
    if (error) throw error;
    if (!row.skipReason) return true;
    files.skipped.set(id, row.skipReason);
    files.events.push(row.skipReason);
    files.queued.add(files.rows.find((file) => file.id === id)!.storagePath);
    return true;
  },
}));

vi.mock("../../lib/storage.js", () => ({
  download: async (path: string) => {
    files.downloads++;
    return files.raw.get(path);
  },
  upload: files.upload,
  remove: files.remove,
}));

vi.mock("../storage-deletions/storage-deletions.repo.js", () => ({
  queueStorageDeletion: async (path: string) => {
    files.queued.add(path);
  },
  listRemovablePaths: async (after?: string) => {
    if (after) return [];
    files.drains++;
    return [...files.queued];
  },
  finishDeletions: async () => {},
}));

beforeEach(() => {
  files.rows.length = 0;
  files.raw.clear();
  files.saved.length = 0;
  files.missing = false;
  files.downloads = 0;
  files.drains = 0;
  files.upload.mockReset();
  files.skipped.clear();
  files.saveErrors.clear();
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
    await photos([1]);
    files.known = reason === "duplicate";
    if (files.known) files.rows[0]!.sha256 = "hash";
    stubClassification(() => "identity_document");
    files.remove.mockImplementationOnce(async () => {
      files.events.push("failed");
      throw new Error("offline");
    });
    await expect(processReport("r", reportUsage())).rejects.toMatchObject({
      status: files.known ? 409 : 422,
    });
    expect(files.events).toEqual([reason, "failed"]);
    if (files.known) expect(edge.create).not.toHaveBeenCalled();
    const { drainStorageDeletions } = await import("../storage-deletions/index.js");
    await drainStorageDeletions();
    expect(files.remove).toHaveBeenNthCalledWith(2, ["path-0"]);
  },
);

async function photos(numbers: number[]) {
  for (const [index, number] of numbers.entries()) {
    const storagePath = `path-${index}`;
    const shade = number * 20;
    const background = { r: shade, g: shade, b: shade };
    const raw = await sharp({ create: { width: 40, height: 25, channels: 3, background } })
      .jpeg()
      .toBuffer();
    files.rows.push({ id: `file-${index}`, storagePath, mime: "image/jpeg" });
    files.raw.set(storagePath, raw);
  }
}

type ToolRequest = {
  tools: [{ name: string }];
  messages: [{ content: ({ type: "text" } | { type: "image"; source: { data: string } })[] }];
};

const extractionError = new Error("Stop at extraction");

type Classify = (photo: number) => string | Promise<string>;

function stubClassification(answer: Classify = () => "lab_panel") {
  const calls: number[] = [];
  const extracted: number[] = [];
  const timing = { start: Infinity, end: 0, peak: 0 };
  let active = 0;
  edge.create.mockImplementation(async ({ tools, messages }: ToolRequest) => {
    const { name } = tools[0];
    if (name === "classify_pages") {
      timing.start = Math.min(timing.start, performance.now());
      active++;
      timing.peak = Math.max(timing.peak, active);
    }
    const images: number[] = [];
    for (const block of messages[0].content) {
      if (block.type !== "image") continue;
      const pixels = await sharp(Buffer.from(block.source.data, "base64")).raw().toBuffer();
      images.push(Math.round(pixels[0]! / 20));
    }
    if (name === "record_extraction") {
      extracted.push(...images);
      throw extractionError;
    }
    expect(name).toBe("classify_pages");
    expect(images).toHaveLength(1);
    const photo = images[0]!;
    calls.push(photo);
    const result = await answer(photo);
    active--;
    timing.end = performance.now();
    return {
      content: [{ type: "tool_use", id: "toolu_1", name, input: { pages: [result] } }],
      stop_reason: result === "refusal" ? "refusal" : "tool_use",
      usage: { input_tokens: 100 * photo, output_tokens: 10 * photo },
    };
  });
  return { calls, extracted, timing };
}

test("a failed narrative call cannot return a fallback after claim loss", async () => {
  let live = true;
  const calls: string[] = [];
  edge.create.mockImplementation(async ({ tools }: ToolRequest) => {
    const { name } = tools[0];
    calls.push(name);
    if (name === "write_narrative") {
      live = false;
      throw new Error("Provider unavailable");
    }
    const input = {
      age: 37,
      panels: [{ name: null, rows: [["Haemoglobin", 13.5, "g/dL", null, 1]] }],
    };
    return {
      content: [{ type: "tool_use", name, input }],
      usage: { input_tokens: 7, output_tokens: 5 },
    };
  });
  const person = { dateOfBirth: "1988-01-01", sex: "female", ancestry: "unknown" } as const;
  const read = jobClaim.run(
    async () => live,
    () => readReport("r", [{ text: "Haemoglobin" }], person, reportUsage()),
  );

  await expect(read).rejects.toBeInstanceOf(ClaimLostError);
  expect(calls).toEqual(["record_extraction", "write_narrative"]);
});

test.each(["duplicate", "identity", "page classes"])(
  "a lost claim prevents the %s write and file removal",
  async (step) => {
    await photos([1]);
    files.known = step === "duplicate";
    if (files.known) files.rows[0]!.sha256 = "hash";
    let live = true;
    stubClassification(() => {
      live = false;
      return step === "identity" ? "identity_document" : "lab_panel";
    });

    const renew = async () => (files.known ? files.downloads === 0 : live);
    const read = jobClaim.run(renew, () => processReport("r", reportUsage()));

    await expect(read).rejects.toBeInstanceOf(ClaimLostError);
    expect(files.saved).toEqual([]);
    expect(files.queued.size).toBe(0);
    expect(files.remove).not.toHaveBeenCalled();
    expect(files.drains).toBe(0);
  },
);

test("a renewal error after classification blocks the file write", async () => {
  await photos([1]);
  let classified = false;
  stubClassification(() => {
    classified = true;
    return "identity_document";
  });
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  let fail!: () => void;
  const failed = new Promise<void>((resolve) => {
    fail = resolve;
  });
  const renew = async () => {
    if (classified) {
      fail();
      throw new Error("Renewal unavailable");
    }
    return true;
  };

  const read = jobClaim.run(renew, () => processReport("r", reportUsage()));
  const stopped = expect(read).rejects.toThrow();
  await failed;
  await vi.runAllTimersAsync();
  await stopped;
  expect(classified).toBe(true);
  expect(files.saved).toEqual([]);
  expect(files.queued.size).toBe(0);
  expect(files.remove).not.toHaveBeenCalled();
});

async function pdfWithIdentityPage() {
  const pdf = await readFile(new URL("../../../fixtures/two-pages.pdf", import.meta.url));
  files.rows.push({ id: "file-0", storagePath: "path-0", mime: "application/pdf" });
  files.raw.set("path-0", pdf);
  edge.create.mockResolvedValue({
    content: [
      {
        type: "tool_use",
        name: "classify_pages",
        input: { pages: ["lab_panel", "identity_document"] },
      },
    ],
    usage: { input_tokens: 10, output_tokens: 1 },
  });
  files.missing = true;
}

test("removing a page downloads the PDF only once", async () => {
  await pdfWithIdentityPage();
  const renew = async () => files.upload.mock.calls.length === 0;

  const read = jobClaim.run(renew, () => processReport("r", reportUsage()));

  await expect(read).rejects.toBeInstanceOf(ClaimLostError);
  expect(files.upload).toHaveBeenCalledTimes(1);
  expect(files.downloads).toBe(1);
});

test.each(["upload", "page classes", "deletion"])(
  "a claim lost before %s stops changes to a trimmed PDF",
  async (step) => {
    await pdfWithIdentityPage();
    const renew = async (purpose: "paid" | "write") => {
      if (step === "upload") return purpose !== "write";
      if (step === "page classes") return files.upload.mock.calls.length === 0;
      return files.saved.length === 0;
    };

    const read = jobClaim.run(renew, () => processReport("r", reportUsage()));

    await expect(read).rejects.toBeInstanceOf(ClaimLostError);
    expect(files.upload).toHaveBeenCalledTimes(step === "upload" ? 0 : 1);
    expect(files.saved).toEqual(step === "deletion" ? ["file-0"] : []);
    expect(files.queued.size).toBe(0);
    expect(files.remove).not.toHaveBeenCalled();
    expect(files.drains).toBe(step === "upload" ? 0 : 1);
  },
);

test.each([
  { step: "classification", sibling: "read stop" },
  { step: "file write", sibling: "read stop" },
  { step: "file write", sibling: "network error" },
])(
  "claim loss during $step takes precedence over a sibling $sibling",
  async ({ step, sibling }) => {
    await photos([1, 2, 3]);
    let live = true;
    stubClassification((photo) => {
      if (photo === 2) {
        if (sibling === "network error") throw new Error("Connection lost");
        throw new ReadStoppedError("refusal");
      }
      if (photo === 3) {
        if (step === "classification") throw new ClaimLostError();
        live = false;
      }
      return "lab_panel";
    });

    const read = jobClaim.run(
      async () => live,
      () => processReport("r", reportUsage()),
    );

    await expect(read).rejects.toBeInstanceOf(ClaimLostError);
    expect(files.saved).toEqual(["file-0"]);
  },
);

test("the first classification ends before the second one starts", async () => {
  await photos([1, 2, 3]);
  files.known = true;
  files.rows[0]!.sha256 = "hash";
  const { calls, timing } = stubClassification(async () => {
    await delay(30);
    return "lab_panel";
  });
  await expect(processReport("r", reportUsage())).rejects.toBe(extractionError);
  expect(calls).toEqual([2, 3]);
  expect(timing.peak).toBe(1);
});

test("extraction keeps upload order when later photos finish classification first", async () => {
  await photos([1, 2, 3]);
  const finished: number[] = [];
  const { extracted } = stubClassification(async (photo) => {
    if (photo === 2) await delay(50);
    finished.push(photo);
    return "lab_panel";
  });
  const usage = reportUsage();
  await expect(processReport("r", usage)).rejects.toBe(extractionError);
  expect(finished).toEqual([1, 3, 2]);
  expect(extracted).toEqual([1, 2, 3]);
  expect(usage.classify).toMatchObject({ inputTokens: 600, outputTokens: 60 });
});

test("photos with stored classes are reclassified in parallel and keep their order", async () => {
  await photos([1, 2, 3, 4]);
  for (const file of files.rows) {
    file.pageClasses = ["other"];
    file.sha256 = `hash-${file.id}`;
  }
  const { extracted, timing } = stubClassification(async (photo) => {
    if (photo === 2) await delay(50);
    return "lab_panel";
  });
  await expect(processReport("r", reportUsage(), true)).rejects.toBe(extractionError);
  expect(timing.peak).toBeGreaterThan(1);
  expect(extracted).toEqual([1, 2, 3, 4]);
});

test("a second copy in the same upload is skipped before classification", async () => {
  await photos([1, 1]);
  const { calls, extracted } = stubClassification();
  await expect(processReport("r", reportUsage())).rejects.toBe(extractionError);
  expect(calls).toEqual([1]);
  expect(files.skipped.get("file-1")).toBe("duplicate");
  expect(extracted).toEqual([1]);
});

test("an identity photo is removed and the surrounding lab photos keep their order", async () => {
  await photos([1, 2, 3, 4]);
  const { extracted } = stubClassification(async (photo) => {
    if (photo === 2) await delay(50);
    return photo === 3 ? "identity_document" : "lab_panel";
  });
  await expect(processReport("r", reportUsage())).rejects.toBe(extractionError);
  expect(files.skipped.get("file-2")).toBe("identity");
  expect(files.remove).toHaveBeenCalledWith(["path-2"]);
  expect(extracted).toEqual([1, 2, 4]);
});

const tenPhotos = Array.from({ length: 10 }, (_, index) => index + 1);

test("classification of ten photos peaks at four concurrent calls", async () => {
  await photos(tenPhotos);
  const { calls, timing } = stubClassification(async () => {
    await delay(30);
    return "lab_panel";
  });
  await expect(processReport("r", reportUsage())).rejects.toBe(extractionError);
  expect(calls).toHaveLength(10);
  expect(timing.peak).toBe(4);
});

test.each([
  { rule: "a stop overrides an earlier network error", stop: 3, network: 2, save: null },
  { rule: "a stop overrides a later network error", stop: 2, network: 3, save: null },
  { rule: "a stop overrides a save error after identity removal", stop: 3, network: null, save: 2 },
  { rule: "identity removal follows a failed save", stop: 3, network: null, save: 1 },
  { rule: "a save error without a stop rejects the read", stop: null, network: null, save: 1 },
])("$rule", async ({ stop, network, save }) => {
  await photos([1, 2, 3, 4]);
  const identity = save === 1 ? 2 : 1;
  if (save !== null) files.saveErrors.set(`file-${save}`, files.saveError);
  const stopped = new ReadStoppedError("refusal");
  const errors = vi.spyOn(log, "error");
  onTestFinished(() => {
    errors.mockRestore();
  });
  stubClassification((photo) => {
    const index = photo - 1;
    if (index === network) throw new Error("Connection lost");
    if (index === stop) throw stopped;
    return index === identity ? "identity_document" : "lab_panel";
  });
  const expected = stop === null ? files.saveError : stopped;
  await expect(processReport("r", reportUsage())).rejects.toBe(expected);
  expect(stopped.name).toBe("ReadStoppedError");
  expect(files.skipped.get(`file-${identity}`)).toBe("identity");
  expect(files.remove).toHaveBeenCalledWith([`path-${identity}`]);
  if (save !== null && stop !== null) {
    expect(errors).toHaveBeenCalledWith("process_report report=r step=sort error=TypeError");
  }
});

test("two failed saves log both error names without their messages", async () => {
  await photos([1, 2, 3]);
  stubClassification();
  files.saveErrors.set("file-1", files.saveError);
  files.saveErrors.set("file-2", new RangeError("Second save failed"));
  const errors = vi.spyOn(log, "error");
  onTestFinished(() => errors.mockRestore());

  await expect(processReport("r", reportUsage())).rejects.toBe(files.saveError);
  expect(errors.mock.calls).toEqual([
    ["process_report report=r step=sort error=TypeError"],
    ["process_report report=r step=sort error=RangeError"],
  ]);
});

test("a refusal preserves usage from slower siblings and stops the next batch", async () => {
  await photos([1, 2, 3, 4, 5, 6]);
  const { calls } = stubClassification(async (photo) => {
    if (photo === 2) return "refusal";
    if (photo === 5) {
      await delay(50);
      return "identity_document";
    }
    return "lab_panel";
  });
  const usage = reportUsage();
  await expect(processReport("r", usage)).rejects.toThrow(
    "Claude declined the classify_pages call",
  );
  expect(usage.classify).toMatchObject({ inputTokens: 1500, outputTokens: 150 });
  expect(calls.sort()).toEqual([1, 2, 3, 4, 5]);
  expect(files.skipped.get("file-4")).toBe("identity");
});

test("ten 200 ms classifications finish in under 1500 ms", async () => {
  await photos(tenPhotos);
  const { calls, timing } = stubClassification(async () => {
    await delay(200);
    return "lab_panel";
  });
  await expect(processReport("r", reportUsage())).rejects.toBe(extractionError);
  const elapsed = timing.end - timing.start;
  process.stdout.write(`classify_ms=${Math.round(elapsed)}\n`);
  expect(calls).toHaveLength(10);
  expect(elapsed).toBeLessThan(1500);
});

test("an identity photo is marked before the next damaged photo causes a 422", async () => {
  await photos([1, 2, 3]);
  files.raw.set("path-2", Buffer.from("broken image"));
  const { calls } = stubClassification((n) => (n === 2 ? "identity_document" : "lab_panel"));
  await expect(processReport("r", reportUsage())).rejects.toMatchObject({
    status: 422,
    message: "We could not open the photos. Upload JPEG or PNG photos.",
  });
  expect(files.skipped.get("file-1")).toBe("identity");
  expect(calls).toEqual([1, 2]);
});
