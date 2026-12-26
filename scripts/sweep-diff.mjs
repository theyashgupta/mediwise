import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

const e2e = createRequire(new URL("../apps/e2e/package.json", import.meta.url));
const test = createRequire(e2e.resolve("@playwright/test"));
const playwright = createRequire(test.resolve("playwright"));
const { jpegjs, PNG } = playwright("playwright-core/lib/utilsBundle");
const directory = resolve(
  import.meta.dirname,
  "..",
  process.argv[2] ?? process.env.SWEEP_OUT ?? "docs/design/pages",
);
const files = new Set(readdirSync(directory));
const suffixes = new Set(
  [...files]
    .filter((file) => /^(before|after)-.*\.(?:jpe?g|png)$/i.test(file))
    .map((file) => file.slice(file.indexOf("-") + 1)),
);
if (!suffixes.size) throw new Error("No matching before-* and after-* images in " + directory);

function decode(file) {
  const bytes = readFileSync(join(directory, file));
  return /\.png$/i.test(file) ? PNG.sync.read(bytes) : jpegjs.decode(bytes);
}
for (const suffix of suffixes) {
  const pair = ["before-" + suffix, "after-" + suffix];
  const missing = pair.find((file) => !files.has(file));
  if (missing) {
    console.error("Missing", missing);
    process.exitCode = 1;
    continue;
  }
  const [a, b] = pair.map(decode);
  if (a.width !== b.width || a.height !== b.height || !a.data.equals(b.data)) {
    console.log(...pair);
    process.exitCode = 1;
  }
}
