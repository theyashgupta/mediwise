ALTER TABLE "payment_orders" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "credits_ledger" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
UPDATE "payment_orders"
SET "user_id" = NULL
WHERE encode(sha256(convert_to("user_id", 'UTF8')), 'hex') IN (
  SELECT "user_id_hash" FROM "deletion_log" WHERE "scope" = 'account'
);--> statement-breakpoint
UPDATE "credits_ledger"
SET "user_id" = NULL, "note" = NULL
WHERE encode(sha256(convert_to("user_id", 'UTF8')), 'hex') IN (
  SELECT "user_id_hash" FROM "deletion_log" WHERE "scope" = 'account'
);--> statement-breakpoint
DELETE FROM "assistant_reviews" AS r
USING "assistant_questions" AS q
WHERE r."question_id" = q."id"
  AND encode(sha256(convert_to(q."user_id", 'UTF8')), 'hex') IN (
    SELECT "user_id_hash" FROM "deletion_log" WHERE "scope" = 'account'
  );
