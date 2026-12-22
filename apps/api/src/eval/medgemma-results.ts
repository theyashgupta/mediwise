import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Row } from "./eval-medgemma.js";

export type Issue = {
  error?: string;
  modelFailure?: string;
  stopped?: "budget";
  overContext?: boolean;
};
export type Run = {
  backend: "medgemma" | "claude";
  model: string;
  input: "text" | "image" | "narrative";
  mode: "tools" | "schema";
  thinking: "on" | "off";
  context?: number;
  sample?: string;
  temperature?: number;
  requireHeader?: boolean;
  label?: string;
  rows: Row[];
};
type ReadRow = Extract<Row, { usage: unknown }>;
type DraftRow = Extract<Row, { english: unknown }>;
type Cell = string | number | undefined;

export function interruption(issue: Issue) {
  if (issue.stopped) return "stopped: budget";
  if (issue.overContext) return "over context";
  if (issue.error !== undefined) return "Error: " + issue.error.replace(/\s+/g, " ").slice(0, 100);
  return undefined;
}

export function redact(text: string, baseUrl?: string) {
  if (!baseUrl) return text;
  const url = new URL(baseUrl);
  const host = url.hostname.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.replace(
    new RegExp(`(?<![a-z0-9_.-])(?:https?://)?${host}(?::\\d+)?(?![a-z0-9_-])`, "gi"),
    "<endpoint>",
  );
}

export async function writeRun(dir: string, run: Run, markdown: string[], baseUrl?: string) {
  const parts = [run.backend, run.model, run.input, run.mode, run.thinking];
  if (run.sample) parts.push(run.sample);
  if (run.label) {
    dir = join(dir, "checks");
    await mkdir(dir, { recursive: true });
    parts.push(run.label);
  }
  const key = parts.map((part) => part.replace(/[^a-zA-Z0-9._-]/g, "_")).join("-");
  const stem = join(dir, key);
  await writeFile(
    stem + ".json",
    JSON.stringify(
      run,
      (_, value) => (typeof value === "string" ? redact(value, baseUrl) : value),
      2,
    ) + "\n",
  );
  if (markdown.length) await writeFile(stem + ".md", redact(markdown.join("\n\n"), baseUrl) + "\n");
}

function tableLine(values: Cell[]) {
  return (
    "| " +
    values
      .map((value) =>
        String(value ?? "-")
          .replaceAll("|", "\\|")
          .replace(/\s+/g, " "),
      )
      .join(" | ") +
    " |"
  );
}

function table(header: string[], rows: Cell[][]) {
  return [tableLine(header), tableLine(header.map(() => ":---")), ...rows.map(tableLine)];
}

function ratio(n: number, total: number) {
  return `${n}/${total}`;
}

function dates(r: ReadRow["result"]) {
  return !r ? [] : "eitherDate" in r ? [r.eitherDate] : [r.collectedAt, r.reportedAt];
}

function shortModel(run: Run) {
  return run.model.replace(/^medgemma2:/i, "").replace(/-q4_K_M$/i, "");
}

function modelOrder(run: Run) {
  if (run.backend === "claude") return 2;
  return shortModel(run).toLowerCase() === "e4b" ? 0 : 1;
}

function runOrder(a: Run, b: Run) {
  return (
    Number(!!a.sample) - Number(!!b.sample) ||
    modelOrder(a) - modelOrder(b) ||
    a.thinking.localeCompare(b.thinking) ||
    Number(a.input === "image") - Number(b.input === "image")
  );
}

function label(run: Run) {
  const name = [shortModel(run), run.input, run.thinking].join(" ");
  return run.sample ? name + " " + run.sample + " (1 report)" : name;
}

function summary(run: Run): Cell[] {
  const rows = run.rows.filter((row): row is ReadRow => "usage" in row && !interruption(row));
  const sum = (key: "found" | "missed" | "invented" | "valueExact" | "unit" | "range") =>
    rows.reduce((n, row) => n + (row.result?.[key] ?? 0), 0);
  const found = sum("found");
  const total = found + sum("missed");
  const checks = rows.flatMap((row) => dates(row.result));
  const mean = rows.length
    ? (rows.reduce((n, row) => n + row.wallMs, 0) / rows.length / 1000).toFixed(2)
    : "-";
  return [
    label(run),
    run.mode,
    run.rows.length,
    ratio(rows.filter((row) => row.jsonFirst).length, rows.length),
    ratio(rows.filter((row) => row.jsonFinal).length, rows.length),
    ratio(rows.filter((row) => row.validFinal).length, rows.length),
    ratio(found, total),
    ratio(sum("missed"), total),
    ratio(sum("invented"), found + sum("invented")),
    ratio(sum("valueExact"), total),
    ratio(sum("unit"), total),
    ratio(checks.filter(Boolean).length, checks.length),
    ratio(sum("range"), total),
    mean,
    run.rows.filter((row) => row.overContext).length,
    run.rows.filter((row) => row.error !== undefined).length,
  ];
}

function rules(counts: Record<string, number>) {
  return (
    Object.entries(counts)
      .map(([key, n]) => key + " " + n)
      .join(", ") || "none"
  );
}

