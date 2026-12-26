/** @vitest-environment jsdom */
import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { getT } from "@/common/hooks/use-locale";
import { queryClient } from "@/config/query-client";
import { fakeNetwork, resetApp, selfProfile } from "@/test/render-app";
import { useUploadReport } from "./use-upload-report";

afterEach(resetApp);

const id = "00000000-0000-4000-8000-000000000123";
const draft = { id, uploadUrls: ["https://storage.example/report.pdf"] };
const file = new File(["x"], "report.pdf", { type: "application/pdf" });
const input = { profileId: selfProfile.id, files: [file] };
const confirm = `POST /reports/${id}/uploaded`;
const remove = `DELETE /reports/${id}`;

function renderUpload() {
  return renderHook(() => useUploadReport().upload, {
    wrapper: ({ children }) =>
      createElement(QueryClientProvider, { client: queryClient }, children),
  });
}

function network(putStatus: number, handlers: Parameters<typeof fakeNetwork>[0] = {}) {
  vi.stubGlobal(
    "XMLHttpRequest",
    class {
      upload = {};
      status = putStatus;
      onload?: () => void;
      onerror?: () => void;
      abort = vi.fn();
      open = vi.fn();
      setRequestHeader = vi.fn();
      send() {
        if (this.status === 0) this.onerror?.();
        else this.onload?.();
      }
    },
  );
  const requests = fakeNetwork({
    "POST /reports": () => draft,
    [remove]: () => new Response(null, { status: 204 }),
    ...handlers,
  });
  return () => requests.map(({ method, path }) => `${method} ${path}`);
}

test("a failed file upload deletes the draft without confirming it", async () => {
  const requests = network(500);
  const { result } = renderUpload();
  await act(async () => {
    await expect(result.current.mutateAsync(input)).rejects.toThrow(
      getT().reports.upload.errors.notUploaded(file.name),
    );
  });
  expect(requests()).toEqual(["POST /reports", remove]);
});

test("a 409 from confirmation deletes the draft and preserves the error", async () => {
  const title = "Some files did not finish uploading";
  const requests = network(200, {
    [confirm]: () => new Response(JSON.stringify({ title }), { status: 409 }),
  });
  const { result } = renderUpload();
  await act(async () => {
    await expect(result.current.mutateAsync(input)).rejects.toMatchObject({
      status: 409,
      message: title,
    });
  });
  expect(requests()).toEqual(["POST /reports", confirm, remove]);
});

test("the next upload retries a failed offline deletion even after a remount", async () => {
  const first = network(0, {
    [remove]: () => {
      throw new TypeError("Offline");
    },
  });
  const upload = renderUpload();
  await act(async () => {
    await expect(upload.result.current.mutateAsync(input)).rejects.toThrow(
      getT().reports.upload.errors.offline(file.name),
    );
  });
  upload.unmount();

  const nextId = "00000000-0000-4000-8000-000000000124";
  const nextConfirm = `POST /reports/${nextId}/uploaded`;
  const next = network(200, {
    "POST /reports": () => ({ ...draft, id: nextId }),
    [nextConfirm]: () => ({ id: nextId, status: "queued" }),
  });
  const { result } = renderUpload();
  await act(async () => {
    await expect(result.current.mutateAsync(input)).resolves.toBe(nextId);
  });
  expect(first()).toEqual(["POST /reports", remove]);
  expect(next()).toEqual([remove, "POST /reports", nextConfirm]);
});

test("a stalled deletion releases the upload error within ten seconds and retries on the next upload", async () => {
  const first = network(500, {
    [remove]: () => new Promise<Response>(() => {}),
  });
  const { result } = renderUpload();
  vi.useFakeTimers();
  try {
    await act(async () => {
      const outcome = result.current.mutateAsync(input).catch((error: unknown) => error);
      await vi.waitFor(() => expect(first()).toEqual(["POST /reports", remove]));
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await Promise.race([outcome, "still pending"])).toEqual(
        new Error(getT().reports.upload.errors.notUploaded(file.name)),
      );
    });
  } finally {
    vi.useRealTimers();
  }

  const nextId = "00000000-0000-4000-8000-000000000125";
  const nextConfirm = `POST /reports/${nextId}/uploaded`;
  const next = network(200, {
    "POST /reports": () => ({ ...draft, id: nextId }),
    [nextConfirm]: () => ({ id: nextId, status: "queued" }),
  });
  await act(async () => {
    await expect(result.current.mutateAsync(input)).resolves.toBe(nextId);
  });
  expect(next()).toEqual([remove, "POST /reports", nextConfirm]);
});

