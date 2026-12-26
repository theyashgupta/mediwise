import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import { db } from "../../db/client.js";
import { episodes, profiles } from "../../db/schema.js";
import { cipherFor } from "../../db/user-keys.js";
import { insertEpisode } from "./episodes.repo.js";
import { updateEpisode } from "./episodes.service.js";

test("an empty patch returns the episode ID and leaves the stored episode unchanged", async () => {
  const userId = randomUUID();
  const profileId = randomUUID();
  await db.insert(profiles).values({
    id: profileId,
    ownerUserId: userId,
    name: (await cipherFor(userId)).encrypt("Asha"),
    relation: "self",
    ancestry: "unknown",
  });
  const { id } = await insertEpisode(
    { profileId, name: "Fever in May", note: "Started after travel", startedOn: "2025-05-01" },
    [],
  );
  const readEpisode = () => db.select().from(episodes).where(eq(episodes.id, id));
  const before = await readEpisode();

  await expect(updateEpisode(userId, id, {})).resolves.toEqual({ id });
  expect(await readEpisode()).toEqual(before);
});
