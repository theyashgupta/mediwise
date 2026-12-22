import { once } from "node:events";
import { createServer } from "node:http";
import { text } from "node:stream/consumers";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, onTestFinished, test, vi } from "vitest";
import { env } from "../config/env.js";
import { extraction, narrative, options, updateTable } from "./eval-medgemma.js";

const forbidden = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error("Unexpected Anthropic call");
  }),
);
vi.mock("../lib/anthropic.js", () => ({ anthropic: { messages: { create: forbidden } } }));
afterEach(() => {
  vi.unstubAllEnvs();
  expect(forbidden).not.toHaveBeenCalled();
});
const budget = { spent: 0, largest: 0 };
class Envelope {
  constructor(readonly body: unknown) {}
}
async function stub(...answers: unknown[]) {
  const bodies: string[] = [];
  const server = createServer(async (req, res) => {
    bodies.push(await text(req));
    const answer = answers.shift();
    if (answer instanceof Envelope) {
      res.end(JSON.stringify(answer.body));
      return;
    }
    res.end(
      JSON.stringify({
        choices: [
          { message: { content: typeof answer === "string" ? answer : JSON.stringify(answer) } },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 4 },
      }),
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  onTestFinished(() => {
    server.close();
    server.closeAllConnections();
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing stub port");
  const config = {
    backend: "medgemma",
    endpoint: { model: "e4b", baseUrl: `http://127.0.0.1:${address.port}` },
  } as const;
  return { bodies, config };
}

test("Default options select all three MedGemma inputs", () => {
  vi.stubEnv("MEDGEMMA_MODEL", "e4b");
  vi.stubEnv("MEDGEMMA_BASE_URL", "http://test.invalid");
  expect(options([])).toMatchObject({
    inputs: ["text", "image", "narrative"],
    config: { backend: "medgemma", endpoint: { mode: "tools" } },
  });
  expect(() => options(["--backend=other"])).toThrow();
});

test("Invalid JSON triggers production retry and an invented marker counts once", async () => {
  const { bodies, config } = await stub("bad", {
    panels: [
      {
        name: null,
        rows: [
          ["HbA1c", 49, "mmol/mol", "< 42", 1],
          ["New marker", 1, null, null, 1],
        ],
      },
    ],
  });
  const row = await extraction("intl-au-hba1c-dual", "text", config, budget);
  expect(row).toMatchObject({
    jsonFirst: false,
    jsonFinal: true,
    validFirst: false,
    validFinal: true,
    usage: { model: "e4b" },
    promptTokens: 20,
    completionTokens: 8,
    result: { found: 1, missed: 13, invented: 1, valueExact: 1, range: 1 },
  });
  expect(row.completionTokensPerWallSecond).toBeGreaterThan(0);
  expect(bodies.join("")).not.toContain("image_url");
});

test("Image mode sends all three UK screenshots", async () => {
  const { bodies, config } = await stub("{}", "bad");
  const image = await extraction("intl-uk-nhs-app-style", "image", config, budget);
  expect(image).toMatchObject({
    jsonFirst: true,
    validFirst: false,
    validFinal: false,
    modelFailure: expect.any(String),
    result: { found: 0, missed: 19, invented: 0 },
  });
  expect(bodies[0]?.match(/image_url":/g)).toHaveLength(3);
});

test("Draft rules count separately and Hindi receives the accepted English text", async () => {
  const draft = (text: string, citedKeys: string[] = []) => ({
    sentences: [{ section: "The headline", text, citedKeys }],
  });
  const { bodies, config } = await stub(
    draft("Ferritin; " + "word ".repeat(21), ["invented"]),
    draft("This report has results."),
    { items: [{ n: 1, text: "रिपोर्ट में नतीजे हैं।" }] },
  );
  const { row, markdown } = await narrative("lipid-only", config, budget);
  expect(row).toMatchObject({
    failures: { absentMarkerNames: 1, long_sentence: 1, semicolon: 1, unknown_key: 1 },
    englishPassed: true,
    hindiPassed: true,
  });
  expect(bodies[2]).toContain("This report has results.");
  expect(markdown).toContain("Ferritin;");
  expect(markdown).toContain("रिपोर्ट में नतीजे हैं।");
});

test("Rejected English drafts remain available and skip Hindi", async () => {
  const { bodies, config } = await stub("bad", "worse");
  const { row, markdown } = await narrative("full-panel", config, budget);
  expect(bodies).toHaveLength(2);
  expect(row.failures).toEqual({ invalid_call: 2 });
  expect(markdown).toContain("worse");
  expect(markdown).toContain("did not produce Hindi");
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
          mode: "tools",
          rows: [
            {
              sample: "offline",
              usage: { model: "e4b" },
              error: "HTTP 400 " + "x".repeat(200),
              wallMs: 1,
            },
            { sample: "cap", usage: { model: "paid" }, stopped: "budget", wallMs: 1 },
            {
              sample: "invalid",
              usage: { model: "e4b" },
              modelFailure: "invalid answer",
              jsonFirst: false,
              jsonFinal: false,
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
              sample: "sample-a",
              requests: [{ source: "tool" }, { source: "content" }],
              usage: { model: backend + "-model" },
              jsonFirst: false,
              jsonFinal: true,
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
            sample: "sample-b",
            requests: [{ source: "content" }],
            english: { model: "e4b" },
            englishPassed: true,
            hindiPassed: false,
            failures: { semicolon: 2, unknown_key: 1 },
            wallMs: 2600,
          },
        ],
      }),
    );
    await updateTable(dir);
    const text = await readFile(doc, "utf8");
    expect(text).toContain(
      "| sample-a | MedGemma | medgemma-model | tools | tool, content | no / yes | 3/4 | 1 | 2 | 2 | 3 | 1/1 | 2 | 1.25 | 8.00 |\n| sample-a | Claude | claude-model |",
    );
    expect(text).toContain(
      "| sample-b | MedGemma | e4b | schema | content | yes | no | semicolon 2, unknown_key 1 | 2.60 |\n| sample-b | Claude | no result file |",
    );
    expect(text).toContain("| Mode | Answer via |");
    expect(text).toContain("| offline | MedGemma | e4b | tools | - | Error: HTTP 400");
    expect(text).not.toContain("x".repeat(101));
    expect(text).toContain("| timeout | MedGemma | e4b | schema | - | Error: timeout |");
    expect(text).toContain("| cap | Claude | paid | tools | - | stopped: budget |");
    expect(text).toContain("| invalid | MedGemma | e4b | tools | - | no / no | 0/19 | 19 |");
    expect(text).toContain("no result file");
    expect(text).toMatch(/^before[\s\S]*after$/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("Hindi retries preserve the rejected item and count the failed rule", async () => {
  const { config } = await stub(
    { sentences: [{ section: "The headline", text: "This report has results.", citedKeys: [] }] },
    { items: [{ n: 1, text: "Ferritin 123 है।" }] },
    { items: [{ n: 1, text: "रिपोर्ट में नतीजे हैं।" }] },
  );
  const { row, markdown } = await narrative("lipid-only", config, budget);
  expect(row.hindiPassed).toBe(true);
  expect(row.failures).toMatchObject({ "Hindi absentMarkerNames": 1 });
  expect(row.hindi.rejections?.length).toBeGreaterThan(0);
  expect(markdown).toContain("Ferritin 123");
});

test("The spend guard stops before a paid request when the next estimate exceeds one dollar", async () => {
  const { row } = await narrative("lipid-only", { backend: "claude" }, { spent: 95, largest: 6 });
  expect(row.requests).toHaveLength(0);
  expect(row).toMatchObject({ stopped: "budget", englishPassed: null, hindiPassed: null });
  expect(row.error).toBeUndefined();
  const read = await extraction(
    "sample-2024",
    "text",
    { backend: "claude" },
    { spent: 95, largest: 6 },
  );
  expect(read).toMatchObject({ stopped: "budget", validFinal: null, requests: [] });
  expect(read.result).toBeUndefined();
});

test("Claude evaluation refuses the configured stub", () => {
  const before = env.CLAUDE_STUB;
  try {
    env.CLAUDE_STUB = true;
    expect(() => options(["--backend=claude"])).toThrow("CLAUDE_STUB");
  } finally {
    env.CLAUDE_STUB = before;
  }
});

test("A length stop misses the report without a retry", async () => {
  const { bodies, config } = await stub(
    new Envelope({ choices: [{ finish_reason: "length", message: { content: "{" } }] }),
  );
  const row = await extraction("intl-au-hba1c-dual", "text", config, budget);
  expect(bodies).toHaveLength(1);
  expect(row).toMatchObject({
    modelFailure: expect.any(String),
    validFinal: false,
    result: { found: 0, missed: 14 },
  });
  expect(row.error).toBeUndefined();
});

test("A malformed envelope stops the report without a model score", async () => {
  const { bodies, config } = await stub(new Envelope({}));
  const row = await extraction("intl-au-hba1c-dual", "text", config, budget);
  expect(bodies).toHaveLength(1);
  expect(row.error).toContain("message");
  expect(row.result).toBeUndefined();
  expect(row.validFinal).toBeNull();
});
