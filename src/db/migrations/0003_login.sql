CREATE POLICY "files_not_suspended" ON "files" AS RESTRICTIVE FOR INSERT TO "app" WITH CHECK ("files"."business_id" in (select id from businesses where status = 'active')
      and not exists (select 1 from users
        where id = (select private.current_user_id()) and status <> 'active'));--> statement-breakpoint
CREATE POLICY "transactions_not_suspended" ON "transactions" AS RESTRICTIVE FOR INSERT TO "app" WITH CHECK ("transactions"."business_id" in (select id from businesses where status = 'active')
      and not exists (select 1 from users
        where id = (select private.current_user_id()) and status <> 'active'));--> statement-breakpoint
CREATE POLICY "user_identities_logging_in" ON "user_identities" AS PERMISSIVE FOR SELECT TO "app" USING ("user_identities"."channel"::text = current_setting('app.identity_channel', true)
        and "user_identities"."external_id" = current_setting('app.identity_id', true));