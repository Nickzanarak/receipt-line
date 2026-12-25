-- The login of the running app. It owns nothing, so every policy applies to it.
-- It gets a password outside of Git, when the server is set up.
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app') THEN
    CREATE ROLE app NOLOGIN NOBYPASSRLS;
  END IF;
END $$;
--> statement-breakpoint
CREATE SCHEMA IF NOT EXISTS private;
--> statement-breakpoint
CREATE FUNCTION private.current_user_id() RETURNS uuid
LANGUAGE sql STABLE SET search_path = ''
AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;
--> statement-breakpoint
-- The businesses of the person who is asking, or the one a job was started for.
-- Runs as its owner, because the policy on memberships itself depends on it.
CREATE FUNCTION private.allowed_business_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT m.business_id FROM public.memberships m WHERE m.user_id = private.current_user_id()
  UNION ALL
  SELECT b.id FROM public.businesses b
  WHERE b.id = nullif(current_setting('app.business_id', true), '')::uuid
$$;
--> statement-breakpoint
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public, private TO app;
--> statement-breakpoint
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA private TO app;
--> statement-breakpoint
-- A new table is closed to the app until a migration opens it.
GRANT SELECT ON users, user_identities, consents, businesses, memberships, categories, files,
  transactions, channel_messages, ai_usage, audit_log TO app;
--> statement-breakpoint
GRANT INSERT ON categories, files, transactions, channel_messages, ai_usage, audit_log TO app;
--> statement-breakpoint
GRANT UPDATE ON categories, transactions TO app;
--> statement-breakpoint
GRANT DELETE ON categories, files, transactions TO app;
--> statement-breakpoint
-- Not the quota and not the status: those are for the owner of the service.
GRANT UPDATE (name) ON users TO app;
--> statement-breakpoint
GRANT UPDATE (name, type, vat_registered, tax_id) ON businesses TO app;
--> statement-breakpoint
-- Supabase opens tables in "public" to these roles, and through them to its
-- public API. We do not use that API. They do not exist outside Supabase.
DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', api_role);
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', api_role);
  END LOOP;
END $$;