test("a 403 from confirmation deletes the draft and preserves the error", async () => {
  const title = "Permission denied";
  const requests = network(200, {
    [confirm]: () => new Response(JSON.stringify({ title }), { status: 403 }),
  });
  const { result } = renderUpload();
  await act(async () => {
    await expect(result.current.mutateAsync(input)).rejects.toMatchObject({
      status: 403,
      message: title,
    });
  });
  expect(requests()).toEqual(["POST /reports", confirm, remove]);
});

test("a 500 from confirmation leaves the report in place", async () => {
  const requests = network(200, {
    [confirm]: () => new Response(null, { status: 500 }),
  });
  const { result } = renderUpload();
  await act(async () => {
    await expect(result.current.mutateAsync(input)).rejects.toMatchObject({ status: 500 });
  });
  expect(requests()).toEqual(["POST /reports", confirm]);
});

test("a successful upload returns the report id without deleting the report", async () => {
  const requests = network(200, {
    [confirm]: () => ({ id, status: "queued" }),
  });
  const { result } = renderUpload();
  await act(async () => {
    await expect(result.current.mutateAsync(input)).resolves.toBe(id);
  });
  expect(requests()).toEqual(["POST /reports", confirm]);
});

async function failedPhotoUpload() {
  const files = ["first.jpg", "second.jpg"].map(
    (name) => new File(["photo"], name, { type: "image/jpeg" }),
  );
  const uploads: {
    fail: () => void;
    progress: (loaded: number) => void;
    aborted: () => boolean;
  }[] = [];
  let selected = files;
  fakeNetwork({
    "POST /reports": () => ({
      id,
      uploadUrls: selected.map((photo) => `https://storage.example/${photo.name}`),
    }),
    [remove]: () => new Response(null, { status: 204 }),
  });
  vi.stubGlobal(
    "XMLHttpRequest",
    class {
      upload: { onprogress?: (event: ProgressEvent) => void } = {};
      onerror?: () => void;
      onabort?: () => void;
      open = vi.fn();
      setRequestHeader = vi.fn();
      abort = vi.fn(() => this.onabort?.());
      send() {
        const { onprogress } = this.upload;
        if (!onprogress) throw new Error("Missing upload progress handler");
        uploads.push({
          fail: () => this.onerror?.(),
          progress: (loaded) =>
            onprogress(new ProgressEvent("progress", { lengthComputable: true, loaded, total: 4 })),
          aborted: () => this.abort.mock.calls.length > 0,
        });
      }
    },
  );
  const { result } = renderHook(useUploadReport, {
    wrapper: ({ children }) =>
      createElement(QueryClientProvider, { client: queryClient }, children),
  });
  await act(async () => {
    const attempt = result.current.upload.mutateAsync({ ...input, files });
    await vi.waitFor(() => expect(uploads).toHaveLength(2));
    uploads[0]?.fail();
    await expect(attempt).rejects.toThrow(getT().reports.upload.errors.offline("first.jpg"));
  });
  const second = uploads[1];
  if (!second) throw new Error("Missing second upload");

  async function retry(count: number) {
    selected = files.slice(0, count);
    await act(async () => {
      if (count < files.length) result.current.upload.reset();
      result.current.upload.mutate({ ...input, files: selected });
      await vi.waitFor(() => expect(uploads).toHaveLength(2 + count));
      uploads[2]?.progress(1);
      uploads[3]?.progress(2);
    });
  }

  return { result, second, retry };
}

test("late progress from a removed photo does not crash a one-photo retry", async () => {
  const { result, second, retry } = await failedPhotoUpload();
  await retry(1);
  expect(result.current.progress).toEqual([0.25]);
  act(() => second.progress(3));
  expect(result.current.progress).toEqual([0.25]);
});

test("late progress from a failed attempt leaves both retry fractions unchanged", async () => {
  const { result, second, retry } = await failedPhotoUpload();
  await retry(2);
  expect(result.current.progress).toEqual([0.25, 0.5]);
  act(() => second.progress(3));
  expect(result.current.progress).toEqual([0.25, 0.5]);
});

test("a failed photo upload aborts the other open upload", async () => {
  const { second } = await failedPhotoUpload();
  expect(second.aborted()).toBe(true);
});
