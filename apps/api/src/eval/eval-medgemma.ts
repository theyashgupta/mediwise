import { derived, markers, runEngine, type EngineInput } from "@mediwise/engine";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { z } from "zod";
import { AppError } from "../common/errors.js";
import { env } from "../config/env.js";
import { log } from "../middleware/logger.js";
import { callTool, extractReport, reportUsage, stepUsage } from "../modules/extraction/index.js";
import { absentMarkerNames } from "../modules/findings/index.js";
import {
  writeHindi,
  writeNarrative,
  type HindiUsage,
  type NarrativeUsage,
} from "../modules/narrative/index.js";
import { stepCostCents } from "../modules/spend/claude-cost.js";
import { ModelFailure, openaiCall, type RequestRecord, type Endpoint } from "./openai-client.js";
import { pagesFor, readPrinted, samplesFor, score, type Sample } from "./printed.js";

const research = fileURLToPath(new URL("../../../../docs/research/", import.meta.url));
const engineFixtures = fileURLToPath(
  new URL("../../../../packages/engine/fixtures/", import.meta.url),
);
const inputs = ["text", "image", "narrative"] as const;
type Input = (typeof inputs)[number];
type Backend = { backend: "medgemma"; endpoint: Endpoint } | { backend: "claude" };
type Budget = { spent: number; largest: number };

export function options(args: string[]): { inputs: readonly Input[]; config: Backend } {
  const { values } = parseArgs({
    args,
    options: { input: { type: "string" }, mode: { type: "string" }, backend: { type: "string" } },
  });
  const input = z.enum(inputs).optional().parse(values.input);
  const mode = z.enum(["tools", "schema"]).default("tools").parse(values.mode);
  const backend = z.enum(["medgemma", "claude"]).default("medgemma").parse(values.backend);
  if (backend === "claude" && env.CLAUDE_STUB)
    throw new Error("Disable CLAUDE_STUB before a Claude evaluation.");
  const config: Backend =
    backend === "claude"
      ? { backend }
      : {
          backend,
          endpoint: {
            model: z.string().trim().min(1).parse(process.env.MEDGEMMA_MODEL),
            baseUrl: z.url().parse(process.env.MEDGEMMA_BASE_URL),
            mode,
          },
        };
  return { inputs: input ? [input] : inputs, config };
}

class BudgetStop extends Error {}

function checkBudget(budget: Budget) {
  if (budget.spent + budget.largest > 100) throw new BudgetStop();
}

function claudeCall(records: RequestRecord[], budget: Budget): typeof callTool {
  return async (tool, system, content, usage) => {
    checkBudget(budget);
    const before = { ...usage };
    const start = performance.now();
    const record: RequestRecord = { tool: tool.name, wallMs: 0, parsed: false };
    records.push(record);
    try {
      const result = await callTool(tool, system, content, usage);
      record.raw = JSON.stringify(result, null, 2);
      record.parsed = result !== undefined;
      if (record.parsed) record.source = "tool";
      return result;
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message.startsWith("Claude declined the ") ||
          error.message.endsWith(" output tokens"))
      )
        throw new ModelFailure(error.message);
      throw error;
    } finally {
      record.wallMs = performance.now() - start;
      record.promptTokens =
        usage.inputTokens -
        before.inputTokens +
        usage.cacheWriteTokens -
        before.cacheWriteTokens +
        usage.cachedInputTokens -
        before.cachedInputTokens;
      record.completionTokens = usage.outputTokens - before.outputTokens;
      budget.spent += stepCostCents(usage) - stepCostCents(before);
    }
  };
}

type Issue = { error?: string; modelFailure?: string; stopped?: "budget" };

function issueFor(reason: unknown): Issue {
  if (reason instanceof BudgetStop) return { stopped: "budget" };
  if (
    reason instanceof ModelFailure ||
    reason instanceof z.ZodError ||
    (reason instanceof AppError && reason.status === 422)
  )
    return { modelFailure: reason.message };
  return { error: reason instanceof Error ? reason.message : String(reason) };
}

function interruption(issue: Issue) {
  if (issue.stopped) return "stopped: budget";
  if (issue.error !== undefined) return "Error: " + issue.error.replace(/\s+/g, " ").slice(0, 100);
  return undefined;
}

function metrics(records: RequestRecord[], start: number) {
  const wallMs = performance.now() - start;
  function total(key: "promptTokens" | "completionTokens") {
    return records.length && records.every((record) => record[key] != null)
      ? records.reduce((sum, record) => sum + record[key]!, 0)
      : null;
  }
  const completionTokens = total("completionTokens");
  return {
    wallMs,
    promptTokens: total("promptTokens"),
    completionTokens,
    completionTokensPerWallSecond:
      completionTokens === null ? null : (completionTokens * 1000) / wallMs,
    requests: records.map((record) => ({ ...record, raw: undefined })),
  };
}

