import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { text } from "node:stream/consumers";
import type { callTool } from "../modules/extraction/index.js";

const maxTokens = 16000;
export const defaultContext = 32768;
export class OverContext extends Error {}
export class ModelFailure extends Error {}

export type RequestRecord = {
  tool: string;
  wallMs: number;
  promptTokens?: number;
  completionTokens?: number;
  source?: "tool" | "content";
  finishReason?: string | null;
  reasoningChars?: number;
  parsed: boolean;
  raw?: string;
};

export type Endpoint = {
  baseUrl: string;
  model: string;
  mode?: "tools" | "schema";
  timeoutMs?: number;
  thinking?: "off" | "on";
  context?: number;
};

type ResponseBody = {
  choices?: {
    finish_reason?: string | null;
    message?: {
      tool_calls?: { function: { arguments: string } }[];
      content?: string | null;
      reasoning?: string | null;
    };
  }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
};

/** Let the evaluation timeout cover slow models that send no headers during generation. */
async function complete(endpoint: Endpoint, payload: unknown) {
  const base = endpoint.baseUrl.replace(/\/+$/, "").replace(/\/v1$/, "");
  const url = new URL(base + "/v1/chat/completions");
  const request = url.protocol === "https:" ? httpsRequest : httpRequest;
  const signal = AbortSignal.timeout(endpoint.timeoutMs ?? 600_000);
  const data = JSON.stringify(payload);
  try {
    const response = await new Promise<import("node:http").IncomingMessage>((resolve, reject) => {
      const req = request(
        url,
        {
          method: "POST",
          signal,
          headers: {
            "Content-Type": "application/json",
            "Content-Length": Buffer.byteLength(data),
          },
        },
        resolve,
      );
      req.on("error", reject);
      req.end(data);
    });
    return { status: response.statusCode ?? 0, raw: await text(response) };
  } catch (error) {
    signal.throwIfAborted();
    throw error;
  }
}

export function overContext(record: RequestRecord, context = defaultContext) {
  const { promptTokens, completionTokens, finishReason } = record;
  return (
    completionTokens != null &&
    ((promptTokens != null && promptTokens + completionTokens >= context) ||
      (finishReason === "length" && completionTokens < maxTokens))
  );
}

/** Ollama rejects false tuple items, so express the tuple length on a separate schema copy. */
function ollamaSchema(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(ollamaSchema);
  if (!value || typeof value !== "object") return value;
  const node = Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, ollamaSchema(child)]),
  );
  if (node.items === false && Array.isArray(node.prefixItems)) {
    delete node.items;
    node.minItems = node.maxItems = node.prefixItems.length;
  }
  return node;
}

export function openaiCall(
  endpoint: Endpoint,
  records: RequestRecord[],
  send = complete,
): typeof callTool {
  return async (tool, system, blocks, usage) => {
    usage.model = endpoint.model;
    const content = blocks.map((block) => {
      if (block.type === "text") return { type: "text", text: block.text };
      if (block.type === "image" && block.source.type === "base64") {
        const { media_type, data } = block.source;
        return { type: "image_url", image_url: { url: `data:${media_type};base64,${data}` } };
      }
      throw new Error("Unsupported input block");
    });
    const { name, description, input_schema } = tool;
    const format =
      endpoint.mode === "schema"
        ? {
            response_format: {
              type: "json_schema",
              json_schema: { name, description, schema: ollamaSchema(input_schema) },
            },
          }
        : {
            tools: [
              { type: "function", function: { name, description, parameters: input_schema } },
            ],
          };
    const record: RequestRecord = { tool: name, wallMs: 0, parsed: false };
    records.push(record);
    const start = performance.now();
    try {
      const { status, raw } = await send(endpoint, {
        model: usage.model,
        max_tokens: maxTokens,
        ...(endpoint.thinking === "on" ? {} : { reasoning_effort: "none" }),
        messages: [
          { role: "system", content: system },
          { role: "user", content },
        ],
        ...format,
      });
      if (
        status === 500 &&
        endpoint.mode !== "schema" &&
        /\binvalid arguments in call to tool\b/i.test(raw)
      ) {
        record.source = "tool";
        record.raw = raw;
        return undefined;
      }
      if (status < 200 || status >= 300)
        throw new Error(`Endpoint returned HTTP ${status}. ${raw.slice(0, 500)}`);
      const body: ResponseBody = JSON.parse(raw);
      const choice = body?.choices?.[0];
      const message = choice?.message;
      if (!message || typeof message !== "object" || Array.isArray(message))
        throw new Error("The endpoint response has no choices[0].message.");
      record.reasoningChars = message.reasoning?.length ?? 0;
      record.finishReason = choice.finish_reason;
      record.promptTokens = body.usage?.prompt_tokens;
      record.completionTokens = body.usage?.completion_tokens;
      usage.inputTokens += record.promptTokens ?? 0;
      usage.outputTokens += record.completionTokens ?? 0;

      const args = message?.tool_calls?.[0]?.function.arguments;
      record.source = args == null ? "content" : "tool";
      record.raw = args ?? message?.content ?? "";
      if (overContext(record, endpoint.context)) throw new OverContext("over context");
      if (record.finishReason === "length")
        throw new ModelFailure("The answer reached the output token limit.");
      const json = record.raw.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, "$1");
      try {
        const input: unknown = JSON.parse(json);
        record.parsed = true;
        return input;
      } catch (error) {
        if (error instanceof SyntaxError) return undefined;
        throw error;
      }
    } finally {
      record.wallMs = performance.now() - start;
    }
  };
}
