import { writeFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import { keepPdfPages } from "./pdf-pages.js";
import { pdfPageTexts, renderPdfHeader, renderPdfPage } from "./poppler.js";

const run = vi.hoisted(() => vi.fn());

vi.mock("node:child_process", async () => {
  const { promisify } = await import("node:util");
  return { execFile: Object.assign(vi.fn(), { [promisify.custom]: run }) };
});

const pdf = Buffer.from("%PDF-1.7");
const limit = expect.objectContaining({ timeout: 60_000, killSignal: "SIGKILL" });

beforeEach(() => {
  run.mockReset().mockImplementation(async (command: string, args: string[]) => {
    const out = args.at(-1)!;
    if (command === "pdftoppm") await writeFile(`${out}.jpg`, "image");
    if (command === "pdfunite") await writeFile(out, pdf);
    return { stdout: "scan\f", stderr: "" };
  });
});

test("text extraction kills pdftotext after 60 seconds", async () => {
  expect(await pdfPageTexts(pdf)).toEqual([null]);
  expect(run).toHaveBeenCalledWith("pdftotext", expect.any(Array), limit);
});

test.each(["page", "header"])("rendering a %s kills pdftoppm after 60 seconds", async (part) => {
  const image = part === "page" ? await renderPdfPage(pdf, 0) : await renderPdfHeader(pdf);
  expect(image.toString()).toBe("image");
  expect(run).toHaveBeenCalledWith("pdftoppm", expect.any(Array), limit);
});

test.each(["pdfseparate", "pdfunite"])("trimming a PDF kills %s after 60 seconds", async (tool) => {
  expect(await keepPdfPages(pdf, [0, 2])).toEqual(pdf);
  expect(run).toHaveBeenCalledWith(tool, expect.any(Array), limit);
});
