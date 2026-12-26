import { once } from "node:events";
import { createServer } from "node:http";
import { text } from "node:stream/consumers";
import { afterEach, expect, onTestFinished, test, vi } from "vitest";
import { narrativeExamples } from "../modules/narrative/index.js";
import { env } from "../config/env.js";
import { extraction, narrative, options, selectSamples, fixedEnglish } from "./eval-medgemma.js";

import { redact } from "./medgemma-results.js";

const forbidden = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error("Unexpected Anthropic call");
  }),
);
vi.mock("../lib/anthropic.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/anthropic.js")>()),
  anthropic: { messages: { create: forbidden } },
}));
const medgemma = {
  MEDGEMMA_MODEL: env.MEDGEMMA_MODEL,
  MEDGEMMA_BASE_URL: env.MEDGEMMA_BASE_URL,
  MEDGEMMA_CONTEXT: env.MEDGEMMA_CONTEXT,
};
afterEach(() => {
  Object.assign(env, medgemma);
  expect(forbidden).not.toHaveBeenCalled();
});
const budget = { spent: 0, largest: 0 };
class Envelope {
  constructor(readonly body: unknown) {}
}
async function stub(...answers: unknown[]) {
  const bodies: string[] = [];
  const prefix = `/${crypto.randomUUID()}`;
  const server = createServer(async (req, res) => {
    if (req.method !== "POST" || req.url !== `${prefix}/v1/chat/completions`) {
      res.writeHead(404).end();
      return;
    }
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
    endpoint: { model: "e4b", baseUrl: `http://127.0.0.1:${address.port}${prefix}` },
  } as const;
  return { bodies, config };
}

test("Table-only mode bypasses model and endpoint configuration", () => {
  env.MEDGEMMA_MODEL = undefined;
  env.MEDGEMMA_BASE_URL = undefined;
  env.MEDGEMMA_CONTEXT = "invalid";
  expect(options(["--table-only"])).toEqual({ tableOnly: true });
});

test("An empty MedGemma context fails validation only when the evaluator uses it", () => {
  env.MEDGEMMA_MODEL = "e4b";
  env.MEDGEMMA_BASE_URL = "http://test.invalid";
  env.MEDGEMMA_CONTEXT = "";
  expect(options(["--table-only"])).toEqual({ tableOnly: true });
  expect(() => options([])).toThrow();
});

test("Default options select all three MedGemma inputs", () => {
  env.MEDGEMMA_MODEL = "e4b";
  env.MEDGEMMA_BASE_URL = "http://test.invalid";
  env.MEDGEMMA_CONTEXT = undefined;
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
    requests: [{ raw: "bad" }, { raw: expect.stringContaining("New marker") }],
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
    hindiSource: "model English",
    englishPassed: true,
    hindiPassed: true,
  });
  expect(bodies[2]).toContain("This report has results.");
  expect(markdown).toContain("Ferritin;");
  expect(markdown).toContain("रिपोर्ट में नतीजे हैं।");
});

test.each([0, 1])(
  "Rejected English drafts use fixed example %i with its printed names",
  async (index) => {
    const example = narrativeExamples[index]!;
    const { bodies, config } = await stub(
      "bad",
      "worse",
      { items: [] },
      { items: [] },
      { items: [] },
    );
    const { row, markdown } = await narrative("full-panel", config, budget, index);
    expect(row).toMatchObject({
      englishPassed: false,
      hindiSource: "fixed English",
      failures: { invalid_call: 2 },
    });
    expect(bodies[2]).toContain(example[0]!.text);
    const names = JSON.parse(bodies[2]!).messages[1].content[0].text;
    expect(names).toContain(index ? "Vitamin D" : "LDL cholesterol");
    expect(markdown).toContain("worse");
    expect(markdown).toContain("fixed English");
    expect(markdown).toContain(example[0]!.text);
  },
);

test("Sample selection preserves the full fixture index and rejects unknown names", async () => {
  const optionsList = ["text", "image", "narrative"] as const;
  const all = await selectSamples(optionsList);
  expect(await selectSamples(optionsList, "sample-2024")).toEqual(
    all.slice(0, 2).map((group) => ({
      ...group,
      reports: group.reports.filter((row) => row.name === "sample-2024"),
    })),
  );
  const only = await selectSamples(optionsList, "lipid-only");
  expect(only).toEqual([
    { input: "narrative", reports: [all[2]!.reports.find((row) => row.name === "lipid-only")] },
  ]);
  await expect(selectSamples(["text"], "bogus")).rejects.toThrow("Unknown sample");
});

