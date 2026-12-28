ALTER TABLE "files" ADD COLUMN "claimed_until" timestamp with time zone;
--> statement-breakpoint
-- Nothing else about a file ever changes.
GRANT UPDATE (claimed_until) ON files TO app;
