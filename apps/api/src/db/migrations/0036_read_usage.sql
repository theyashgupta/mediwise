CREATE TABLE "read_usage" (
	"id" uuid PRIMARY KEY NOT NULL,
	"report_id" text,
	"usage" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

--> statement-breakpoint
ALTER TABLE "read_usage" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE FUNCTION public.read_usage_numbers(usage jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(jsonb_object_agg(step.key, jsonb_strip_nulls(jsonb_build_object(
    'model', step.value->'model',
    'inputTokens', step.value->'inputTokens',
    'cachedInputTokens', step.value->'cachedInputTokens',
    'cacheWriteTokens', step.value->'cacheWriteTokens',
    'outputTokens', step.value->'outputTokens'
  ))), '{}'::jsonb)
  FROM jsonb_each(usage) AS step;
$$;
--> statement-breakpoint
CREATE FUNCTION public.keep_read_usage() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.read_usage (id, report_id, usage, created_at)
  VALUES (NEW.id, NEW.payload->>'reportId', public.read_usage_numbers(NEW.usage), NEW.created_at)
  ON CONFLICT (id) DO UPDATE SET usage = EXCLUDED.usage;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER keep_read_usage AFTER INSERT OR UPDATE OF usage ON public.jobs
FOR EACH ROW WHEN (NEW.kind = 'process_report' AND jsonb_typeof(NEW.usage) = 'object')
EXECUTE FUNCTION public.keep_read_usage();
--> statement-breakpoint
INSERT INTO public.read_usage (id, report_id, usage, created_at)
SELECT id, payload->>'reportId', public.read_usage_numbers(usage), created_at
FROM public.jobs
WHERE kind = 'process_report' AND jsonb_typeof(usage) = 'object'
ON CONFLICT DO NOTHING;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mediwise_app') THEN
    GRANT SELECT, INSERT, UPDATE ON public.read_usage TO mediwise_app;
  END IF;
END;
$$;
