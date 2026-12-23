CREATE TABLE "storage_deletions" (
	"storage_path" text PRIMARY KEY NOT NULL,
	"verify_after" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "storage_deletions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE FUNCTION queue_storage_deletion() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.storage_deletions (storage_path, verify_after)
  VALUES (OLD.storage_path, now() + interval '130 minutes')
  ON CONFLICT (storage_path) DO UPDATE SET verify_after = EXCLUDED.verify_after;
  RETURN OLD;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER queue_deleted_file AFTER DELETE ON report_files
FOR EACH ROW EXECUTE FUNCTION queue_storage_deletion();
--> statement-breakpoint
CREATE TRIGGER queue_skipped_file AFTER UPDATE OF skip_reason ON report_files
FOR EACH ROW WHEN (OLD.skip_reason IS NULL AND NEW.skip_reason IS NOT NULL)
EXECUTE FUNCTION queue_storage_deletion();
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mediwise_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.storage_deletions TO mediwise_app;
  END IF;
END;
$$;
