import { beforeEach, expect, test, vi } from "vitest";
import { deleteMe } from "./me.service.js";

const edge = vi.hoisted(() => ({
  list: vi.fn(),
  order: [] as string[],
  queued: ["earlier"],
  files: Array.from({ length: 1001 }, (_, i) => String(i)),
  remove: vi.fn(),
}));

vi.mock("./me.repo.js", () => ({
  deleteAllByOwner: async () => {
    edge.order.push("rows");
    edge.queued.push(...edge.files);
  },
}));

vi.mock("../../lib/supabase.js", () => ({
  supabase: {
    auth: {
      admin: {
        deleteUser: async () => {
          edge.order.push("auth");
          return { error: null };
        },
      },
    },
  },
}));

vi.mock("../../lib/storage.js", () => ({ remove: edge.remove }));

vi.mock("../storage-deletions/storage-deletions.repo.js", () => ({
  listRemovablePaths: edge.list,
  finishDeletions: async () => {},
}));

beforeEach(() => {
  edge.order.length = 0;
  edge.queued = ["earlier"];
  edge.remove.mockReset();
  edge.list.mockImplementation(async (after?: string) =>
    edge.queued.slice(after ? edge.queued.indexOf(after) + 1 : 0).slice(0, 1000),
  );
});

test("account deletion still deletes the auth user when the queue cannot be read", async () => {
  edge.list.mockRejectedValueOnce(new Error("offline"));
  await deleteMe("owner");
  expect(edge.order).toEqual(["rows", "auth"]);
});

test("account deletion commits rows then attempts prior and current files in batches before auth despite an outage", async () => {
  edge.remove.mockImplementation(async (paths: string[]) => {
    edge.order.push(String(paths.length));
    if (paths.includes("earlier")) throw new Error("offline");
  });
  await deleteMe("owner");
  expect(edge.order).toEqual(["rows", "1000", "2", "auth"]);
  expect(edge.remove.mock.calls.flat(2)).toEqual(["earlier", ...edge.files]);
});
