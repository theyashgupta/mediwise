/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { createElement } from "react";
import { expect, test } from "vitest";
import { usePhotoFlags } from "./use-photo-flags";
import { fileErrors, toReportFile, useSelectedFiles } from "./use-selected-files";

const mb = 1024 * 1024;
const file = (name: string, type: string, size = mb) =>
  new File([new Uint8Array(size)], name, { type });

test("a HEIC photo with an empty browser type is sent as image/heic", () => {
  expect(toReportFile(file("IMG_1.HEIC", "")).mime).toBe("image/heic");
});

test("PDFs and photos in one upload have no errors", () => {
  expect(fileErrors([file("a.pdf", "application/pdf")])).toEqual([]);
  expect(
    fileErrors([
      file("a.pdf", "application/pdf"),
      file("b.pdf", "application/pdf"),
      file("c.jpg", "image/jpeg"),
    ]),
  ).toEqual([]);
});

test("too many files, a large file and a wrong type each get one message", () => {
  expect(fileErrors(Array.from({ length: 21 }, () => file("a.jpg", "image/jpeg", 10)))).toEqual([
    "Upload up to 20 files",
  ]);
  expect(fileErrors([file("big.pdf", "application/pdf", 30 * mb)])).toEqual([
    "big.pdf is larger than 25 MB",
  ]);
  expect(fileErrors([file("a.gif", "image/gif"), file("b.gif", "image/gif")])).toEqual([
    "Upload a PDF or photos in JPEG, PNG, HEIC or WebP",
  ]);
});

test("a shared photo keeps one modification time across photo flag renders", async () => {
  const bytes = new Uint8Array([255, 216, 0, 128, 255, 217]);
  const photo = new File([bytes], "sample.jpg", { type: "image/jpeg" });
  let reads = 0;
  Object.defineProperty(photo, "lastModified", { get: () => ++reads });

  const client = new QueryClient();
  let renders = 0;
  const { result, rerender, unmount } = renderHook(
    () => {
      if (++renders > 10) throw new Error("Photo flags did not settle after 10 renders");
      const selected = useSelectedFiles();
      usePhotoFlags(selected.files);
      return selected;
    },
    { wrapper: ({ children }) => createElement(QueryClientProvider, { client }, children) },
  );

  await act(async () => result.current.add([photo]));
  const [stored] = result.current.files;
  if (!stored) throw new Error("Missing shared photo");
  const modified = stored.lastModified;
  rerender();
  expect(result.current.files[0]?.lastModified).toBe(modified);
  expect(reads).toBe(1);
  expect(stored.name).toBe(photo.name);
  expect(stored.type).toBe(photo.type);
  expect(stored.size).toBe(photo.size);
  expect(new Uint8Array(await stored.arrayBuffer())).toEqual(bytes);
  expect(renders).toBeLessThanOrEqual(10);
  unmount();
  client.clear();
});
