import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import * as poppler from "../lib/poppler.js";
import { extractReport, stepUsage } from "../modules/extraction/index.js";
import { fixtures, pagesFor, readPrinted, samples, samplesFor, score } from "./printed.js";

vi.mock("../lib/anthropic.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/anthropic.js")>()),
  anthropic: {
    messages: {
      create() {
        throw new Error("Unexpected Anthropic call");
      },
    },
  },
}));

test("image input renders one PDF page at a time in page order", async () => {
  const texts = vi.spyOn(poppler, "pdfPageTexts").mockResolvedValue(["A", "B", "C"]);
  const header = vi.spyOn(poppler, "renderPdfHeader").mockResolvedValue(Buffer.from("header"));
  let active = 0;
  let peak = 0;
  const render = vi.spyOn(poppler, "renderPdfPage").mockImplementation(async (_, index) => {
    active++;
    peak = Math.max(peak, active);
    await Promise.resolve();
    active--;
    return Buffer.from([index]);
  });
  onTestFinished(() => {
    texts.mockRestore();
    header.mockRestore();
    render.mockRestore();
  });

  const pages = await pagesFor("sample-2024", "image");

  expect(peak).toBe(1);
  expect(render.mock.calls.map(([, index]) => index)).toEqual([0, 1, 2]);
  expect(pages).toEqual(
    [0, 1, 2].map((index) => ({ mime: "image/jpeg", image: Buffer.from([index]) })),
  );
});

test.each(samples)("%s matches the printed rows and golden count", async (sample) => {
  const truth = await readPrinted(sample);
  const golden = join(fixtures, "golden", sample);
  expect(truth.markers).toHaveLength(JSON.parse(await readFile(golden + ".json", "utf8")).total);
  const pdf = await readFile(golden + ".pdf");
  const pages = await poppler.pdfPageTexts(pdf);
  if (sample === "intl-uk-nhs-app-style") {
    expect(pages).toEqual([null, null, null]);
    const reviewed = await readFile(join(fixtures, "printed", sample + ".json"));
    expect(createHash("sha256").update(pdf).update(reviewed).digest("hex")).toBe(
      "e5cf241d6d3a5e36cf1376daf30aace9842caf2c446fec8b4d8b05ef403ab6ce",
    );
    return;
  }
  const lines = pages!
    .join("\n")
    .split("\n")
    .map((line) => line.trim().replace(/\s+/g, " "));
  for (const { name, value, unit, range } of truth.markers) {
    const index = lines.findIndex(
      (line) => line.startsWith(name + " " + value + " ") || line === name + " " + value,
    );
    expect(index, name).toBeGreaterThanOrEqual(0);
    const line = lines.splice(index, 1)[0]!;
    for (const field of [unit, range]) if (field) expect(line).toContain(field);
  }
});

test("Duplicate names match by unit before order and decimal commas match points", () => {
  const markers = ["%", "mmol/mol"].map((unit, i) => ({
    name: "HbA1c",
    value: i ? "49" : "6,6",
    unit,
    range: null,
  }));
  expect(
    score(
      { markers, collectedAt: null, reportedAt: null },
      {
        markers: [
          { rawName: "Hb A1C", value: 49, pageIndex: 0 },
          { rawName: "HbA1c", value: 6.6, unit: "%", pageIndex: 0 },
        ],
      },
    ),
  ).toMatchObject({ found: 2, valueExact: 2, unit: 1 });
});

test("Only the image run includes the UK screenshots", () => {
  expect(samplesFor("text")).toHaveLength(5);
  expect(samplesFor("text")).not.toContain("intl-uk-nhs-app-style");
  expect(samplesFor("image")).toEqual(samples);
});

test("The UK date matches once in either field", async () => {
  const truth = await readPrinted("intl-uk-nhs-app-style");
  for (const field of ["collectedAt", "reportedAt"]) {
    const result = score(truth, { markers: [], [field]: "2025-03-14" });
    expect(result).toMatchObject({ eitherDate: true });
    expect(result).not.toHaveProperty("collectedAt");
    expect(result).not.toHaveProperty("reportedAt");
  }
  expect(score(truth, { markers: [] })).toMatchObject({ eitherDate: false });
});

