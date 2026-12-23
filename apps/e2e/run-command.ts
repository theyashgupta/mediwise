import { spawnSync, type SpawnSyncOptions } from "node:child_process";

type CommandOptions = Pick<SpawnSyncOptions, "env" | "stdio"> & { encoding?: "utf8" };

/** Playwright cannot interrupt a blocked worker, and child errors can include secrets from stderr. */
export function runCommand(command: string, args: string[], options: CommandOptions) {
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
    throw new Error(`${command} failed (${reason})`);
  }
  return result.stdout?.toString() ?? "";
}
