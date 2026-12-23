import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { auth } from "../../web/src/config/messages/en/auth.ts";

const screenshot = "ios-smoke.png";
const readerSource = fileURLToPath(new URL("./recognize-text.swift", import.meta.url));

function run(binary, args, timeout = 300_000) {
  return execFileSync(binary, args, {
    encoding: "utf8",
    timeout,
    killSignal: "SIGKILL",
    maxBuffer: 8 * 1024 * 1024,
  }).trim();
}

function simctl(...args) {
  return run("xcrun", ["simctl", ...args], args[0] === "bootstatus" ? 600_000 : 300_000);
}

function signInVisible(text) {
  const lines = text
    .toLowerCase()
    .split("\n")
    .map((line) => line.trim());
  return (
    lines.includes(auth.login.title.toLowerCase()) &&
    lines.some(
      (line) =>
        line === auth.fields.password.toLowerCase() ||
        line.startsWith(auth.fields.password.toLowerCase() + " "),
    ) &&
    !lines.join(" ").replace(/\s+/g, " ").includes(auth.google.continue.toLowerCase())
  );
}

export async function smoke(appPath) {
  if (!appPath) throw new Error("Specify the simulator .app path.");
  const { devices } = JSON.parse(simctl("list", "devices", "available", "-j"));
  const phones = Object.keys(devices)
    .filter((runtime) => /^com\.apple\.CoreSimulator\.SimRuntime\.iOS-\d+(-\d+)*$/.test(runtime))
    .sort((a, b) => b.localeCompare(a, "en", { numeric: true }))
    .flatMap((runtime) => devices[runtime])
    .filter((device) => device.isAvailable && device.name.startsWith("iPhone"));
  const phone = phones.find((device) => /^iPhone \d+$/.test(device.name)) ?? phones[0];
  if (!phone) throw new Error("No iPhone simulator is available.");

  const directory = mkdtempSync(join(tmpdir(), "mediwise-ios-"));
  try {
    const reader = join(directory, "recognize-text");
    run("xcrun", ["swiftc", readerSource, "-o", reader]);
    await checkSignIn(phone, appPath, reader);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

async function checkSignIn(phone, appPath, reader) {
  const id = phone.udid;
  let text;
  function readScreen() {
    simctl("io", id, "screenshot", screenshot);
    return run(reader, [screenshot]);
  }

  try {
    if (phone.state !== "Booted") simctl("boot", id);
    simctl("bootstatus", id, "-b");
    simctl("install", id, appPath);
    simctl("launch", id, "me.theyashgupta.mediwise");

    const deadline = Date.now() + 600_000;
    do {
      try {
        text = readScreen();
        if (signInVisible(text)) return;
      } catch (screenError) {
        text ??= "";
        process.stderr.write(`Cannot read the screen: ${screenError.message}\n`);
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    } while (Date.now() < deadline);
    throw new Error("Timed out waiting for the sign-in page without Google.");
  } catch (error) {
    try {
      text ??= readScreen();
    } catch (screenError) {
      text = `Cannot read the screen: ${screenError.message}`;
    }
    process.stderr.write(`Recognized text:\n${text}\n`);
    try {
      const log = simctl(
        "spawn",
        id,
        "log",
        "show",
        "--last",
        "30m",
        "--style",
        "compact",
        "--predicate",
        'process == "App"',
      );
      process.stderr.write(`App log tail:\n${log.split("\n").slice(-100).join("\n")}\n`);
    } catch (logError) {
      process.stderr.write(`Cannot read the app log: ${logError.message}\n`);
    }
    throw error;
  }
}

if (import.meta.main) {
  try {
    await smoke(process.argv[2]);
    process.stdout.write("The sign-in page appeared without Google.\n");
  } catch (error) {
    process.stderr.write(`iOS smoke failed: ${error.message}\n`);
    process.exitCode = 1;
  }
}
