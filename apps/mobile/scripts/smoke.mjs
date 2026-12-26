import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";

const app = "me.theyashgupta.mediwise.test";

function adb(...args) {
  return execFileSync("adb", args, {
    encoding: "utf8",
    timeout: args[0] === "install" ? 90_000 : 15_000,
    killSignal: "SIGKILL",
    maxBuffer: 8 * 1024 * 1024,
  }).trim();
}

function pid() {
  let value;
  try {
    value = adb("shell", "pidof", app);
  } catch (error) {
    if (error.status === 1 && !error.stderr?.trim()) return "";
    throw error;
  }
  if (!value) return "";
  if (!/^\d+$/.test(value)) throw new Error(`Expected one PID for ${app}, got "${value}"`);
  return value;
}

async function until(check, timeout, message) {
  const deadline = Date.now() + timeout;
  let detail;
  do {
    try {
      if (await check()) return;
      detail = "";
    } catch (error) {
      detail = ` (${error.message})`;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  } while (Date.now() < deadline);
  throw new Error(message + detail);
}

async function hasSubmit(port) {
  const response = await fetch(`http://127.0.0.1:${port}/json`, {
    signal: AbortSignal.timeout(3000),
  });
  if (!response.ok) throw new Error(`DevTools returned HTTP ${response.status}`);
  const pages = await response.json();
  const page = pages.find((target) => target.type === "page" && target.webSocketDebuggerUrl);
  if (!page) throw new Error("No WebView page found");

  const socket = new WebSocket(page.webSocketDebuggerUrl);
  let timer;
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error("DevTools timed out")), 3000);
      socket.addEventListener("open", () => {
        socket.send(
          JSON.stringify({
            id: 1,
            method: "Runtime.evaluate",
            params: {
              expression: `document.querySelector('[data-testid="auth-submit"]') !== null`,
            },
          }),
        );
      });
      socket.addEventListener("message", ({ data }) => {
        try {
          const reply = JSON.parse(data);
          if (reply.id !== 1) return;
          if (reply.error) reject(new Error(reply.error.message));
          else resolve(reply.result?.result?.value === true);
        } catch (error) {
          reject(error);
        }
      });
      socket.addEventListener("error", () => reject(new Error("DevTools connection failed")));
      socket.addEventListener("close", () => reject(new Error("DevTools closed")));
    });
  } finally {
    clearTimeout(timer);
    socket.close();
  }
}

function resumedLines() {
  return adb("shell", "dumpsys", "activity", "activities")
    .split("\n")
    .filter((line) => /\b(?:topResumedActivity|mResumedActivity)[:=]/.test(line));
}

/** Android reports boot completed before the launcher is up, and with no home behind the app Back cannot background it. */
function launcherResumed() {
  const resumed = resumedLines();
  if (resumed.some((line) => /launcher/i.test(line))) return true;
  throw new Error(resumed.join(" "));
}

function backgrounded() {
  const resumed = resumedLines();
  if (
    resumed.some((line) => line.includes("/")) &&
    resumed.every((line) => !line.includes(app + "/"))
  )
    return true;
  throw new Error(resumed.join(" "));
}

export async function smoke(apk) {
  let original, current, crashed;
  try {
    if (!apk) throw new Error("Usage: node apps/mobile/scripts/smoke.mjs <apk>");
    adb("install", apk);
    await until(launcherResumed, 120_000, "No launcher on screen before the app start");
    adb("shell", "am", "start", "-W", "-n", `${app}/me.theyashgupta.mediwise.MainActivity`);
    original = pid();
    if (!original) throw new Error(`No PID for ${app}`);
    const port = adb("forward", "tcp:0", `localabstract:webview_devtools_remote_${original}`);
    await until(() => hasSubmit(port), 60_000, "Timed out waiting for auth-submit in the WebView");
    adb("shell", "input", "keyevent", "BACK");
    await until(backgrounded, 10_000, "Back failed to leave another activity resumed");
    current = pid();
    if (current !== original) throw new Error(`Back changed the app PID from ${original}`);
    crashed = adb("logcat", "-b", "crash", "-d").includes(app);
    if (crashed) throw new Error(`Crash log contains ${app}`);
  } catch (error) {
    if (process.env.GITHUB_OUTPUT) {
      try {
        if (original) current ??= pid();
      } catch (pidError) {
        process.stderr.write(`Cannot read PID: ${pidError.message}\n`);
      }
      try {
        crashed ??= adb("logcat", "-b", "crash", "-d").includes(app);
      } catch (logError) {
        process.stderr.write(`Cannot read crash log: ${logError.message}\n`);
      }
      if (crashed || original === "" || (current !== undefined && current !== original))
        appendFileSync(process.env.GITHUB_OUTPUT, "app_failed=true\n");
    }
    try {
      process.stderr.write(`Logcat tail:\n${adb("logcat", "-d", "-t", "1000")}\n`);
    } catch (logError) {
      process.stderr.write(`Cannot read logcat: ${logError.message}\n`);
    }
    throw error;
  }
}

if (import.meta.main) {
  try {
    await smoke(process.argv[2]);
    process.stdout.write("Sign-in rendered and Back kept MediWise alive in the background.\n");
  } catch (error) {
    process.stderr.write(`Android smoke failed: ${error.message}\n`);
    process.exitCode = 1;
  }
}
