import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { smoke } from "./smoke.mjs";

vi.mock("node:child_process", () => ({ execFileSync: vi.fn() }));

vi.mock("node:fs", () => ({ appendFileSync: vi.fn() }));

const app = "me.theyashgupta.mediwise.test";
const ws = "ws://127.0.0.1:9134/devtools/page/1";
const resumed = (pkg) => `topResumedActivity=ActivityRecord{abc u0 ${pkg}/.MainActivity t3}`;
let output;
let commands;
let ready;
let evaluate;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("GITHUB_OUTPUT", "step-output");
  appendFileSync.mockClear();
  commands = [];
  output = {
    [`shell pidof ${app}`]: ["123", "123"],
    "forward tcp:0 localabstract:webview_devtools_remote_123": ["9134"],
    "shell dumpsys activity activities": [
      resumed(app),
      "topResumedActivity=null",
      resumed("launcher"),
    ],
    "logcat -b crash -d": ["unrelated"],
    "logcat -d -t 1000": ["diagnostic tail"],
  };
  execFileSync.mockImplementation((bin, args, options) => {
    expect(bin).toBe("adb");
    expect(options.timeout).toBeGreaterThan(0);
    const cmd = args.join(" ");
    commands.push(cmd);
    const lines = output[cmd];
    const line = lines?.length > 1 ? lines.shift() : (lines?.[0] ?? "");
    if (line instanceof Error) throw line;
    return line;
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json([{ type: "page", webSocketDebuggerUrl: ws }])),
  );
  ready = [false, true];
  evaluate = vi.fn();
  vi.stubGlobal(
    "WebSocket",
    class extends EventTarget {
      constructor(url) {
        super();
        expect(url).toBe(ws);
        Promise.resolve().then(() => this.dispatchEvent(new Event("open")));
      }
      send(data) {
        const { id, method, params } = JSON.parse(data);
        evaluate(method, params.expression);
        const value = ready.length > 1 ? ready.shift() : ready[0];
        if (value === undefined) return;
        this.dispatchEvent(
          new MessageEvent("message", {
            data: JSON.stringify({ id, result: { result: { value } } }),
          }),
        );
      }
      close() {}
    },
  );
  vi.spyOn(process.stderr, "write").mockReturnValue(true);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

async function run() {
  const result = smoke("app-debug.apk").then(
    () => "ok",
    (error) => error.message,
  );
  await vi.advanceTimersByTimeAsync(120_000);
  return result;
}

test("the APK renders sign-in before Back and stays alive as the launcher resumes", async () => {
  fetch.mockRejectedValueOnce(new Error("WebView starting"));
  expect(await run()).toBe("ok");
  expect(appendFileSync).not.toHaveBeenCalled();
  expect(commands.slice(0, 4)).toEqual([
    "install app-debug.apk",
    `shell am start -W -n ${app}/me.theyashgupta.mediwise.MainActivity`,
    `shell pidof ${app}`,
    "forward tcp:0 localabstract:webview_devtools_remote_123",
  ]);
  expect(fetch).toHaveBeenCalledWith(
    "http://127.0.0.1:9134/json",
    expect.objectContaining({ signal: expect.any(AbortSignal) }),
  );
  expect(evaluate).toHaveBeenCalledTimes(2);
  expect(evaluate).toHaveBeenCalledWith(
    "Runtime.evaluate",
    expect.stringContaining('[data-testid="auth-submit"]'),
  );
  expect(commands).toContain("shell input keyevent BACK");
  expect(commands.filter((cmd) => cmd === "shell dumpsys activity activities")).toHaveLength(3);
  expect(commands).toContain("logcat -b crash -d");
});

test.each([
  ["the app restarts", `shell pidof ${app}`, ["123", "456"], /pid/i],
  ["the app exits", `shell pidof ${app}`, ["123", ""], /pid/i],
  ["the app stays resumed", "shell dumpsys activity activities", [resumed(app)], /resumed/i],
  [
    "no activity resumes",
    "shell dumpsys activity activities",
    ["mResumedActivity: null"],
    /resumed/i,
  ],
  ["the app crashes", "logcat -b crash -d", [`Process: ${app}, PID: 123`], /crash/i],
])("the smoke fails with diagnostics when %s", async (_, cmd, lines, reason) => {
  output[cmd] = lines;
  expect(await run()).toMatch(reason);
  expect(process.stderr.write).toHaveBeenCalledWith(expect.stringContaining("diagnostic tail"));
});

test.each(["missing", "unresponsive"])(
  "Back is skipped for a %s sign-in control",
  async (state) => {
    ready = state === "missing" ? [false] : [];
    expect(await run()).toMatch(/auth-submit/);
    expect(commands).not.toContain("shell input keyevent BACK");
  },
);

test.each([
  ["changed PID", `shell pidof ${app}`, ["123", "456"]],
  ["missing PID", `shell pidof ${app}`, ["123", Object.assign(new Error("pidof"), { status: 1 })]],
  ["crash log", "logcat -b crash -d", [`Process: ${app}`]],
])("a WebView timeout with a %s blocks retry", async (_, cmd, lines) => {
  ready = [false];
  output[cmd] = lines;
  expect(await run()).toMatch(/auth-submit/);
  expect(appendFileSync).toHaveBeenCalledWith("step-output", "app_failed=true\n");
});

test("a missing launch PID blocks retry", async () => {
  output[`shell pidof ${app}`] = [""];
  expect(await run()).toMatch(/PID/);
  expect(appendFileSync).toHaveBeenCalledWith("step-output", "app_failed=true\n");
});

test("an unreadable crash log preserves the timeout and allows retry with a stable PID", async () => {
  ready = [false];
  output["logcat -b crash -d"] = [new Error("offline")];
  expect(await run()).toMatch(/auth-submit/);
  expect(appendFileSync).not.toHaveBeenCalled();
});
