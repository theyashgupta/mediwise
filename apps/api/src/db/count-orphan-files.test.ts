import { expect, test, vi } from "vitest";
import { countOrphanFiles } from "./count-orphan-files.js";

test("the dry run executes only the approved count query", async () => {
  const execute = vi.fn().mockResolvedValue([{ total_objects: "2" }]);
  expect(await countOrphanFiles({ execute })).toEqual({ total_objects: "2" });
  expect(execute).toHaveBeenCalledTimes(1);
  expect(execute.mock.calls[0]![0]).toMatch(/^WITH files AS .*FROM objects;\s*$/s);
  expect(execute.mock.calls[0]![0]).not.toMatch(/\b(delete|insert|update|drop|truncate)\b/i);
});