export async function extraction(
  sample: Sample,
  input: "text" | "image",
  config: Backend,
  budget: Budget,
) {
  const records: RequestRecord[] = [];
  const usage =
    config.backend === "claude" ? reportUsage().extract : stepUsage(config.endpoint.model);
  const call =
    config.backend === "claude"
      ? claudeCall(records, budget)
      : openaiCall(config.endpoint, records);
  const start = performance.now();
  let result: ReturnType<typeof score> | undefined;
  let truth: Awaited<ReturnType<typeof readPrinted>> | undefined;
  let issue: Issue = {};
  try {
    if (config.backend === "claude") checkBudget(budget);
    truth = await readPrinted(sample);
    const pages = await pagesFor(sample, input);
    result = score(truth, await extractReport(pages, usage, call));
  } catch (reason) {
    issue = issueFor(reason);
    if (truth && issue.modelFailure) {
      result = score(truth, { markers: [] });
      if ("collectedAt" in result) result.collectedAt = result.reportedAt = false;
    }
  }
  return {
    sample,
    usage,
    ...issue,
    ...metrics(records, start),
    jsonFirst: interruption(issue) ? null : (records[0]?.parsed ?? false),
    jsonFinal: interruption(issue) ? null : (records.at(-1)?.parsed ?? false),
    validFirst: interruption(issue)
      ? null
      : !!result && !issue.modelFailure && records.length === 1,
    validFinal: interruption(issue) ? null : !!result && !issue.modelFailure,
    result,
  };
}

const draftItems = z.array(z.object({ text: z.string() }));
const draftSchema = z.object({ sentences: draftItems.optional(), items: draftItems.optional() });

export async function narrative(sample: string, config: Backend, budget: Budget) {
  const records: RequestRecord[] = [];
  const start = performance.now();
  const model = config.backend === "claude" ? reportUsage().narrative.model : config.endpoint.model;
  const english: NarrativeUsage = stepUsage(model);
  const hindi: HindiUsage = stepUsage(model);
  const send =
    config.backend === "claude"
      ? claudeCall(records, budget)
      : openaiCall(config.endpoint, records);
  const failures: Record<string, number> = {};
  function count(rule: string) {
    failures[rule] = (failures[rule] ?? 0) + 1;
  }
  let en: string[] | undefined;
  let hi: string[] | undefined;
  let issue: Issue = {};
  try {
    if (config.backend === "claude") checkBudget(budget);
    const data: EngineInput = JSON.parse(
      await readFile(join(engineFixtures, sample + ".json"), "utf8"),
    );
    const output = runEngine(data);
    const keys = new Set([...output.markers, ...output.derived].map((row) => row.markerKey));
    const call: typeof callTool = async (...args) => {
      const draft = await send(...args);
      const parsed = draftSchema.safeParse(draft);
      const isHindi = args[0].name === "write_hindi";
      const items = isHindi ? parsed.data?.items : parsed.data?.sentences;
      for (const { text } of items ?? []) {
        absentMarkerNames(text, keys).forEach(() =>
          count(isHindi ? "Hindi absentMarkerNames" : "absentMarkerNames"),
        );
      }
      return draft;
    };
    const final = await writeNarrative(output, data.profile, english, call);
    if (final) {
      en = final.sections.flatMap((section) => section.sentences.map((sentence) => sentence.text));
      const names = [
        ...new Set(
          [...markers, ...derived]
            .filter((entry) => keys.has(entry.key))
            .flatMap((entry) => (entry.shortName ? [entry.name, entry.shortName] : [entry.name])),
        ),
      ];
      const translations = await writeHindi(en, names, hindi, call);
      if (translations) hi = en.map((text) => translations.get(text)!);
    }
  } catch (reason) {
    issue = issueFor(reason);
  }
  english.rejections?.forEach(count);
  hindi.rejections?.forEach((rule) => count("Hindi " + rule.replace(/\d+/g, "#")));
  const interrupted = interruption(issue);
  const markdown = [
    `## ${sample}`,
    ...records.map(
      (r, i) => `### ${r.tool} draft ${i + 1}\n\n${(r.raw ?? "No draft.").replace(/^/gm, "    ")}`,
    ),
    "### Final English",
    en?.join("\n\n") ?? (interrupted ? "English unavailable." : "English failed."),
    "### Final Hindi",
    hi?.join("\n\n") ??
      (interrupted
        ? "Hindi unavailable."
        : en
          ? "Hindi failed."
          : "English failed. The model did not produce Hindi."),
    interrupted ?? issue.modelFailure,
  ]
    .filter(Boolean)
    .join("\n\n");
  return {
    markdown,
    row: {
      sample,
      english,
      hindi,
      ...issue,
      failures,
      englishPassed: !en && interrupted ? null : !!en,
      hindiPassed: interrupted ? null : !!hi,
      ...metrics(records, start),
    },
  };
}

type Row = Awaited<ReturnType<typeof extraction>> | Awaited<ReturnType<typeof narrative>>["row"];