test("Thinking and context default to direct answers and 32768 tokens", () => {
  env.MEDGEMMA_MODEL = "model";
  env.MEDGEMMA_BASE_URL = "http://test.invalid";
  env.MEDGEMMA_CONTEXT = undefined;
  expect(options([]).config).toMatchObject({
    endpoint: { thinking: "off", context: 32768, mode: "tools" },
  });
  env.MEDGEMMA_CONTEXT = "64000";
  expect(options(["--sample=full-panel", "--thinking=on"])).toMatchObject({
    sample: "full-panel",
    config: { endpoint: { thinking: "on", context: 64000 } },
  });
  expect(() => options(["--thinking=other"])).toThrow();
});

test("Error text hides URL origins, bare hosts and ports", () => {
  expect(
    redact(
      "http://test.invalid:1234/v1 and test.invalid:1234 and test.invalid",
      "http://test.invalid:1234/v1",
    ),
  ).toBe("<endpoint>/v1 and <endpoint> and <endpoint>");
});

test("A stray GET leaves the full-context answer for extraction", async () => {
  const { config, bodies } = await stub(
    new Envelope({
      choices: [{ message: { content: "{}" } }],
      usage: { prompt_tokens: 32760, completion_tokens: 8 },
    }),
  );
  const stray = await fetch(`${config.endpoint.baseUrl}/v1/chat/completions`);
  const row = await extraction("intl-au-hba1c-dual", "text", config, budget);
  expect(bodies).toHaveLength(1);
  expect(stray.status).toBe(404);
  expect(row.overContext).toBe(true);
});

test("A full context keeps the raw answer and skips scores and retries", async () => {
  const { config, bodies } = await stub(
    new Envelope({
      choices: [{ message: { content: "{}", reasoning: "abc" } }],
      usage: { prompt_tokens: 32760, completion_tokens: 8 },
    }),
  );
  const row = await extraction("intl-au-hba1c-dual", "text", config, budget);
  expect(bodies).toHaveLength(1);
  expect(row).toMatchObject({
    overContext: true,
    validFinal: null,
    requests: [{ raw: "{}", reasoningChars: 3 }],
  });
  expect(row.modelFailure).toBeUndefined();
  expect(row.result).toBeUndefined();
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

test("The fixed source alternates examples with the matching marker keys", () => {
  for (const i of [0, 1, 2, 3]) {
    const source = fixedEnglish(i);
    expect(source.sentences).toEqual(narrativeExamples[i % 2]!.map((sentence) => sentence.text));
    expect(source.keys.has("ldl_cholesterol")).toBe(i % 2 === 0);
    expect(source.keys.has("vitamin_d")).toBe(i % 2 === 1);
  }
});

test("A labelled run accepts zero temperature and required headers", () => {
  env.MEDGEMMA_MODEL = "e4b";
  env.MEDGEMMA_BASE_URL = "http://test.invalid";
  env.MEDGEMMA_CONTEXT = undefined;
  expect(options(["--temperature=0", "--require-header", "--run=check-1"])).toMatchObject({
    label: "check-1",
    config: { endpoint: { temperature: 0, requireHeader: true } },
  });
});

test.each(["--temperature=0", "--require-header"])(
  "The option %s requires a labelled MedGemma run",
  (flag) => {
    expect(() => options([flag])).toThrow("run label");
    expect(() => options([flag, "--run=test", "--backend=claude"])).toThrow("MedGemma");
  },
);

test.each([
  "--run=",
  "--run=../test",
  "--run=Test",
  "--run=a_b",
  "--temperature=-1",
  "--temperature=",
  "--temperature=NaN",
  "--temperature=Infinity",
  "--table-only",
])("Rerun options reject %s", (flag) => {
  env.MEDGEMMA_MODEL = "e4b";
  env.MEDGEMMA_BASE_URL = "http://test.invalid";
  env.MEDGEMMA_CONTEXT = undefined;
  expect(() => options(flag.startsWith("--run=") ? [flag] : [flag, "--run=test"])).toThrow();
});
