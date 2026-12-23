import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { smoke } from "./ios-smoke.mjs";

vi.mock("node:child_process", () => ({ execFileSync: vi.fn() }));

const phone = { name: "iPhone 17", udid: "phone", isAvailable: true, state: "Shutdown" };
const ios27 = "com.apple.CoreSimulator.SimRuntime.iOS-27-0";
let devices;
let frames;
let commands;
let stderr;

beforeEach(() => {
  vi.useFakeTimers();
  stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  devices = {
    [ios27]: [{ name: "iPad" }, { ...phone, isAvailable: false, udid: "offline" }, phone],
  };
  commands = [];
  frames = ["Sign in", "Password", "Sign in\nForgot your password?", "Sign in\nEmail\nPassword"];
  execFileSync.mockClear();
  execFileSync.mockImplementation((bin, args, options) => {
    expect(options.timeout).toBeGreaterThan(0);
    commands.push([bin, ...args].join(" "));
    if (bin !== "xcrun") return frames.length > 1 ? frames.shift() : frames[0];
    if (args[1] === "list") return JSON.stringify({ devices });
    if (args[1] === "spawn") return "app diagnostics";
    return "";
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test("the simulator waits for both sign-in labels in the same screenshot", async () => {
  const result = smoke("App.app");
  await vi.runAllTimersAsync();
  await result;
  expect(commands.filter((cmd) => cmd.startsWith("xcrun simctl ")).slice(0, 5)).toEqual([
    "xcrun simctl list devices available -j",
    "xcrun simctl boot phone",
    "xcrun simctl bootstatus phone -b",
    "xcrun simctl install phone App.app",
    "xcrun simctl launch phone me.theyashgupta.mediwise",
  ]);
  expect(
    commands.filter((cmd) => cmd === "xcrun simctl io phone screenshot ios-smoke.png"),
  ).toHaveLength(4);
});

test("Google on a booted iPhone fails with the recognized text and app logs", async () => {
  devices[ios27] = [{ ...phone, state: "Booted" }];
  frames = ["Sign in\nContinue with Google\nPassword"];
  const start = Date.now();
  const result = expect(smoke("App.app")).rejects.toThrow(/sign-in/i);
  await vi.runAllTimersAsync();
  await result;
  expect(Date.now() - start).toBe(600_000);
  expect(commands).not.toContain("xcrun simctl boot phone");
  expect(stderr.mock.calls.flat().join("")).toContain(frames[0]);
  expect(stderr.mock.calls.flat().join("")).toContain("app diagnostics");
});

test("an iPad cannot replace a missing iPhone", async () => {
  devices[ios27] = [{ name: "iPad", isAvailable: true }];
  await expect(smoke("App.app")).rejects.toThrow(/iPhone/);
});

test("a failed launch saves the simulator screen and preserves the launch error", async () => {
  const run = execFileSync.getMockImplementation();
  execFileSync.mockImplementation((bin, args, options) => {
    if (args[1] === "launch") throw new Error("Launch failed");
    return run(bin, args, options);
  });
  await expect(smoke("App.app")).rejects.toThrow("Launch failed");
  expect(commands).toContain("xcrun simctl io phone screenshot ios-smoke.png");
  expect(stderr.mock.calls.flat().join("")).toContain("Sign in");
  expect(commands).toContainEqual(expect.stringContaining("log show --last 30m "));
});

test("one compilation before boot supplies the reader for every screenshot", async () => {
  const result = smoke("App.app");
  await vi.runAllTimersAsync();
  await result;
  const calls = execFileSync.mock.calls;
  const builds = calls.filter(([bin, args]) => bin === "xcrun" && args[0] === "swiftc");
  expect(builds).toHaveLength(1);
  const [, args, options] = builds[0];
  expect(options.timeout).toBe(300_000);
  expect(args).toContainEqual(expect.stringMatching(/\/recognize-text\.swift$/));
  expect(args).toContain("-o");
  const binary = args[args.indexOf("-o") + 1];
  expect(binary.startsWith(join(tmpdir(), "/"))).toBe(true);
  expect(calls.indexOf(builds[0])).toBeLessThan(commands.indexOf("xcrun simctl boot phone"));
  const reads = calls.filter(([bin]) => bin !== "xcrun");
  expect(reads).toHaveLength(4);
  for (const read of reads) {
    expect(read).toEqual([
      binary,
      ["ios-smoke.png"],
      expect.objectContaining({ timeout: 300_000 }),
    ]);
  }
});

test("simctl allows five minutes per command and ten minutes for bootstatus", async () => {
  frames = ["Sign in\nPassword"];
  await smoke("App.app");
  for (const [, args, options] of execFileSync.mock.calls) {
    if (args[0] === "simctl") {
      expect(options.timeout).toBe(args[1] === "bootstatus" ? 600_000 : 300_000);
    }
  }
});

const duo = { ...phone, name: "iPhone Duo", udid: "duo" };

test.each([
  [[duo, { ...phone, name: "iPhone 17 Pro", udid: "pro" }, phone], "phone"],
  [[duo], "duo"],
])(
  "the simulator prefers a numbered iPhone and falls back to any iPhone (%#)",
  async (available, id) => {
    devices[ios27] = available;
    frames = ["Sign in\nPassword"];
    await smoke("App.app");
    expect(commands).toContain(`xcrun simctl boot ${id}`);
  },
);

test.each(["screenshot", "reader"])("polling recovers from a temporary %s error", async (step) => {
  const run = execFileSync.getMockImplementation();
  let failed = false;
  execFileSync.mockImplementation((bin, args, options) => {
    if (!failed && (step === "screenshot" ? args[1] === "io" : bin !== "xcrun")) {
      failed = true;
      throw new Error("Temporary failure");
    }
    return run(bin, args, options);
  });
  const result = expect(smoke("App.app")).resolves.toBeUndefined();
  await vi.runAllTimersAsync();
  await result;
  expect(failed).toBe(true);
});

test("the newest iOS runtime wins by numeric version and keeps device order", async () => {
  devices = {
    "com.apple.CoreSimulator.SimRuntime.iOS-26-9": [{ ...phone, udid: "old" }],
    "com.apple.CoreSimulator.SimRuntime.iOS-27-2": [{ ...phone, udid: "minor" }],
    "com.apple.CoreSimulator.SimRuntime.iOS-27-10": [phone, { ...phone, udid: "second" }],
    [ios27]: [{ ...phone, udid: "base" }],
  };
  frames = ["Sign in\nPassword"];
  await smoke("App.app");
  expect(commands).toContain("xcrun simctl boot phone");
});

test("a non-iOS runtime cannot supply an iPhone", async () => {
  devices = { "com.apple.CoreSimulator.SimRuntime.watchOS-27-0": [phone] };
  frames = ["Sign in\nPassword"];
  await expect(smoke("App.app")).rejects.toThrow(/iPhone/);
});

test.each([
  [phone, "phone"],
  [{ ...duo, udid: "older-duo" }, "duo"],
])(
  "the newest fallback is used only if no iOS runtime has a numbered iPhone (%#)",
  async (older, id) => {
    devices = {
      "com.apple.CoreSimulator.SimRuntime.iOS-26-5": [older],
      [ios27]: [{ ...phone, isAvailable: false }, duo],
    };
    frames = ["Sign in\nPassword"];
    await smoke("App.app");
    expect(commands).toContain(`xcrun simctl boot ${id}`);
  },
);