function yes(value: boolean | null) {
  if (value === null) return "-";
  return value ? "yes" : "no";
}

function cells(row: Row, mode: string) {
  const via =
    [...new Set(row.requests?.map((request) => request.source).filter(Boolean))].join(", ") || "-";
  const status = interruption(row);
  const wall = (row.wallMs / 1000).toFixed(2);
  if ("englishPassed" in row) {
    const failures = Object.entries(row.failures)
      .map(([rule, count]) => rule + " " + count)
      .join(", ");
    return [
      row.english.model,
      mode,
      via,
      row.englishPassed ? "yes" : (status ?? "no"),
      row.englishPassed ? (status ?? yes(row.hindiPassed)) : "skipped",
      failures || (status ? "-" : "none"),
      wall,
    ];
  }
  const r = row.result;
  const dates = !r ? [] : "eitherDate" in r ? [r.eitherDate] : [r.collectedAt, r.reportedAt];
  return [
    row.usage.model,
    mode,
    via,
    status ?? yes(row.jsonFirst) + " / " + yes(row.jsonFinal),
    r ? `${r.found}/${r.found + r.missed}` : "-",
    r?.missed,
    r?.invented,
    r?.valueExact,
    r?.unit,
    r ? `${dates.filter(Boolean).length}/${dates.length}` : "-",
    r?.range,
    wall,
    row.completionTokensPerWallSecond?.toFixed(2),
  ];
}

async function readRows(dir: string, input: Input, backend: string) {
  try {
    const file = join(dir, "medgemma-2-results", backend + "-" + input + ".json");
    const result: { mode: string; rows: Row[] } = JSON.parse(await readFile(file, "utf8"));
    return new Map(result.rows.map((row) => [row.sample, cells(row, result.mode)]));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return undefined;
  }
}

function tableLine(values: (string | number | undefined)[]) {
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

export async function updateTable(dir: string) {
  const path = join(dir, "medgemma-2-eval.md");
  const doc = await readFile(path, "utf8");
  const lines = ["<!-- results:start -->"];
  for (const input of inputs) {
    const header = [
      "Report",
      "Backend",
      "Model",
      "Mode",
      "Answer via",
      ...(input === "narrative"
        ? ["English passed", "Hindi passed", "Failures by rule", "Wall s"]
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
    lines.push(
      "",
      "### " + input[0]!.toUpperCase() + input.slice(1),
      "",
      tableLine(header),
      tableLine(header.map(() => ":---")),
    );
    const files = [
      { backend: "MedGemma", rows: await readRows(dir, input, "medgemma") },
      { backend: "Claude", rows: await readRows(dir, input, "claude") },
    ];
    const names = new Set(files.flatMap((file) => Array.from(file.rows?.keys() ?? [])));
    if (!names.size) names.add("-");
    for (const sample of names) {
      for (const { backend, rows } of files) {
        const row = rows?.get(sample);
        const values = row ?? [rows ? "no report" : "no result file"];
        lines.push(tableLine(header.map((_, i) => [sample, backend, ...values][i])));
      }
    }
  }
  lines.push("", "<!-- results:end -->");
  await writeFile(
    path,
    doc.replace(/<!-- results:start -->[\s\S]*?<!-- results:end -->/, () => lines.join("\n")),
  );
}

async function main() {
  const { inputs: selected, config } = options(process.argv.slice(2));
  const budget = { spent: 0, largest: 0 };
  const dir = join(research, "medgemma-2-results");
  await mkdir(dir, { recursive: true });
  for (const input of selected) {
    const rows: Row[] = [];
    const markdown: string[] = [];
    const stem = join(dir, config.backend + "-" + input);
    const names =
      input === "narrative"
        ? (await readdir(engineFixtures))
            .filter((name) => name.endsWith(".expected.json"))
            .sort()
            .map((name) => name.replace(".expected.json", ""))
        : samplesFor(input);
    for (const sample of names) {
      const before = budget.spent;
      if (input === "narrative") {
        const result = await narrative(sample, config, budget);
        rows.push(result.row);
        markdown.push(result.markdown);
      } else rows.push(await extraction(sample as Sample, input, config, budget));
      budget.largest = Math.max(budget.largest, budget.spent - before);
      const last = rows.at(-1)!;
      log.info(
        `${input} ${sample} ${last.stopped ? "stopped: budget" : last.error || last.modelFailure ? "failed" : "complete"}`,
      );
      if (last.stopped) break;
    }
    if (!rows.length) break;
    const mode = config.backend === "claude" ? "tools" : config.endpoint.mode;
    await writeFile(
      stem + ".json",
      JSON.stringify({ backend: config.backend, input, mode, rows }, null, 2) + "\n",
    );
    if (markdown.length) await writeFile(stem + ".md", markdown.join("\n\n") + "\n");
    await updateTable(research);
    if (rows.at(-1)?.stopped) break;
  }
}

if (import.meta.main) await main();
