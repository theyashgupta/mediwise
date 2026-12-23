import { spawnSync, type SpawnSyncOptions } from "node:child_process";

type CommandOptions = Pick<SpawnSyncOptions, "env" | "stdio"> & { encoding?: "utf8" };

/**
 * Runs a command with a 20-second limit and returns its standard output.
 *
 * @remarks
 * Playwright cannot enforce its test timeout while a synchronous child process blocks the worker.
 */
export function runCommand(command: string, args: string[], options: CommandOptions = {}) {
  const result = spawnSync(command, args, {
    ...options,
    timeout: 20_000,
    killSignal: "SIGKILL",
  });
  if (result.error || result.status !== 0) {
    const reason =
      result.error && "code" in result.error
        ? result.error.code
        : (result.signal ?? `exit ${result.status}`);
    const prefix = [command];
    if (command === "pnpm") prefix.push(...args.slice(0, args[2] === "exec" ? 4 : 3));
    if (command === "supabase") prefix.push(...args.slice(0, 1));
    const stderr = result.stderr?.toString().slice(-2000);
    throw new Error(`${prefix.join(" ")} failed (${reason})${stderr ? `\n${stderr}` : ""}`);
  }
  return result.stdout?.toString() ?? "";
}
