import { derived, markers, runEngine, type EngineInput } from "@mediwise/engine";
import { mkdir, readFile, readdir } from "node:fs/promises";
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
  narrativeExamples,
  writeHindi,
  writeNarrative,
  type HindiUsage,
  type NarrativeUsage,
} from "../modules/narrative/index.js";
import { stepCostCents } from "../modules/spend/claude-cost.js";
import {
  defaultContext,
  OverContext,
  ModelFailure,
  openaiCall,
  type RequestRecord,
  type Endpoint,
} from "./openai-client.js";
import { pagesFor, readPrinted, samplesFor, score, type Mismatch, type Sample } from "./printed.js";
import {
  redact,
  interruption,
  writeRun,
  updateTable,
  type Run,
  type Issue,
} from "./medgemma-results.js";

export { updateTable };

const research = fileURLToPath(new URL("../../../../docs/research/", import.meta.url));
const engineFixtures = fileURLToPath(
  new URL("../../../../packages/engine/fixtures/", import.meta.url),
);
const inputs = ["text", "image", "narrative"] as const;
type Input = (typeof inputs)[number];
type Backend = { backend: "medgemma"; endpoint: Endpoint } | { backend: "claude" };
type Budget = { spent: number; largest: number };

export function options(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      "table-only": { type: "boolean" },
      thinking: { type: "string" },
      sample: { type: "string" },
      input: { type: "string" },
      mode: { type: "string" },
      backend: { type: "string" },
      temperature: { type: "string" },
      "require-header": { type: "boolean" },
      run: { type: "string" },
    },
  });
  const label = z
    .string()
    .regex(/^[a-z0-9-]+$/)
    .optional()
    .parse(values.run);
  const temperature = z
    .string()
    .trim()
    .min(1)
    .pipe(z.coerce.number<string>().nonnegative())
    .optional()
    .parse(values.temperature);
  const requireHeader = values["require-header"];
  if (temperature !== undefined || requireHeader) {
    if (values.backend === "claude")
      throw new Error("Use MedGemma for temperature or required headers.");
    if (!label) throw new Error("Specify a run label for temperature or required headers.");
  }
  if (values["table-only"]) {
    if (label) throw new Error("Remove the run label for table-only mode.");
    return { tableOnly: true as const };
  }
  const thinking = z.enum(["on", "off"]).default("off").parse(values.thinking);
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
            thinking,
            temperature,
            requireHeader,
            context: z.coerce
              .number()
              .int()
              .positive()
              .default(defaultContext)
              .parse(process.env.MEDGEMMA_CONTEXT),
          },
        };
  if (backend === "claude" && thinking === "on")
    throw new Error("Claude uses the production thinking settings.");
  return {
    tableOnly: false as const,
    inputs: input ? [input] : inputs,
    config,
    sample: values.sample,
    label,
  };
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

