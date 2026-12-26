import { once } from "node:events";
import { createServer } from "node:http";
import { text } from "node:stream/consumers";
import { expect, onTestFinished, test, vi } from "vitest";
import { extractReport, stepUsage } from "../modules/extraction/index.js";
import { overContext, ModelFailure, openaiCall, type RequestRecord } from "./openai-client.js";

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

async function stub(body?: string, status = 200) {
  const requests: { path?: string; body: unknown }[] = [];
  const prefix = `/${crypto.randomUUID()}`;
  const server = createServer(async (req, res) => {
    if (req.method !== "POST" || req.url !== `${prefix}/v1/chat/completions`) {
      res.writeHead(404).end();
      return;
    }
    requests.push({ path: req.url.slice(prefix.length), body: JSON.parse(await text(req)) });
    if (body !== undefined) res.writeHead(status).end(body);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  onTestFinished(() => {
    server.close();
    server.closeAllConnections();
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing stub port");
  return {
    endpoint: { model: "test-model", baseUrl: `http://127.0.0.1:${address.port}${prefix}/v1` },
    requests,
  };
}

const tool = { name: "test", input_schema: { type: "object" as const } };
test("The stub ignores a GET and a POST outside its prefix", async () => {
  const { endpoint, requests } = await stub("{}");
  const get = await fetch(`${endpoint.baseUrl}/chat/completions`);
  const post = await fetch(new URL("/v1/chat/completions", endpoint.baseUrl), { method: "POST" });
  expect(get.status).toBe(404);
  expect(post.status).toBe(404);
  expect(requests).toHaveLength(0);
});

test("A function request sends a data URI and reads tool arguments before content", async () => {
  const records: RequestRecord[] = [];
  const { endpoint, requests } = await stub(
    JSON.stringify({
      choices: [
        {
          finish_reason: "tool_calls",
          message: {
            reasoning: "abc",
            content: "bad",
            tool_calls: [{ function: { arguments: '{"ok":true}' } }],
          },
        },
      ],
      usage: { prompt_tokens: 40, completion_tokens: 5 },
    }),
  );
  const usage = stepUsage("unused");
  const result = await openaiCall(endpoint, records)(
    tool,
    "system",
    [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: "YQ==" } }],
    usage,
  );
  expect(requests[0]).toMatchObject({
    path: "/v1/chat/completions",
    body: {
      reasoning_effort: "none",
      tools: [{ type: "function", function: { name: "test", parameters: tool.input_schema } }],
      messages: [
        { role: "system", content: "system" },
        {
          role: "user",
          content: [{ type: "image_url", image_url: { url: "data:image/jpeg;base64,YQ==" } }],
        },
      ],
    },
  });
  expect(result).toEqual({ ok: true });
  expect(usage).toMatchObject({ model: "test-model", inputTokens: 40, outputTokens: 5 });
  expect(records).toMatchObject([
    {
      reasoningChars: 3,
      source: "tool",
      parsed: true,
      promptTokens: 40,
      completionTokens: 5,
      finishReason: "tool_calls",
    },
  ]);
});

test("Schema mode accepts fenced JSON without token counts", async () => {
  const records: RequestRecord[] = [];
  const { endpoint, requests } = await stub(
    JSON.stringify({ choices: [{ message: { content: "```json\n{}\n```" } }] }),
  );
  expect(
    await openaiCall({ ...endpoint, thinking: "on", mode: "schema" }, records)(
      tool,
      "",
      [],
      stepUsage(""),
    ),
  ).toEqual({});
  expect(requests[0]?.body).not.toHaveProperty("reasoning_effort");
  expect(requests[0]?.body).not.toHaveProperty("tools");
  expect(requests[0]?.body).toMatchObject({
    response_format: { type: "json_schema", json_schema: { schema: tool.input_schema } },
  });
  expect(records[0]).toMatchObject({ source: "content", parsed: true });
  expect(records[0]?.promptTokens).toBeUndefined();
});

test("A timeout before response headers throws and records elapsed time", async () => {
  const { endpoint } = await stub();
  const records: RequestRecord[] = [];
  await expect(
    openaiCall({ ...endpoint, timeoutMs: 25 }, records)(tool, "", [], stepUsage("")),
  ).rejects.toMatchObject({ name: "TimeoutError" });
  expect(records[0]?.wallMs).toBeGreaterThan(0);
});

test("An HTTP error includes only the first 500 characters of the body", async () => {
  const body = "model does not support tools".padEnd(500, ".") + "hidden";
  const { endpoint } = await stub(body, 400);
  await expect(openaiCall(endpoint, [])(tool, "", [], stepUsage(""))).rejects.toMatchObject({
    message: "Endpoint returned HTTP 400. " + body.slice(0, 500),
  });
});

test("A length stop throws a model failure and records the partial answer", async () => {
  const { endpoint } = await stub(
    JSON.stringify({ choices: [{ finish_reason: "length", message: { content: "{" } }] }),
  );
  const records: RequestRecord[] = [];
  await expect(openaiCall(endpoint, records)(tool, "", [], stepUsage(""))).rejects.toBeInstanceOf(
    ModelFailure,
  );
  expect(records[0]).toMatchObject({ parsed: false, finishReason: "length", raw: "{" });
});

test.each(["not JSON", "null", "{}", '{"choices":[{}]}'])(
  "A bad HTTP 200 envelope throws for %s",
  async (body) => {
    const { endpoint } = await stub(body);
    await expect(openaiCall(endpoint, [])(tool, "", [], stepUsage(""))).rejects.toThrow();
  },
);

test("Malformed model JSON returns an invalid answer for production retry", async () => {
  const { endpoint } = await stub(JSON.stringify({ choices: [{ message: { content: "{" } }] }));
  expect(await openaiCall(endpoint, [])(tool, "", [], stepUsage(""))).toBeUndefined();
});

test("Context checks use the request total and early length stops", () => {
  const record = {
    tool: "test",
    wallMs: 1,
    parsed: false,
    promptTokens: 32760,
    completionTokens: 8,
  };
  expect(overContext(record)).toBe(true);
  expect(overContext(record, 65536)).toBe(false);
  expect(overContext({ ...record, finishReason: "length" }, 65536)).toBe(true);
  expect(overContext({ ...record, finishReason: "length", completionTokens: 16000 }, 65536)).toBe(
    false,
  );
});

const local = { model: "test-model", baseUrl: "http://test.invalid" };

test("Only schema mode rewrites nested fixed tuples and leaves the original schema intact", async () => {
  const pair = { prefixItems: [{ type: "string" }, { type: "number" }], items: false };
  const input_schema = {
    type: "object" as const,
    properties: {
      rows: { type: "array", items: { anyOf: [pair, { prefixItems: [pair], items: false }] } },
      empty: { items: false },
      open: { prefixItems: [{ type: "string" }], items: true },
    },
  };
  const original = structuredClone(input_schema);
  const payloads: unknown[] = [];
  for (const mode of ["schema", "tools"] as const) {
    const call = openaiCall({ ...local, mode }, [], async (_, payload) => {
      payloads.push(payload);
      return { status: 200, raw: JSON.stringify({ choices: [{ message: { content: "{}" } }] }) };
    });
    await call({ ...tool, input_schema }, "", [], stepUsage(""));
  }
  const fixed = { prefixItems: pair.prefixItems, minItems: 2, maxItems: 2 };
  expect(payloads[0]).toHaveProperty("response_format.json_schema.schema", {
    ...original,
    properties: {
      ...original.properties,
      rows: {
        type: "array",
        items: { anyOf: [fixed, { prefixItems: [fixed], minItems: 1, maxItems: 1 }] },
      },
    },
  });
  expect(payloads[1]).toHaveProperty("tools.0.function.parameters", original);
  expect(input_schema).toEqual(original);
});

const invalidArguments = JSON.stringify({
  error: { message: "invalid arguments in call to tool record_extraction" },
});

test("Ollama tool argument errors keep the raw answer and trigger the production extraction retry", async () => {
  const records: RequestRecord[] = [];
  const answer = { panels: [{ name: null, rows: [["HbA1c", 5.4, "%", null, 1]] }] };
  const call = openaiCall(local, records, async () =>
    records.length === 1
      ? { status: 500, raw: invalidArguments }
      : {
          status: 200,
          raw: JSON.stringify({ choices: [{ message: { content: JSON.stringify(answer) } }] }),
        },
  );
  const report = await extractReport([{ text: "fixture" }], stepUsage(""), call);
  expect(report.markers).toMatchObject([{ rawName: "HbA1c", value: 5.4 }]);
  expect(records).toMatchObject([
    { source: "tool", raw: invalidArguments, parsed: false },
    { parsed: true },
  ]);
});

test.each([
  ["schema", 500, invalidArguments],
  ["tools", 400, invalidArguments],
  ["tools", 500, "internal error"],
] as const)("%s keeps unrelated HTTP %i responses as errors", async (mode, status, raw) => {
  const call = openaiCall({ ...local, mode }, [], async () => ({ status, raw }));
  await expect(call(tool, "", [], stepUsage(""))).rejects.toThrow(`HTTP ${status}`);
});

test.each([undefined, 0, 0.25])(
  "The client sends temperature %s only when set and records the response identity",
  async (temperature) => {
    const records: RequestRecord[] = [];
    const call = openaiCall(
      { ...local, temperature, requireHeader: true },
      records,
      async (_, payload) => {
        if (temperature === undefined) expect(payload).not.toHaveProperty("temperature");
        else expect(payload).toHaveProperty("temperature", temperature);
        expect(payload).toHaveProperty("tools.0.function.parameters", tool.input_schema);
        return {
          status: 200,
          raw: JSON.stringify({
            id: "reply",
            model: "served",
            choices: [{ message: { content: '{"labName":null}' } }],
          }),
        };
      },
    );
    expect(await call(tool, "", [], stepUsage(""))).toEqual({ labName: null });
    expect(records[0]).toMatchObject({ responseId: "reply", responseModel: "served" });
  },
);

test.each(["tools", "schema"] as const)(
  "Required headers in %s mode affect only the outgoing extraction schema and parsed answer",
  async (mode) => {
    const date = { type: "string", format: "date" };
    const properties = {
      labName: { type: "string" },
      collectedAt: date,
      reportedAt: date,
      panels: { type: "array" },
    };
    const extractionTool = {
      name: "record_extraction",
      input_schema: { type: "object" as const, properties, required: ["panels"] },
    };
    const original = structuredClone(extractionTool);
    const content = JSON.stringify({
      labName: null,
      collectedAt: "",
      reportedAt: null,
      panels: [],
    });
    const records: RequestRecord[] = [];
    const call = openaiCall(
      { ...local, mode, requireHeader: true },
      records,
      async (_, payload) => {
        const path =
          mode === "tools" ? "tools.0.function.parameters" : "response_format.json_schema.schema";
        expect(payload).toHaveProperty(path, {
          type: "object",
          required: ["panels", "labName", "collectedAt", "reportedAt"],
          properties: {
            panels: properties.panels,
            labName: { anyOf: [properties.labName, { type: "null" }] },
            collectedAt: { anyOf: [date, { type: "null" }] },
            reportedAt: { anyOf: [date, { type: "null" }] },
          },
        });
        return { status: 200, raw: JSON.stringify({ choices: [{ message: { content } }] }) };
      },
    );
    expect(await call(extractionTool, "", [], stepUsage(""))).toEqual({ panels: [] });
    expect(records[0]?.raw).toBe(content);
    expect(extractionTool).toEqual(original);
  },
);
