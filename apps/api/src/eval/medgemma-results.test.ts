import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stepUsage } from "../modules/extraction/extraction.usage.js";
import { expect, test } from "vitest";
import {
  dateCounts,
  passesStrict,
  resultTables,
  updateTable,
  writeRun,
  type Run,
} from "./medgemma-results.js";

test("Each model, mode, input, backend, sample and thinking setting has its own output key", async () => {
  const dir = await mkdtemp(join(tmpdir(), "runs-"));
  try {
    const run: Run = {
      model: "medgemma2:e4b-q4_K_M",
      input: "narrative",
      mode: "tools",
      backend: "medgemma",
      thinking: "off",
      rows: [],
    };
    for (const variant of [
      run,
      { model: "medgemma2:26b-q4_K_M" },
      { mode: "schema" },
      { input: "text" },
      { backend: "claude" },
      { thinking: "on" },
      { sample: "lipid-only" },
    ] as const) {
      await writeRun(dir, { ...run, ...variant }, ["draft"]);
    }
    const files = await readdir(dir);
    expect(files).toHaveLength(14);
    const stem = "medgemma-medgemma2_e4b-q4_K_M-narrative-tools-off";
    expect(files).toContain(stem + ".json");
    const check = { ...run, label: "check-1", temperature: 0, requireHeader: true };
    await writeRun(dir, check, ["second draft"]);
    const checks = join(dir, "checks");
    expect((await readdir(checks)).sort()).toEqual([stem + "-check-1.json", stem + "-check-1.md"]);
    expect(JSON.parse(await readFile(join(checks, stem + "-check-1.json"), "utf8"))).toEqual(check);
    expect(JSON.parse(await readFile(join(dir, stem + ".json"), "utf8"))).toEqual(run);
    expect(await readFile(join(dir, stem + ".md"), "utf8")).toBe("draft\n");
    for (const file of files.filter((file) => file.endsWith(".json"))) {
      expect(file).not.toContain(":");
      expect(files).toContain(file.replace(".json", ".md"));
      expect(JSON.parse(await readFile(join(dir, file), "utf8")).thinking).toBe(
        file.endsWith("-on.json") ? "on" : "off",
      );
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("The table uses both backends and preserves surrounding text", async () => {
  const dir = await mkdtemp(join(tmpdir(), "eval-"));
  try {
    await mkdir(join(dir, "medgemma-2-results"));
    const doc = join(dir, "medgemma-2-eval.md");
    await writeFile(doc, "before\n<!-- results:start -->old<!-- results:end -->\nafter");
    for (const backend of ["medgemma", "claude"]) {
      await writeFile(
        join(dir, "medgemma-2-results", backend + "-text.json"),
        JSON.stringify({
          input: "text",
          backend,
          model: backend + "-model",
          thinking: "off",
          mode: "tools",
          rows: [
            {
              sample: "offline",
              usage: { model: "e4b" },
              error: "HTTP 400 " + "x".repeat(200),
              wallMs: 1,
            },
            { sample: "large", usage: { model: "e4b" }, overContext: true, wallMs: 900 },
            { sample: "cap", usage: { model: "paid" }, stopped: "budget", wallMs: 1 },
            {
              sample: "sample-2024",
              usage: { model: "e4b" },
              requests: [{ raw: "bad" }],
              jsonFirst: false,
              jsonFinal: true,
              validFinal: true,
              wallMs: 1,
              result: {
                found: 0,
                missed: 19,
                invented: 0,
                valueExact: 0,
                unit: 0,
                range: 0,
                eitherDate: false,
              },
            },
            {
              sample: "intl-uk-nhs-app-style",
              requests: [
                { source: "tool" },
                {
                  source: "content",
                  raw: '{"reportedAt":"2025-03-14","collectedAt":"2025-03-14"}',
                },
              ],
              usage: { model: backend + "-model" },
              jsonFirst: false,
              jsonFinal: true,
              validFinal: true,
              wallMs: 1250,
              completionTokensPerWallSecond: 8,
              result: {
                found: 3,
                missed: 1,
                invented: 2,
                valueExact: 2,
                unit: 3,
                eitherDate: true,
                range: 2,
              },
            },
          ],
        }),
      );
    }
    await writeFile(
      join(dir, "medgemma-2-results", "medgemma-narrative.json"),
      JSON.stringify({
        model: "e4b",
        backend: "medgemma",
        input: "narrative",
        thinking: "on",
        mode: "schema",
        rows: [
          {
            sample: "timeout",
            english: { model: "e4b" },
            error: "timeout",
            englishPassed: false,
            failures: {},
            wallMs: 500,
          },
          {
            sample: "fixed",
            english: { model: "e4b" },
            hindiSource: "fixed English",
            englishPassed: false,
            hindiPassed: true,
            failures: {},
            wallMs: 1000,
          },
          {
            sample: "sample-b",
            hindiSource: "model English",
            requests: [{ source: "content" }],
            english: { model: "e4b" },
            englishPassed: true,
            hindiPassed: false,
            failures: { semicolon: 2, unknown_key: 1, "Hindi invalid": 3 },
            wallMs: 2600,
          },
        ],
      }),
    );
    await writeFile(
      join(dir, "medgemma-2-results", "medgemma-narrative.md"),
      [
        "## fixed",
        "### Final English",
        "English failed.",
        "Hindi source: fixed English",
        "40 of 46 markers.",
        "### Final Hindi",
        "40 में से 46 मार्कर।",
        "## sample-b",
        "### Final English",
        "6 of 8 markers.",
        "Hindi source: model English",
        "### Final Hindi",
        "Hindi failed.",
      ].join("\n\n"),
    );
    await updateTable(dir);
    const text = await readFile(doc, "utf8");
    expect(text).toContain(
      "| medgemma-model text off | tools | 5 | 0/2 | 2/2 | 1/2 | 3/23 | 20/23 | 2/5 | 2/23 | 3/23 | 1/2 | 1 | 2/23 | 0.63 | 1 | 1 |",
    );
    expect(text).toContain("| claude-model text off | tools | 5 |");
    expect(text).toContain(
      "| intl-uk-nhs-app-style | MedGemma | medgemma-model | tools | off | tool, content | no / yes | 3/4 | 1 | 2 | 2 | 3 | 1/1 | 1 | 0 | 2 | 1.25 | 8.00 |",
    );
    expect(text).toContain(
      "| e4b narrative on | schema | English | - | 1/2 | 1/2 | semicolon 2, unknown_key 1 |",
    );
    expect(text).toContain(
      "| e4b narrative on | schema | Hindi | model English, fixed English | 1/2 (model English 0/1, fixed English 1/1) | 0/2 | Hindi invalid 3 |",
    );
    expect(text).toContain(
      "| sample-b | MedGemma | e4b | schema | on | content | yes | model English | no | yes / no |",
    );
    expect(text).toContain(
      "| Printed dates read | Invented dates | Misread dates | Range bounds |",
    );
    expect(text).toContain("| Passed strict |");
    expect(text).toContain("| Mode | Thinking | Answer via |");
    expect(text).toContain("| Error: HTTP 400");
    expect(text).not.toContain("x".repeat(101));
    expect(text).toContain("| Error: timeout |");
    expect(text).toContain("| stopped: budget |");
    expect(text).toContain("| over context |");
    expect(text).toContain("| no / yes | 0/19 | 19 |");
    expect(text).toContain("| JSON parses first | JSON parses final | Passes product check |");
    expect(text).not.toContain("no result file");
    expect(text.indexOf("Narrative summary")).toBeLessThan(text.indexOf("Detail per report"));
    expect(text).toMatch(/^before[\s\S]*after$/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("The saved JSON, narrative and results table hide the configured endpoint", async () => {
  const root = await mkdtemp(join(tmpdir(), "redact-"));
  try {
    const dir = join(root, "medgemma-2-results");
    await mkdir(dir);
    const doc = join(root, "medgemma-2-eval.md");
    await writeFile(doc, "<!-- results:start -->old<!-- results:end -->");
    const base = "http://stub.invalid:4567";
    const run: Run = {
      backend: "medgemma",
      model: "medgemma2:e4b-q4_K_M",
      thinking: "off",
      mode: "tools",
      input: "narrative",
      rows: [
        {
          sample: "fixture",
          english: stepUsage("e4b"),
          hindi: stepUsage("e4b"),
          hindiSource: undefined,
          englishPassed: null,
          hindiPassed: null,
          wallMs: 1,
          failures: {},
          error: "refused stub.invalid:4567",
          promptTokens: null,
          completionTokens: null,
          completionTokensPerWallSecond: null,
          requests: [{ tool: "write_narrative", parsed: false, wallMs: 1, raw: base }],
        },
      ],
    };
    await writeRun(dir, run, [base], base);
    await updateTable(root, base);
    for (const path of [doc, ...(await readdir(dir)).map((file) => join(dir, file))]) {
      const content = await readFile(path, "utf8");
      expect(content).not.toContain("stub.invalid");
      expect(content).not.toContain("4567");
      expect(content).toContain("<endpoint>");
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Summary rows group models and place filtered runs last", () => {
  const base: Run = {
    model: "medgemma2:e4b-q4_K_M",
    backend: "medgemma",
    input: "text",
    mode: "schema",
    thinking: "off",
    rows: [],
  };
  const large: Run = { ...base, model: "medgemma2:26b-q4_K_M" };
  const claude: Run = { ...base, model: "claude", backend: "claude" };
  const tables = resultTables([
    { ...base, sample: "single" },
    { ...claude, input: "image" },
    claude,
    { ...large, input: "image" },
    large,
    { ...base, thinking: "on" },
    { ...base, input: "image" },
    base,
    ...[claude, large, base].map((run) => ({ ...run, input: "narrative" as const })),
  ]);
  const labels = tables
    .split("\n")
    .filter((line) => line.includes("| schema |"))
    .map((line) => line.split("|")[1]!.trim());
  expect(labels).toEqual([
    "e4b text off",
    "e4b image off",
    "e4b text on",
    "26b text off",
    "26b image off",
    "claude text off",
    "claude image off",
    "e4b text off single (1 report)",
    "e4b narrative off",
    "e4b narrative off",
    "26b narrative off",
    "26b narrative off",
    "claude narrative off",
    "claude narrative off",
  ]);
});

test("Strict Hindi checks the order of unequal counts against the English source", () => {
  expect(passesStrict("40 में से 46 मार्कर।", "40 of 46 markers.")).toBe(false);
  expect(passesStrict("46 में से 40 मार्कर।", "40 of 46 markers.")).toBe(true);
  expect(passesStrict("4 में से 4 मार्कर।", "4 of 4 markers.")).toBe(true);
});

test("Strict scoring counts sentences inside items and preserves decimals", () => {
  const item = "HbA1c is 6.6. It rose.";
  expect(passesStrict(Array(6).fill(item).join("\n\n"))).toBe(true);
  expect(passesStrict(Array(7).fill(item).join("\n\n"))).toBe(false);
  expect(passesStrict(Array(7).fill("एक। दो।").join("\n\n"))).toBe(false);
});

test("Strict scoring rejects a raw marker key in the text", () => {
  expect(passesStrict("Your glucose_fasting rose.")).toBe(false);
});

test("Date counts separate printed, invented and misread fields", () => {
  const truth = { collectedAt: "2025-01-01", reportedAt: null };
  const raw = '```json\n{"collectedAt":"2025-01-02","reportedAt":"2025-01-01"}\n```';
  expect(dateCounts(truth, raw)).toEqual({ printed: 1, read: 0, invented: 1, misread: 1 });
  for (const missing of [undefined, "bad", '{"collectedAt":null,"reportedAt":""}']) {
    expect(dateCounts(truth, missing)).toEqual({ printed: 1, read: 0, invented: 0, misread: 0 });
  }
  const either = { ...truth, collectedAt: null, eitherDate: "2025-01-01" };
  expect(dateCounts(either, raw)).toEqual({ printed: 1, read: 1, invented: 1, misread: 0 });
  expect(dateCounts(either, '{"reportedAt":"2025-01-02"}')).toEqual({
    printed: 1,
    read: 0,
    invented: 1,
    misread: 0,
  });
});

test("Labels distinguish runs in the summary", () => {
  expect(
    resultTables([
      {
        model: "e4b",
        backend: "medgemma",
        input: "text",
        mode: "tools",
        thinking: "off",
        label: "check-1",
        rows: [],
      },
    ]),
  ).toContain("e4b text off check-1");
});
