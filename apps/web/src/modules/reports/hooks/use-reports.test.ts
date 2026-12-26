/** @vitest-environment jsdom */
import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, expect, test } from "vitest";
import { queryClient } from "@/config/query-client";
import { fakeNetwork, resetApp, selfProfile } from "@/test/render-app";
import { useAllReports } from "./use-reports";

afterEach(resetApp);

test("a report finishing on page two invalidates cached trends on refetch", async () => {
  const first = { id: "00000000-0000-4000-8000-000000000123", status: "done" };
  const second = { id: "00000000-0000-4000-8000-000000000124", status: "processing" };
  const nextCursor = "older-reports";
  fakeNetwork({
    "GET /reports": ({ path }) =>
      new URL(path, window.location.origin).searchParams.get("cursor") === nextCursor
        ? { items: [second], nextCursor: null }
        : { items: [first], nextCursor },
  });
  queryClient.setQueryData(["trends"], []);
  const { result } = renderHook(() => useAllReports(selfProfile.id), {
    wrapper: ({ children }) =>
      createElement(QueryClientProvider, { client: queryClient }, children),
  });
  await waitFor(() => expect(result.current.data).toEqual([first, second]));
  await act(async () => {
    await result.current.refetch();
  });
  expect(queryClient.getQueryState(["trends"])?.isInvalidated).toBe(false);

  second.status = "done";
  await act(async () => {
    await result.current.refetch();
  });
  await waitFor(() => expect(result.current.data?.[1]?.status).toBe("done"));
  expect(queryClient.getQueryState(["trends"])?.isInvalidated).toBe(true);
});

test("a failed second page on refetch keeps the complete list without a load error", async () => {
  const first = { id: "00000000-0000-4000-8000-000000000123", status: "done" };
  const second = { id: "00000000-0000-4000-8000-000000000124", status: "done" };
  let refetching = false;
  fakeNetwork({
    "GET /reports": ({ path }) => {
      if (!new URL(path, window.location.origin).searchParams.has("cursor")) {
        return { items: [first], nextCursor: "older-reports" };
      }
      return refetching
        ? new Response(null, { status: 500 })
        : { items: [second], nextCursor: null };
    },
  });
  const { result, rerender } = renderHook(() => useAllReports(selfProfile.id), {
    wrapper: ({ children }) =>
      createElement(QueryClientProvider, { client: queryClient }, children),
  });
  await waitFor(() => expect(result.current.data).toEqual([first, second]));

  refetching = true;
  await act(async () => {
    await result.current.refetch();
  });
  rerender();
  expect(result.current.data).toEqual([first, second]);
  expect(result.current.failed).toBe(false);
});

test("a retry loads both reports when page two fails once", async () => {
  const first = { id: "00000000-0000-4000-8000-000000000123", status: "done" };
  const second = { id: "00000000-0000-4000-8000-000000000124", status: "done" };
  let failedOnce = false;
  fakeNetwork({
    "GET /reports": ({ path }) => {
      if (!new URL(path, window.location.origin).searchParams.has("cursor")) {
        return { items: [first], nextCursor: "older-reports" };
      }
      if (!failedOnce) {
        failedOnce = true;
        return new Response(null, { status: 500 });
      }
      return { items: [second], nextCursor: null };
    },
  });
  const defaults = queryClient.getDefaultOptions();
  queryClient.setDefaultOptions({
    ...defaults,
    queries: { ...defaults.queries, retry: 1, retryDelay: 0 },
  });
  try {
    const { result } = renderHook(() => useAllReports(selfProfile.id), {
      wrapper: ({ children }) =>
        createElement(QueryClientProvider, { client: queryClient }, children),
    });
    await waitFor(() => expect(result.current.data).toEqual([first, second]));
    expect(result.current.failed).toBe(false);
  } finally {
    queryClient.setDefaultOptions(defaults);
  }
});

test("invalidating reports requests page two again and keeps the newer answer", async () => {
  const first = { id: "00000000-0000-4000-8000-000000000123", status: "done" };
  const older = { id: "00000000-0000-4000-8000-000000000124", status: "done", title: "Old" };
  const updated = { ...older, title: "Updated" };
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let pageTwoRequests = 0;
  fakeNetwork({
    "GET /reports": async ({ path }) => {
      if (!new URL(path, window.location.origin).searchParams.has("cursor")) {
        return { items: [first], nextCursor: "older-reports" };
      }
      pageTwoRequests += 1;
      if (pageTwoRequests === 1) return new Response(null, { status: 500 });
      if (pageTwoRequests === 2) {
        await held;
        return { items: [older], nextCursor: null };
      }
      return { items: [updated], nextCursor: null };
    },
  });
  const { result, rerender } = renderHook(() => useAllReports(selfProfile.id), {
    wrapper: ({ children }) =>
      createElement(QueryClientProvider, { client: queryClient }, children),
  });
  await waitFor(() => expect(result.current.data).toEqual([first]));

  const retry = result.current.refetch();
  await waitFor(() => expect(pageTwoRequests).toBe(2));
  const refresh = queryClient.invalidateQueries({ queryKey: ["reports"] });
  try {
    await waitFor(() => expect(pageTwoRequests).toBe(3));
    await waitFor(() => expect(result.current.data).toEqual([first, updated]));
  } finally {
    await act(async () => {
      release();
      await Promise.all([retry, refresh]);
    });
  }
  rerender();
  expect(result.current.data).toEqual([first, updated]);
  expect(result.current.failed).toBe(false);
});
