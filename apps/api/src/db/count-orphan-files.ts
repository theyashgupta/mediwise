import { db } from "./client.js";

export async function countOrphanFiles(client: Pick<typeof db, "execute"> = db) {
  const [counts] = await client.execute(`WITH files AS (
  SELECT storage_path, bool_and(skip_reason IS NOT NULL) AS skipped
  FROM public.report_files
  GROUP BY storage_path
),
deleted_accounts AS (
  SELECT DISTINCT user_id_hash FROM public.deletion_log
),
objects AS (
  SELECT
    split_part(o.name, '/', 1) AS account,
    o.created_at < now() - interval '2 hours' AS settled,
    CASE
      WHEN f.skipped IS FALSE THEN 'live'
      WHEN f.skipped THEN 'skipped_file'
      WHEN d.user_id_hash IS NOT NULL THEN 'deleted_account'
      ELSE 'no_file_row'
    END AS state
  FROM storage.objects AS o
  LEFT JOIN files AS f ON f.storage_path = o.name
  LEFT JOIN deleted_accounts AS d
    ON d.user_id_hash = encode(sha256(convert_to(split_part(o.name, '/', 1), 'UTF8')), 'hex')
  WHERE o.bucket_id = 'reports'
)
SELECT
  count(*) AS total_objects,
  count(*) FILTER (WHERE state = 'live') AS live_objects,
  count(*) FILTER (WHERE state <> 'live') AS orphan_objects,
  count(*) FILTER (WHERE state <> 'live' AND settled) AS orphan_objects_older_than_2h,
  count(*) FILTER (WHERE state = 'no_file_row') AS orphan_no_file_row,
  count(*) FILTER (WHERE state = 'deleted_account') AS orphan_of_deleted_accounts,
  count(*) FILTER (WHERE state = 'skipped_file') AS orphan_skipped_files,
  count(DISTINCT account) FILTER (WHERE state <> 'live') AS affected_accounts,
  count(DISTINCT account) FILTER (WHERE state = 'deleted_account') AS affected_deleted_accounts
FROM objects;
`);
  return counts;
}

if (import.meta.main) {
  try {
    process.stdout.write(JSON.stringify(await countOrphanFiles()) + "\n");
  } finally {
    await db.$client.end();
  }
}
