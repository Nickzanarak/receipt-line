ALTER TABLE "ai_usage" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "audit_log" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "businesses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "categories" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "channel_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "consents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "files" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "inbound_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "invites" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "memberships" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "transactions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user_identities" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "ai_usage_mine" ON "ai_usage" AS PERMISSIVE FOR ALL TO "app" USING ("ai_usage"."business_id" in (select private.allowed_business_ids())) WITH CHECK ("ai_usage"."business_id" in (select private.allowed_business_ids()));--> statement-breakpoint
CREATE POLICY "audit_log_mine" ON "audit_log" AS PERMISSIVE FOR ALL TO "app" USING ("audit_log"."business_id" in (select private.allowed_business_ids())) WITH CHECK ("audit_log"."business_id" in (select private.allowed_business_ids()));--> statement-breakpoint
CREATE POLICY "businesses_mine" ON "businesses" AS PERMISSIVE FOR ALL TO "app" USING ("businesses"."id" in (select private.allowed_business_ids())) WITH CHECK ("businesses"."id" in (select private.allowed_business_ids()));--> statement-breakpoint
CREATE POLICY "categories_mine" ON "categories" AS PERMISSIVE FOR ALL TO "app" USING ("categories"."business_id" in (select private.allowed_business_ids())) WITH CHECK ("categories"."business_id" in (select private.allowed_business_ids()));--> statement-breakpoint
CREATE POLICY "channel_messages_mine" ON "channel_messages" AS PERMISSIVE FOR ALL TO "app" USING ("channel_messages"."business_id" in (select private.allowed_business_ids())) WITH CHECK ("channel_messages"."business_id" in (select private.allowed_business_ids()));--> statement-breakpoint
CREATE POLICY "consents_my_own" ON "consents" AS PERMISSIVE FOR ALL TO "app" USING ("consents"."user_id" = (select private.current_user_id())) WITH CHECK ("consents"."user_id" = (select private.current_user_id()));--> statement-breakpoint
CREATE POLICY "files_mine" ON "files" AS PERMISSIVE FOR ALL TO "app" USING ("files"."business_id" in (select private.allowed_business_ids())) WITH CHECK ("files"."business_id" in (select private.allowed_business_ids()));--> statement-breakpoint
CREATE POLICY "memberships_mine" ON "memberships" AS PERMISSIVE FOR ALL TO "app" USING ("memberships"."business_id" in (select private.allowed_business_ids())) WITH CHECK ("memberships"."business_id" in (select private.allowed_business_ids()));--> statement-breakpoint
CREATE POLICY "transactions_mine" ON "transactions" AS PERMISSIVE FOR ALL TO "app" USING ("transactions"."business_id" in (select private.allowed_business_ids())) WITH CHECK ("transactions"."business_id" in (select private.allowed_business_ids()));--> statement-breakpoint
CREATE POLICY "user_identities_my_own" ON "user_identities" AS PERMISSIVE FOR ALL TO "app" USING ("user_identities"."user_id" = (select private.current_user_id())) WITH CHECK ("user_identities"."user_id" = (select private.current_user_id()));--> statement-breakpoint
CREATE POLICY "users_same_business" ON "users" AS PERMISSIVE FOR SELECT TO "app" USING ("users"."id" = (select private.current_user_id()) or "users"."id" in (select user_id from memberships));--> statement-breakpoint
CREATE POLICY "users_myself" ON "users" AS PERMISSIVE FOR UPDATE TO "app" USING ("users"."id" = (select private.current_user_id())) WITH CHECK ("users"."id" = (select private.current_user_id()));