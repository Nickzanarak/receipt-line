ALTER TABLE "audit_log" ADD COLUMN "asked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "inbound_events" ADD COLUMN "outbox" jsonb;