import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const execute = promisify(execFile);
const minPageChars = 100;
const minRepeatPages = 3;
const minRepeatChars = 30;

export function runPdfTool(tool: string, args: string[], options?: { maxBuffer: number }) {
  return execute(tool, args, { ...options, timeout: 60_000, killSignal: "SIGKILL" });
}

async function withPdf<T>(data: Buffer, read: (path: string, dir: string) => Promise<T>) {
  const dir = await mkdtemp(join(tmpdir(), "mediwise-pdf-"));
  try {
    const path = join(dir, "in.pdf");
    await writeFile(path, data);
    return await read(path, dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Under 100 characters signals a scan needing an image (null), distinct from extraction failure (undefined). */
export async function pdfPageTexts(data: Buffer): Promise<(string | null)[] | undefined> {
  try {
    const { stdout } = await withPdf(data, (path) =>
      runPdfTool("pdftotext", ["-layout", "-enc", "UTF-8", path, "-"], {
        maxBuffer: 64 * 1024 * 1024,
      }),
    );
    return stdout
      .split("\f")
      .slice(0, -1)
      .map((page) => (page.replace(/\s/g, "").length >= minPageChars ? page : null));
  } catch {
    return undefined;
  }
}

/** Renders one zero-based PDF page as a JPEG at most 1568 pixels on the long side, the largest size Claude reads without scaling. */
export async function renderPdfPage(data: Buffer, pageIndex: number) {
  return withPdf(data, async (path, dir) => {
    const page = String(pageIndex + 1);
    const out = join(dir, "page");
    await runPdfTool("pdftoppm", [
      "-jpeg",
      "-scale-to",
      "1568",
      "-f",
      page,
      "-l",
      page,
      "-singlefile",
      path,
      out,
    ]);
    return readFile(`${out}.jpg`);
  });
}

/** The 800 × 200 header crop exposes logo letterheads missing from the text layer. */
export async function renderPdfHeader(data: Buffer) {
  return withPdf(data, async (path, dir) => {
    const out = join(dir, "header");
    await runPdfTool("pdftoppm", [
      "-jpeg",
      "-scale-to-x",
      "800",
      "-scale-to-y",
      "-1",
      "-W",
      "800",
      "-H",
      "200",
      "-f",
      "1",
      "-l",
      "1",
      "-singlefile",
      path,
      out,
    ]);
    return readFile(`${out}.jpg`);
  });
}

/**
 * Repeated headers and footers consumed most tokens on a 25-page report.
 *
 * @remarks
 * Keep column spacing so ranges cannot fill empty unit columns. Repeated short headings distinguish urine
 * protein from other protein tests.
 */
export function compactPageTexts(pages: string[]): string[] {
  const lines = pages.map((page) =>
    page
      .split("\n")
      .map((line) => line.trimEnd())
      .filter(Boolean),
  );
  const pageCount = new Map<string, number>();
  for (const page of lines) {
    for (const line of new Set(page.map((l) => l.trim()))) {
      pageCount.set(line, (pageCount.get(line) ?? 0) + 1);
    }
  }
  const seen = new Set<string>();
  return lines.map((page) =>
    page
      .filter((line) => {
        const key = line.trim();
        if (key.length < minRepeatChars || (pageCount.get(key) ?? 0) < minRepeatPages) return true;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .join("\n"),
  );
}
