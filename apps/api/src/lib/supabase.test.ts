import { createClient } from "@supabase/supabase-js";
import { once } from "node:events";
import { createServer } from "node:http";
import { expect, onTestFinished, test, vi } from "vitest";
import "./supabase.js";

vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn() }));

const clientFetch = vi.mocked(createClient).mock.calls[0]![2]?.global?.fetch ?? fetch;

async function stalledServer(sendHeaders: boolean) {
  const server = createServer((_, response) => {
    if (sendHeaders) response.write("partial");
    const timer = setTimeout(() => response.end("done"), 500);
    response.on("close", () => clearTimeout(timer));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  onTestFinished(() => {
    server.close();
    server.closeAllConnections();
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing server port");
  return `http://127.0.0.1:${address.port}`;
}

function shortenTimeout() {
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  const limit = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => timeout(100));
  onTestFinished(() => limit.mockRestore());
  return limit;
}

test.each([
  ["GET", "object/report"],
  ["POST", "object/report"],
  ["DELETE", "object/reports"],
  ["POST", "object/list/reports"],
  ["POST", "object/sign/report"],
])("storage %s %s aborts after 120 seconds if headers stall", async (method, path) => {
  const origin = await stalledServer(false);
  const limit = shortenTimeout();
  const signal = new AbortController().signal;
  const request = clientFetch(origin + "/storage/v1/" + path, { method, signal });

  await expect(request).rejects.toMatchObject({ name: "TimeoutError" });
  expect(limit).toHaveBeenCalledWith(120_000);
});

test("storage aborts after 120 seconds if the response body stalls", async () => {
  const origin = await stalledServer(true);
  const limit = shortenTimeout();
  const response = await clientFetch(origin + "/storage/v1/object/report");

  await expect(response.text()).rejects.toMatchObject({
    name: expect.stringMatching(/^(Abort|Timeout)Error$/),
  });
  expect(limit).toHaveBeenCalledWith(120_000);
});

test("storage honors cancellation by the caller", async () => {
  const origin = await stalledServer(false);
  const reason = new Error("Cancelled");
  const signal = AbortSignal.abort(reason);

  await expect(clientFetch(origin + "/storage/v1/object/list", { signal })).rejects.toBe(reason);
});

test("auth requests have no storage time limit", async () => {
  const origin = await stalledServer(false);
  const limit = shortenTimeout();
  const response = await clientFetch(origin + "/auth/v1/user");

  await expect(response.text()).resolves.toBe("done");
  expect(limit).not.toHaveBeenCalled();
});
