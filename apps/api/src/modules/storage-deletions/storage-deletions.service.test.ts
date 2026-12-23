import { beforeEach, expect, test, vi } from "vitest";
import { drainStorageDeletions } from "./storage-deletions.service.js";

const state = vi.hoisted(() => ({
  list: vi.fn(),
  finish: vi.fn(),
  paths: new Map<string, number>(),
  objects: new Set<string>(),
  remove: vi.fn(),
  warn: vi.fn(),
}));

vi.mock("../../lib/storage.js", () => ({ remove: state.remove }));

vi.mock("../../middleware/logger.js", () => ({ log: { warn: state.warn } }));

vi.mock("./storage-deletions.repo.js", () => ({
  listRemovablePaths: state.list,
  finishDeletions: state.finish,
}));

beforeEach(() => {
  state.paths.clear();
  state.warn.mockClear();
  state.remove.mockReset();
  state.list.mockImplementation(async (after?: string) =>
    [...state.paths.keys()].filter((p) => !after || p > after),
  );
  state.finish.mockImplementation(async (paths: string[], start: Date) =>
    paths.forEach((p) => {
      if (state.paths.get(p)! < start.getTime()) state.paths.delete(p);
    }),
  );
});

test.each(["list", "finish"] as const)(
  "a failed %s query logs once without exposing the path and leaves the deletion for retry",
  async (query) => {
    state.paths.set("private", 0);
    state[query].mockRejectedValueOnce(new Error("private"));
    await expect(drainStorageDeletions()).resolves.toBeUndefined();
    expect(state.warn.mock.calls).toEqual([["storage deletion queue failed"]]);
    expect(state.paths.has("private")).toBe(true);
    await drainStorageDeletions();
    expect(state.paths.size).toBe(0);
  },
);

test("a late upload is removed again and only a pass started after expiry clears the record", async () => {
  const path = "private";
  vi.useFakeTimers();
  try {
    state.paths.set(path, Date.now() + 1000);
    state.objects.add(path);
    state.remove.mockImplementation(async (paths: string[]) => {
      vi.advanceTimersByTime(600);
      paths.forEach((p) => state.objects.delete(p));
    });
    await drainStorageDeletions();
    expect(state.objects.size).toBe(0);
    await drainStorageDeletions();
    expect(state.paths.has(path)).toBe(true);
    state.objects.add(path);
    state.remove.mockRejectedValueOnce(new Error(path));
    await drainStorageDeletions();
    expect(state.warn.mock.calls).toEqual([["storage deletion failed count=1"]]);
    expect(state.paths.has(path)).toBe(true);
    await drainStorageDeletions();
    expect(state.objects.size).toBe(0);
    expect(state.paths.size).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});
