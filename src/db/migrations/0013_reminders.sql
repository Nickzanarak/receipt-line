CREATE TABLE "monthly_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"direction" "direction" NOT NULL,
	"description" text NOT NULL,
	"category_id" uuid NOT NULL,
	"total" numeric(16, 2) NOT NULL,
	"day" smallint NOT NULL,
	"next_date" date NOT NULL,
	"paused" boolean DEFAULT false NOT NULL,
	"source_message_id" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "monthly_entries_source_unique" UNIQUE("business_id","source_message_id"),
	CONSTRAINT "monthly_entries_total_positive" CHECK ("monthly_entries"."total" > 0),
	CONSTRAINT "monthly_entries_day_range" CHECK ("monthly_entries"."day" between 1 and 31)
);
--> statement-breakpoint
ALTER TABLE "monthly_entries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "remind_due" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "month_summary" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "summarized_month" text;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "due_date" date;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "reminded" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "monthly_entries" ADD CONSTRAINT "monthly_entries_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_entries" ADD CONSTRAINT "monthly_entries_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_entries" ADD CONSTRAINT "monthly_entries_category_fk" FOREIGN KEY ("business_id","direction","category_id") REFERENCES "public"."categories"("business_id","direction","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "monthly_entries_next_idx" ON "monthly_entries" USING btree ("next_date") WHERE not "monthly_entries"."paused";--> statement-breakpoint
CREATE INDEX "transactions_due_idx" ON "transactions" USING btree ("business_id","due_date") WHERE not "transactions"."paid" and "transactions"."due_date" is not null and "transactions"."deleted_at" is null;--> statement-breakpoint
ALTER TABLE "businesses" ADD CONSTRAINT "businesses_summarized_month" CHECK ("businesses"."summarized_month" ~ '^[0-9]{4}-[0-9]{2}$');--> statement-breakpoint
CREATE POLICY "monthly_entries_mine" ON "monthly_entries" AS PERMISSIVE FOR ALL TO "app" USING ("monthly_entries"."business_id" in (select private.allowed_business_ids())) WITH CHECK ("monthly_entries"."business_id" in (select private.allowed_business_ids()));--> statement-breakpoint
CREATE POLICY "monthly_entries_not_suspended" ON "monthly_entries" AS RESTRICTIVE FOR INSERT TO "app" WITH CHECK ("monthly_entries"."business_id" in (select id from businesses where status = 'active' and delete_after is null)
      and not exists (select 1 from users where status <> 'active' and (
        id = (select private.current_user_id())
        or id in (select user_id from memberships where business_id = "monthly_entries"."business_id" and role = 'owner'))));--> statement-breakpoint
CREATE POLICY "monthly_entries_by_one_of_us" ON "monthly_entries" AS RESTRICTIVE FOR INSERT TO "app" WITH CHECK ("monthly_entries"."created_by" is null
      or "monthly_entries"."created_by" in (select user_id from memberships where business_id = "monthly_entries"."business_id"));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON monthly_entries TO app;
--> statement-breakpoint
GRANT UPDATE (remind_due, month_summary, summarized_month) ON businesses TO app;
--> statement-breakpoint
-- Whose monthly entries have to be made, those up to this day. Only for our timer,
-- which learns nothing but IDs here.
CREATE FUNCTION private.monthly_entries_due(until date) RETURNS TABLE (business_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT DISTINCT b.id
  FROM public.businesses b
  JOIN public.monthly_entries e ON e.business_id = b.id
  JOIN public.memberships m ON m.business_id = b.id AND m.role = 'owner'
  JOIN public.users u ON u.id = m.user_id
  WHERE current_setting('app.queue', true) = 'on'
    AND b.status = 'active' AND b.delete_after IS NULL AND u.status = 'active'
    AND NOT e.paused AND e.next_date <= until
$$;
--> statement-breakpoint
-- Who has to be told something today, and where. What it is, the timer reads as a
-- job of that business. The end of a month is told in the first days of the next one.
CREATE FUNCTION private.reminders_due(today date, app_name text) RETURNS TABLE (business_id uuid, external_id text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT b.id, i.external_id
  FROM public.businesses b
  JOIN public.memberships m ON m.business_id = b.id AND m.role = 'owner'
  JOIN public.users u ON u.id = m.user_id
  JOIN public.user_identities i ON i.user_id = u.id AND i.channel::text = app_name
  CROSS JOIN LATERAL (SELECT (date_trunc('month', today::timestamp) - interval '1 month')::date AS first_day) last_month
  WHERE current_setting('app.queue', true) = 'on'
    AND b.status = 'active' AND b.delete_after IS NULL AND u.status = 'active'
    AND (
      (b.remind_due AND EXISTS (
        SELECT FROM public.transactions t
        WHERE t.business_id = b.id AND NOT t.paid AND t.deleted_at IS NULL
          AND t.due_date <= today + 1
          AND t.reminded < CASE WHEN t.due_date < today THEN 2 ELSE 1 END
      ))
      OR (b.month_summary AND extract(day FROM today) <= 5
        AND b.summarized_month IS DISTINCT FROM to_char(last_month.first_day, 'YYYY-MM')
        AND EXISTS (
          SELECT FROM public.transactions t
          WHERE t.business_id = b.id AND t.deleted_at IS NULL
            AND t.doc_date >= last_month.first_day AND t.doc_date < date_trunc('month', today::timestamp)::date
        ))
    )
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.monthly_entries_due(date), private.reminders_due(date, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.monthly_entries_due(date), private.reminders_due(date, text) TO app;
