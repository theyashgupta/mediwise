import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { readPrinted, samples, type Printed, type Sample } from "./printed.js";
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

type Dates = Pick<Printed, "collectedAt" | "reportedAt" | "eitherDate">;
type Truth = ReadonlyMap<Sample, Dates>;

function modelDates(raw?: string) {
  if (!raw) return {};
  try {
    const json = raw.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, "$1");
    const value: unknown = JSON.parse(json);
    return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function dateCounts(truth: Dates, raw?: string) {
  const model = modelDates(raw);
  const fields = ["collectedAt", "reportedAt"] as const;
  const counts = { printed: 0, read: 0, invented: 0, misread: 0 };
  if (truth.eitherDate) {
    const values = fields.map((key) => model[key]).filter((v) => v != null && v !== "");
    const read = Number(values.includes(truth.eitherDate));
    return { printed: 1, read, invented: values.length - read, misread: 0 };
  }
  for (const key of fields) {
    if (truth[key] != null) counts.printed++;
    if (model[key] == null || model[key] === "") continue;
    if (truth[key] == null) counts.invented++;
    else if (truth[key] === model[key]) counts.read++;
    else counts.misread++;
  }
  return counts;
}

function dates(row: ReadRow, truth: Truth) {
  const printed = truth.get(row.sample);
  if (!printed || interruption(row)) return undefined;
  return dateCounts(printed, row.result ? row.requests?.at(-1)?.raw : undefined);
}

type Draft = { english: string; source: string; hindi: string };
type TableRun = Run & { drafts?: Map<string, Draft> };

function parseDrafts(markdown: string) {
  const drafts = new Map<string, Draft>();
  for (const section of markdown.replaceAll("\r\n", "\n").split(/^## /m).slice(1)) {
    const sample = section.split("\n", 1)[0]!.trim();
    const final = section.split(/^### Final English$/m)[1];
    if (!final) continue;
    const [beforeHindi, hindi] = final.split(/^### Final Hindi$/m);
    const [english, fixed] = beforeHindi!.split(/^Hindi source: (?:fixed|model) English$/m);
    drafts.set(sample, {
      english: english!.trim(),
      source: fixed?.trim() || english!.trim(),
      hindi: hindi?.trim() ?? "",
    });
  }
  return drafts;
}

function reversedCounts(source: string, hindi: string) {
  for (const [, x, y] of source.matchAll(/\b(\d+)\s+of\s+(\d+)\b/gi)) {
    if (x !== y && new RegExp(String.raw`\b${x}\s+में\s+से\s+${y}\b`).test(hindi)) return true;
  }
  return false;
}

/** The production validator keeps its 12 sentence limit private. */
function tooManySentences(text: string) {
  return text.split(/\n+|[!?।]+|\.(?!\d)/u).filter((part) => part.trim()).length > 12;
}

function hasRawKey(text: string) {
  return /\b[a-z][a-z0-9]*_[a-z0-9_]+\b/i.test(text);
}

export function passesStrict(text: string, source = "") {
  return !!text && !reversedCounts(source, text) && !tooManySentences(text) && !hasRawKey(text);
}

function strict(run: TableRun, row: DraftRow, hindi: boolean) {
  const passed = hindi ? row.hindiPassed : row.englishPassed;
  if (!passed) return passed;
  const draft = run.drafts?.get(row.sample);
  if (!draft) return null;
  return hindi ? passesStrict(draft.hindi, draft.source) : passesStrict(draft.english);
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
  const name = [shortModel(run), run.input, run.thinking, run.label].filter(Boolean).join(" ");
  return run.sample ? name + " " + run.sample + " (1 report)" : name;
}

function summary(run: Run, truth: Truth): Cell[] {
  const rows = run.rows.filter((row): row is ReadRow => "usage" in row && !interruption(row));
  const sum = (key: "found" | "missed" | "invented" | "valueExact" | "unit" | "range") =>
    rows.reduce((n, row) => n + (row.result?.[key] ?? 0), 0);
  const found = sum("found");
  const total = found + sum("missed");
  const checks = rows.map((row) => dates(row, truth));
  const dateSum = (key: "read" | "printed" | "invented") =>
    checks.reduce((n, counts) => n + (counts?.[key] ?? 0), 0);
  const mean = rows.length
    ? (rows.reduce((n, row) => n + row.wallMs, 0) / rows.length / 1000).toFixed(2)
    : "-";
  return [
    label(run),
    run.mode,
    run.rows.length,
    ratio(rows.filter((row) => row.jsonFirst).length, rows.length),
    ratio(rows.filter((row) => row.jsonFinal).length, rows.length),
    ratio(
      rows.filter(
        (row) => row.validFinal && row.result && row.result.found + row.result.invented > 0,
      ).length,
      rows.length,
    ),
    ratio(found, total),
    ratio(sum("missed"), total),
    ratio(sum("invented"), found + sum("invented")),
    ratio(sum("valueExact"), total),
    ratio(sum("unit"), total),
    ratio(dateSum("read"), dateSum("printed")),
    dateSum("invented"),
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

function narrativeSummary(run: TableRun): Cell[][] {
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
      ratio(scored.filter((row) => strict(run, row, hindi)).length, scored.length),
      rules(failures),
      rows.filter((row) => row.overContext).length,
      rows.filter((row) => row.error !== undefined).length,
    ];
  });
}

function yes(value: boolean | null) {
  return value === null ? "-" : value ? "yes" : "no";
}

function detail(run: TableRun, row: Row, truth: Truth): Cell[] {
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
      yes(strict(run, row, false)) + " / " + yes(strict(run, row, true)),
      rules(row.failures),
      wall,
    ];
  }
  const r = row.result;
  const checks = dates(row, truth);
  return [
    ...prefix,
    status ?? yes(row.jsonFirst) + " / " + yes(row.jsonFinal),
    r ? ratio(r.found, r.found + r.missed) : "-",
    r?.missed,
    r?.invented,
    r?.valueExact,
    r?.unit,
    checks ? ratio(checks.read, checks.printed) : "-",
    checks?.invented,
    checks?.misread,
    r?.range,
    wall,
    row.completionTokensPerWallSecond?.toFixed(2),
  ];
}

export function resultTables(files: TableRun[], truth: Truth = new Map()) {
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
        "Printed dates read",
        "Invented dates",
        "Range bounds",
        "Mean s per report",
        "Over context",
        "Errors",
      ],
      reads.map((run) => summary(run, truth)),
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
        "Passed strict",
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
      .flatMap((run) => run.rows.map((row) => detail(run, row, truth)));
    const header = [
      "Report",
      "Backend",
      "Model",
      "Mode",
      "Thinking",
      "Answer via",
      ...(input === "narrative"
        ? [
            "English passed",
            "Hindi source",
            "Hindi passed",
            "Passed strict",
            "Failures by rule",
            "Wall s",
          ]
        : [
            "Valid JSON first / final",
            "Found of total",
            "Missed",
            "Invented",
            "Value",
            "Unit",
            "Printed dates read",
            "Invented dates",
            "Misread dates",
            "Range bounds",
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
  const runs: TableRun[] = [];
  const truth = new Map<Sample, Dates>();
  for (const sample of samples) truth.set(sample, await readPrinted(sample));
  const files = (await readdir(results)).sort();
  for (const file of files) {
    if (!/^(medgemma|claude)-.*\.json$/.test(file)) continue;
    const run: TableRun = JSON.parse(await readFile(join(results, file), "utf8"));
    const first = run.rows[0];
    if (!first) continue;
    run.model ??= "usage" in first ? first.usage.model : first.english.model;
    run.thinking ??= "off";
    const markdown = file.replace(/\.json$/, ".md");
    if (run.input === "narrative" && files.includes(markdown)) {
      run.drafts = parseDrafts(await readFile(join(results, markdown), "utf8"));
    }
    runs.push(run);
  }
  await writeFile(
    path,
    doc.replace(/<!-- results:start -->[\s\S]*?<!-- results:end -->/, () =>
      redact(resultTables(runs, truth), baseUrl),
    ),
  );
}
