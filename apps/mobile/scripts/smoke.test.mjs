import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { smoke } from "./smoke.mjs";

vi.mock("node:child_process", () => ({ execFileSync: vi.fn() }));

vi.mock("node:fs", () => ({ appendFileSync: vi.fn() }));

const app = "me.theyashgupta.mediwise.test";
const ws = "ws://127.0.0.1:9134/devtools/page/1";
const resumed = (pkg) => `topResumedActivity=ActivityRecord{abc u0 ${pkg}/.MainActivity t3}`;
const activities = "shell dumpsys activity activities";
const launcher = resumed("Launcher");
const fallback = "ActivityRecord{abc u0 com.android.settings/.FallbackHome t1}";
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
    [activities]: [launcher, resumed(app), "topResumedActivity=null", resumed("launcher")],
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

test("the app starts only after the launcher resumes", async () => {
  output[activities].unshift(
    `topResumedActivity=${fallback}`,
    resumed("com.google.android.googlesdksetup"),
  );
  expect(await run()).toBe("ok");
  expect(commands.slice(0, 5)).toEqual([
    "install app-debug.apk",
    activities,
    activities,
    activities,
    `shell am start -W -n ${app}/me.theyashgupta.mediwise.MainActivity`,
  ]);
});

test("a launcher timeout skips app start and allows a fresh emulator retry", async () => {
  const last = ["topResumedActivity=null", `mResumedActivity: ${fallback}`];
  output[activities] = [
    resumed("com.google.android.googlesdksetup"),
    `task=launcher\n${last.join("\n")}`,
  ];
  expect(await run()).toBe(`No launcher on screen before the app start (${last.join(" ")})`);
  expect(commands.some((cmd) => cmd.startsWith("shell am start"))).toBe(false);
  expect(appendFileSync).not.toHaveBeenCalled();
});

test("the APK renders sign-in before Back and stays alive as the launcher resumes", async () => {
  fetch.mockRejectedValueOnce(new Error("WebView starting"));
  expect(await run()).toBe("ok");
  expect(appendFileSync).not.toHaveBeenCalled();
  expect(commands.slice(0, 5)).toEqual([
    "install app-debug.apk",
    activities,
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
  expect(commands.filter((cmd) => cmd === activities)).toHaveLength(4);
  expect(commands).toContain("logcat -b crash -d");
});

test.each([
  ["the app restarts", `shell pidof ${app}`, ["123", "456"], /pid/i],
  ["the app exits", `shell pidof ${app}`, ["123", ""], /pid/i],
  ["the app stays resumed", activities, [launcher, resumed(app)], /resumed/i],
  ["no activity resumes", activities, [launcher, "mResumedActivity: null"], /resumed/i],
  ["the app crashes", "logcat -b crash -d", [`Process: ${app}, PID: 123`], /crash/i],
])("the smoke fails with diagnostics when %s", async (_, cmd, lines, reason) => {
  output[cmd] = lines;
  const message = await run();
  expect(message).toMatch(reason);
  if (cmd === activities)
    expect(message).toBe(`Back failed to leave another activity resumed (${lines.at(-1)})`);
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
