import { expect, test, vi } from "vitest";
import { stepUsage } from "../extraction/index.js";
import { classifyPages } from "./classification.service.js";

const edge = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("../../lib/anthropic.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/anthropic.js")>()),
  anthropic: { messages: { create: edge.create } },
}));

test("two incomplete classifications fail after one request for the exact page count", async () => {
  edge.create.mockResolvedValue({
    content: [{ type: "tool_use", name: "classify_pages", input: { pages: ["other"] } }],
    usage: { input_tokens: 10, output_tokens: 5 },
  });
  const pages = [{ text: "First page" }, { text: "Second page" }];

  await expect(classifyPages(pages, stepUsage("stub"))).rejects.toThrow(
    "Claude did not classify every page",
  );
  expect(edge.create).toHaveBeenCalledTimes(2);
  const retry = edge.create.mock.calls[1]![0] as { messages: { content: { text: string }[] }[] };
  expect(retry.messages[0]?.content.at(-1)?.text).toBe(
    "This file has 2 pages. Classify each page with the classify_pages tool.\n\n" +
      "Your previous call gave 1 classes. Give exactly 2.",
  );
});