function issueFor(reason: unknown, config: Backend): Issue {
  if (reason instanceof OverContext) return { overContext: true };
  const detail = redact(
    reason instanceof Error ? reason.message : String(reason),
    config.backend === "medgemma" ? config.endpoint.baseUrl : undefined,
  );
  if (reason instanceof BudgetStop) return { stopped: "budget" };
  if (
    reason instanceof ModelFailure ||
    reason instanceof z.ZodError ||
    (reason instanceof AppError && reason.status === 422)
  )
    return { modelFailure: detail };
  return { error: detail };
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
    requests: records,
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
  const mismatches: Mismatch[] = [];
  let result: ReturnType<typeof score> | undefined;
  let truth: Awaited<ReturnType<typeof readPrinted>> | undefined;
  let issue: Issue = {};
  try {
    if (config.backend === "claude") checkBudget(budget);
    truth = await readPrinted(sample);
    const pages = await pagesFor(sample, input);
    result = score(truth, await extractReport(pages, usage, call), mismatches);
  } catch (reason) {
    issue = issueFor(reason, config);
    if (truth && issue.modelFailure) {
      result = score(truth, { markers: [] }, mismatches, true);
    }
  }
  return {
    sample,
    usage,
    mismatches,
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

export function fixedEnglish(index: number) {
  const example = narrativeExamples[index % 2]!;
  return {
    sentences: example.map((sentence) => sentence.text),
    keys: new Set(example.flatMap((sentence) => sentence.citedKeys)),
  };
}

export async function narrative(sample: string, config: Backend, budget: Budget, index = 0) {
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
  let hindiSource: "model English" | "fixed English" | undefined;
  let sourceText: string[] | undefined;
  let issue: Issue = {};
  try {
    if (config.backend === "claude") checkBudget(budget);
    const data: EngineInput = JSON.parse(
      await readFile(join(engineFixtures, sample + ".json"), "utf8"),
    );
    const output = runEngine(data);
    let keys = new Set([...output.markers, ...output.derived].map((row) => row.markerKey));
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
    try {
      const final = await writeNarrative(output, data.profile, english, call);
      en = final?.sections.flatMap((section) => section.sentences.map((sentence) => sentence.text));
    } catch (reason) {
      if (!(reason instanceof ModelFailure)) throw reason;
      issue = issueFor(reason, config);
    }
    if (en) {
      hindiSource = "model English";
      sourceText = en;
    } else {
      const example = fixedEnglish(index);
      hindiSource = "fixed English";
      sourceText = example.sentences;
      keys = example.keys;
    }
    const names = [
      ...new Set(
        [...markers, ...derived]
          .filter((entry) => keys.has(entry.key))
          .flatMap((entry) => (entry.shortName ? [entry.name, entry.shortName] : [entry.name])),
      ),
    ];
    const translations = await writeHindi(sourceText, names, hindi, call);
    if (translations) hi = sourceText.map((text) => translations.get(text)!);
  } catch (reason) {
    issue = issueFor(reason, config);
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
    en?.join("\n\n") ?? (hindiSource ? "English failed." : "English unavailable."),
    hindiSource ? "Hindi source: " + hindiSource : undefined,
    hindiSource === "fixed English" ? sourceText?.join("\n\n") : undefined,
    "### Final Hindi",
    hi?.join("\n\n") ?? (interrupted ? "Hindi unavailable." : "Hindi failed."),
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
      hindiSource,
      englishPassed: !hindiSource && interrupted ? null : !!en,
      hindiPassed: interrupted ? null : !!hi,
      ...metrics(records, start),
    },
  };
}

export type Row =
  Awaited<ReturnType<typeof extraction>> | Awaited<ReturnType<typeof narrative>>["row"];

export async function selectSamples(selected: readonly Input[], sample?: string) {
  const groups = [];
  for (const input of selected) {
    const names =
      input === "narrative"
        ? (await readdir(engineFixtures))
            .filter((name) => name.endsWith(".expected.json"))
            .sort()
            .map((name) => name.replace(".expected.json", ""))
        : samplesFor(input);
    const reports = names
      .map((name, index) => ({ name, index }))
      .filter((row) => sample === undefined || row.name === sample);
    if (reports.length) groups.push({ input, reports });
  }
  if (!groups.length) throw new Error("Unknown sample for the selected input.");
  return groups;
}

async function main() {
  const args = options(process.argv.slice(2));
  if (args.tableOnly) return updateTable(research);
  const { inputs: selected, config, sample } = args;
  const groups = await selectSamples(selected, sample);
  const budget = { spent: 0, largest: 0 };
  const dir = join(research, "medgemma-2-results");
  await mkdir(dir, { recursive: true });
  for (const { input, reports } of groups) {
    const rows: Row[] = [];
    const markdown: string[] = [];
    for (const { name, index } of reports) {
      const before = budget.spent;
      if (input === "narrative") {
        const result = await narrative(name, config, budget, index);
        rows.push(result.row);
        markdown.push(result.markdown);
      } else rows.push(await extraction(name as Sample, input, config, budget));
      budget.largest = Math.max(budget.largest, budget.spent - before);
      const last = rows.at(-1)!;
      log.info(
        `${input} ${name} ${last.stopped ? "stopped: budget" : last.overContext ? "over context" : last.error || last.modelFailure ? "failed" : "complete"}`,
      );
      if (last.stopped) break;
    }
    const endpoint = config.backend === "medgemma" ? config.endpoint : undefined;
    const first = rows[0]!;
    const run: Run = {
      backend: config.backend,
      input,
      sample,
      mode: endpoint?.mode ?? "tools",
      thinking: endpoint?.thinking ?? "off",
      context: endpoint?.context,
      temperature: endpoint?.temperature,
      requireHeader: endpoint?.requireHeader,
      label: args.label,
      model: "usage" in first ? first.usage.model : first.english.model,
      rows,
    };
    await writeRun(dir, run, markdown, endpoint?.baseUrl);
    if (!run.label) await updateTable(research, endpoint?.baseUrl);
    if (rows.at(-1)?.stopped) break;
  }
}

if (import.meta.main) await main();
