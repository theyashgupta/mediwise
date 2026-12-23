import { expect, test, vi } from "vitest";
import { deleteProfile } from "./profiles.service.js";

const state = vi.hoisted(() => ({
  objects: new Set(["p/a/0", "p/a/1", "p/b/0", "q/c/0"]),
  queued: [] as string[],
}));

vi.mock("./profiles.repo.js", () => ({
  findProfileById: async () => ({ isSelf: false }),
  deleteProfile: async (_: string, id: string) => {
    state.queued.push(...[...state.objects].filter((p) => p.startsWith(id + "/")));
  },
}));

vi.mock("../storage-deletions/storage-deletions.repo.js", () => ({
  listRemovablePaths: async (after?: string) => (after ? [] : state.queued),
  finishDeletions: async () => {},
}));

vi.mock("../../lib/storage.js", () => ({
  remove: async (paths: string[]) => paths.forEach((p) => state.objects.delete(p)),
}));

test("profile removal clears every report object and keeps the other profile", async () => {
  await deleteProfile("owner", "p");
  expect([...state.objects]).toEqual(["q/c/0"]);
});
