import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runPdfTool } from "./poppler.js";

export async function keepPdfPages(data: Buffer, pageIndexes: number[]) {
  const dir = await mkdtemp(join(tmpdir(), "mediwise-pages-"));
  try {
    const input = join(dir, "in.pdf");
    await writeFile(input, data);
    await runPdfTool("pdfseparate", [input, join(dir, "page-%d.pdf")]);
    const output = join(dir, "out.pdf");
    const pages = pageIndexes.map((index) => join(dir, `page-${index + 1}.pdf`));
    if (pages.length === 1) return await readFile(pages[0] ?? "");
    await runPdfTool("pdfunite", [...pages, output]);
    return await readFile(output);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
