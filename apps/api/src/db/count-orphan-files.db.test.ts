import { expect, test } from "vitest";
import { db } from "./client.js";
import { countOrphanFiles } from "./count-orphan-files.js";

test("the count excludes other buckets and leaves old and recent objects intact", async () => {
  await db.transaction(async (tx) => {
    await tx.execute("create schema storage");
    await tx.execute(
      "create table storage.objects(bucket_id text,name text,created_at timestamptz)",
    );
    await tx.execute(
      "insert into storage.objects values ('reports','example/a',now()),('reports','example/b',now()-interval '3 hours'),('other','example/c',now())",
    );
    const counts = await countOrphanFiles(tx);
    expect(counts).toMatchObject({
      total_objects: "2",
      orphan_objects: "2",
      orphan_objects_older_than_2h: "1",
      affected_accounts: "1",
    });
    expect(await countOrphanFiles(tx)).toEqual(counts);
    await tx.execute("drop table storage.objects");
    await tx.execute("drop schema storage");
  });
});
