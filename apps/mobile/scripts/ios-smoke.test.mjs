import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { smoke } from "./ios-smoke.mjs";

vi.mock("node:child_process", () => ({ execFileSync: vi.fn() }));

const phone = { name: "iPhone 17", udid: "phone", isAvailable: true, state: "Shutdown" };
let devices;
let frames;
let commands;
let stderr;

beforeEach(() => {
  vi.useFakeTimers();
  stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  devices = [{ name: "iPad" }, { ...phone, isAvailable: false, udid: "offline" }, phone];
  commands = [];
  frames = ["Sign in", "Password", "Sign in\nForgot your password?", "Sign in\nEmail\nPassword"];
  execFileSync.mockClear();
  execFileSync.mockImplementation((bin, args, options) => {
    expect(options.timeout).toBeGreaterThan(0);
    commands.push([bin, ...args].join(" "));
    if (bin !== "xcrun") return frames.length > 1 ? frames.shift() : frames[0];
    if (args[1] === "list") return JSON.stringify({ devices: { ios: devices } });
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
  devices = [{ ...phone, state: "Booted" }];
  frames = ["Sign in\nContinue with Google\nPassword"];
  const start = Date.now();
  const result = expect(smoke("App.app")).rejects.toThrow(/sign-in/i);
  await vi.runAllTimersAsync();
  await result;
  expect(Date.now() - start).toBe(180_000);
  expect(commands).not.toContain("xcrun simctl boot phone");
  expect(stderr.mock.calls.flat().join("")).toContain(frames[0]);
  expect(stderr.mock.calls.flat().join("")).toContain("app diagnostics");
});

test("an iPad cannot replace a missing iPhone", async () => {
  devices = [{ name: "iPad", isAvailable: true }];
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
    expect(read).toEqual([binary, ["ios-smoke.png"], expect.objectContaining({ timeout: 60_000 })]);
  }
});
