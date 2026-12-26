/** @vitest-environment jsdom */
import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, expect, test } from "vitest";
import { queryClient } from "@/config/query-client";
import { useMe } from "@/modules/me";
import { fakeNetwork, me, resetApp } from "@/test/render-app";
import { useDeleteReport } from "./use-delete-report";

afterEach(resetApp);

test("deleting a refunded report refreshes the active credit balance", async () => {
  const id = "00000000-0000-4000-8000-000000000123";
  let credits = me.credits;
  const requests = fakeNetwork({
    "GET /me": () => ({ ...me, credits }),
    [`DELETE /reports/${id}`]: () => {
      credits++;
      return new Response(null, { status: 204 });
    },
  });
  const { result } = renderHook(() => ({ account: useMe(), remove: useDeleteReport() }), {
    wrapper: ({ children }) =>
      createElement(QueryClientProvider, { client: queryClient }, children),
  });
  await waitFor(() => expect(result.current.account.data?.credits).toBe(me.credits));
  await act(async () => {
    await result.current.remove.mutateAsync(id);
  });
  await waitFor(() =>
    expect(requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
      "GET /me",
      `DELETE /reports/${id}`,
      "GET /me",
    ]),
  );
  await waitFor(() => expect(result.current.account.data?.credits).toBe(me.credits + 1));
});