function narrativeSummary(run: Run): Cell[][] {
  const rows = run.rows.filter((row): row is DraftRow => "english" in row);
  return ["English", "Hindi"].map((language) => {
    const hindi = language === "Hindi";
    const key = hindi ? "hindiPassed" : "englishPassed";
    const scored = rows.filter(
      (row) => row[key] != null && (!interruption(row) || (!hindi && row.hindiSource)),
    );
    const failures: Record<string, number> = {};
    for (const row of scored) {
      for (const [rule, n] of Object.entries(row.failures)) {
        if (rule.startsWith("Hindi ") === hindi) failures[rule] = (failures[rule] ?? 0) + n;
      }
    }
    const passed = (group: DraftRow[]) =>
      ratio(group.filter((row) => row[key]).length, group.length);
    const sources = ["model English", "fixed English"].filter(
      (source) => hindi && scored.some((row) => row.hindiSource === source),
    );
    const breakdown = sources.map(
      (source) => source + " " + passed(scored.filter((row) => row.hindiSource === source)),
    );

    return [
      label(run),
      run.mode,
      language,
      hindi ? sources.join(", ") || "-" : "-",
      breakdown.length ? passed(scored) + " (" + breakdown.join(", ") + ")" : passed(scored),
      rules(failures),
      rows.filter((row) => row.overContext).length,
      rows.filter((row) => row.error !== undefined).length,
    ];
  });
}

function yes(value: boolean | null) {
  return value === null ? "-" : value ? "yes" : "no";
}

function detail(run: Run, row: Row): Cell[] {
  const via =
    [...new Set(row.requests?.map((request) => request.source).filter(Boolean))].join(", ") || "-";
  const status = interruption(row);
  const wall = (row.wallMs / 1000).toFixed(2);
  const prefix = [
    row.sample,
    run.backend === "claude" ? "Claude" : "MedGemma",
    run.model,
    run.mode,
    run.thinking,
    via,
  ];
  if ("englishPassed" in row) {
    return [
      ...prefix,
      row.hindiSource ? yes(row.englishPassed) : (status ?? yes(row.englishPassed)),
      row.hindiSource ?? "-",
      row.hindiSource ? (status ?? yes(row.hindiPassed)) : "skipped",
      rules(row.failures),
      wall,
    ];
  }
  const r = row.result;
  const checks = dates(r);
  return [
    ...prefix,
    status ?? yes(row.jsonFirst) + " / " + yes(row.jsonFinal),
    r ? ratio(r.found, r.found + r.missed) : "-",
    r?.missed,
    r?.invented,
    r?.valueExact,
    r?.unit,
    r ? ratio(checks.filter(Boolean).length, checks.length) : "-",
    r?.range,
    wall,
    row.completionTokensPerWallSecond?.toFixed(2),
  ];
}

export function resultTables(files: Run[]) {
  const runs = files.toSorted(runOrder);
  const reads = runs.filter((run) => run.input !== "narrative");
  const drafts = runs.filter((run) => run.input === "narrative");
  const lines = [
    "<!-- results:start -->",
    "",
    ...table(
      [
        "Run (model, input, thinking)",
        "Mode",
        "Reports",
        "JSON parses first",
        "JSON parses final",
        "Passes product check",
        "Found",
        "Missed",
        "Invented",
        "Value",
        "Unit",
        "Date",
        "Range",
        "Mean s per report",
        "Over context",
        "Errors",
      ],
      reads.map(summary),
    ),
    "",
    "### Narrative summary",
    "",
    ...table(
      [
        "Run (model, input, thinking)",
        "Mode",
        "Language",
        "Hindi source",
        "Passed",
        "Failures by rule",
        "Over context",
        "Errors",
      ],
      drafts.flatMap(narrativeSummary),
    ),
    "",
    "### Detail per report",
  ];
  for (const input of ["text", "image", "narrative"]) {
    const rows = runs
      .filter((run) => run.input === input)
      .flatMap((run) => run.rows.map((row) => detail(run, row)));
    const header = [
      "Report",
      "Backend",
      "Model",
      "Mode",
      "Thinking",
      "Answer via",
      ...(input === "narrative"
        ? ["English passed", "Hindi source", "Hindi passed", "Failures by rule", "Wall s"]
        : [
            "Valid JSON first / final",
            "Found of total",
            "Missed",
            "Invented",
            "Value",
            "Unit",
            "Date",
            "Range",
            "Wall s",
            "Tokens per wall second",
          ]),
    ];
    lines.push("", "#### " + input[0]!.toUpperCase() + input.slice(1), "", ...table(header, rows));
  }
  return [...lines, "", "<!-- results:end -->"].join("\n");
}

export async function updateTable(dir: string, baseUrl?: string) {
  const path = join(dir, "medgemma-2-eval.md");
  const doc = await readFile(path, "utf8");
  const results = join(dir, "medgemma-2-results");
  const runs: Run[] = [];
  for (const file of (await readdir(results)).sort()) {
    if (!/^(medgemma|claude)-.*\.json$/.test(file)) continue;
    const run: Run = JSON.parse(await readFile(join(results, file), "utf8"));
    const first = run.rows[0];
    if (!first) continue;
    run.model ??= "usage" in first ? first.usage.model : first.english.model;
    run.thinking ??= "off";
    runs.push(run);
  }
  await writeFile(
    path,
    doc.replace(/<!-- results:start -->[\s\S]*?<!-- results:end -->/, () =>
      redact(resultTables(runs), baseUrl),
    ),
  );
}