test("Range scores use numeric bounds and preserve complex text", () => {
  const ranges = ["65-99", "< 5,7", "< 5", "low 1 to 2 high 3 to 4", null, "> 6", null];
  const markers = ranges.map((range, i) => ({ name: String(i), value: "1", unit: null, range }));
  const rows = [
    { referenceText: "65 - 99 mg/dL", referenceLow: 65, referenceHigh: 99 },
    { referenceText: "<5.7 %", referenceHigh: 5.7 },
    {},
    { referenceText: "low 1 to 2   high 3 to 4" },
    {},
    { referenceText: "> 8", referenceLow: 8 },
    { referenceText: "unknown" },
  ];
  expect(
    score(
      { collectedAt: null, reportedAt: null, markers },
      { markers: rows.map((row, i) => ({ ...row, rawName: String(i), value: 1, pageIndex: 0 })) },
    ).range,
  ).toBe(4);
});

test.each(samples)(
  "%s accepts all current results with prompt-compatible names, units and ranges",
  async (sample) => {
    const truth = await readPrinted(sample);
    const rows = truth.markers.map((marker) => {
      const unit = marker.unitAliases?.[0] ?? marker.unit;
      const range =
        marker.range && (sample.startsWith("intl-us") || sample.startsWith("intl-uk"))
          ? marker.range + " " + unit
          : marker.range;
      const value = marker.value.replace(/(\d),(?=\d)/g, "$1.");
      return [
        marker.nameAliases?.[0] ?? marker.name,
        /^-?\d+(\.\d+)?$/.test(value) ? Number(value) : value,
        unit,
        range,
        1,
      ];
    });
    const report = await extractReport([{ text: "fixture" }], stepUsage("fixture"), async () => ({
      panels: [{ name: null, rows }],
    }));
    const n = rows.length;
    expect(score(truth, report)).toMatchObject({
      found: n,
      missed: 0,
      invented: 0,
      valueExact: n,
      unit: n,
      range: n,
    });
  },
);

test("Equation aliases and the full Quest HbA1c unit match only the intended rows", async () => {
  const truth = await readPrinted("intl-us-quest-style");
  const markers = [
    { rawName: "eGFR (CKD-EPI 2021)", value: 82, unit: "mL/min/1.73m²", pageIndex: 0 },
    { rawName: "HEMOGLOBIN A1c", value: 5.9, unit: "% of total Hgb", pageIndex: 0 },
    { rawName: "eGFR (MDRD)", value: 82, pageIndex: 0 },
  ];
  expect(score(truth, { markers })).toMatchObject({ found: 2, unit: 2, invented: 1 });
  for (const sample of ["sample-2024", "sample-2025"] as const) {
    expect(score(await readPrinted(sample), { markers: [markers[0]!, markers[2]!] }).found).toBe(2);
  }
});

test("Compatibility normalization covers names, units, text values and ranges on both sides", () => {
  const truth = {
    collectedAt: null,
    reportedAt: null,
    markers: [
      { name: "µA", unit: "μg/m²", value: "µ B", range: "μ low" },
      { name: "B", unit: null, value: "１２", range: "１ - ３" },
    ],
  };
  expect(
    score(truth, {
      markers: [
        { rawName: "μＡ", unit: "µg/m2", value: "μ Ｂ", referenceText: "µ low", pageIndex: 0 },
        { rawName: "B", value: 12, referenceText: "１ - ３", pageIndex: 0 },
      ],
    }),
  ).toMatchObject({ found: 2, valueExact: 2, unit: 2, range: 2 });
});

test("Evidence retains both sides of wrong fields, dates, missed and invented markers", () => {
  const markers = [
    { name: "A", value: "1", unit: "%", range: "> 1" },
    { name: "B", value: "2", unit: null, range: null },
  ];
  const rows = [
    { rawName: "A", value: 2, unit: "g", pageIndex: 0 },
    { rawName: "C", value: 3, pageIndex: 0 },
  ];
  const evidence: import("./printed.js").Mismatch[] = [];
  score(
    { markers, collectedAt: "2024-01-01", reportedAt: null },
    { markers: rows, reportedAt: "2024-02-02" },
    evidence,
  );
  expect(evidence).toEqual([
    { field: "collectedAt", truth: "2024-01-01", model: null },
    { field: "reportedAt", truth: null, model: "2024-02-02" },
    ...["value", "unit", "range"].map((field) => ({ field, truth: markers[0], model: rows[0] })),
    { field: "missed", truth: markers[1] },
    { field: "invented", model: rows[1] },
  ]);
});
