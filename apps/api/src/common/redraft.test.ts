import { expect, test, vi } from "vitest";
import { redraft } from "./redraft.js";

test("a successful first draft stops retries even when its value is zero", async () => {
  const draft = vi.fn().mockResolvedValue({ value: 0 });

  expect(await redraft(3, "Write a report.", draft)).toBe(0);
  expect(draft.mock.calls).toEqual([["Write a report."]]);
});

test("each retry adds only the latest feedback to the original request", async () => {
  const draft = vi
    .fn()
    .mockResolvedValueOnce({ feedback: "Add a title." })
    .mockResolvedValueOnce({ feedback: "Fix the date.\nKeep the title." })
    .mockResolvedValueOnce({ value: "Ready" });

  expect(await redraft(4, "Write a report.", draft)).toBe("Ready");
  expect(draft.mock.calls).toEqual([
    ["Write a report."],
    ["Write a report.\n\nAdd a title."],
    ["Write a report.\n\nFix the date.\nKeep the title."],
  ]);
});

test("the result is undefined when every draft fails validation", async () => {
  const draft = vi.fn().mockResolvedValue({ feedback: "Add a title." });

  expect(await redraft(2, "Write a report.", draft)).toBeUndefined();
  expect(draft).toHaveBeenCalledTimes(2);
});

test("a draft error reaches the caller without a retry", async () => {
  const error = new Error("Draft failed");
  const draft = vi.fn().mockRejectedValue(error);

  await expect(redraft(2, "Write a report.", draft)).rejects.toBe(error);
  expect(draft).toHaveBeenCalledTimes(1);
});
