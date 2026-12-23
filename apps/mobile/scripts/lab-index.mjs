import { readFileSync, renameSync, writeFileSync } from "node:fs";

export function record(path, commit, platform, name, status, durationMs) {
  const result = platform ? JSON.parse(readFileSync(path, "utf8")) : { commit, flows: [] };
  if (platform) result.flows.push({ platform, name, status, durationMs: Number(durationMs) });
  writeFileSync(path + ".tmp", JSON.stringify(result, null, 2) + "\n");
  renameSync(path + ".tmp", path);
}
if (import.meta.main) record(...process.argv.slice(2));
