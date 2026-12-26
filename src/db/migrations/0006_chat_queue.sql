ALTER TABLE "inbound_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "inbound_events" ADD COLUMN "sender_id" text;--> statement-breakpoint
ALTER TABLE "inbound_events" ADD COLUMN "undelivered" jsonb;--> statement-breakpoint
CREATE INDEX "inbound_events_undelivered_idx" ON "inbound_events" USING btree ("channel","sender_id") WHERE "inbound_events"."undelivered" is not null;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_path_of_business" CHECK ("files"."storage_path" like "files"."business_id"::text || '/_%');--> statement-breakpoint
CREATE POLICY "inbound_events_queue" ON "inbound_events" AS PERMISSIVE FOR ALL TO "app" USING (current_setting('app.queue', true) = 'on') WITH CHECK (current_setting('app.queue', true) = 'on');--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON inbound_events TO app;
--> statement-breakpoint
-- Our server holds a key of this role to reach the stored bills. Without this it
-- could read every customer's tables as well, past all policies.
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'service_role') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM service_role;
  END IF;
END $$;
