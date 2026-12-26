CREATE POLICY "audit_log_by_one_of_us" ON "audit_log" AS RESTRICTIVE FOR INSERT TO "app" WITH CHECK ("audit_log"."user_id" is null
      or "audit_log"."user_id" in (select user_id from memberships where business_id = "audit_log"."business_id"));--> statement-breakpoint
CREATE POLICY "transactions_by_one_of_us" ON "transactions" AS RESTRICTIVE FOR INSERT TO "app" WITH CHECK ("transactions"."created_by" is null
      or "transactions"."created_by" in (select user_id from memberships where business_id = "transactions"."business_id"));--> statement-breakpoint
ALTER POLICY "files_not_suspended" ON "files" TO app WITH CHECK ("files"."business_id" in (select id from businesses where status = 'active')
      and not exists (select 1 from users where status <> 'active' and (
        id = (select private.current_user_id())
        or id in (select user_id from memberships where business_id = "files"."business_id" and role = 'owner'))));--> statement-breakpoint
ALTER POLICY "transactions_not_suspended" ON "transactions" TO app WITH CHECK ("transactions"."business_id" in (select id from businesses where status = 'active')
      and not exists (select 1 from users where status <> 'active' and (
        id = (select private.current_user_id())
        or id in (select user_id from memberships where business_id = "transactions"."business_id" and role = 'owner'))));