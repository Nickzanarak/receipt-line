ALTER TABLE "service_settings" ADD COLUMN "backed_up_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "service_settings" ADD COLUMN "backup_problems" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Accepting a new version of a policy. The policy on the table lets everybody
-- write for themselves only.
GRANT INSERT ON consents TO app;
--> statement-breakpoint
-- Forgets somebody who waits for a code or has one and did not use it. False
-- when there is no such person, or they are a customer by now.
CREATE FUNCTION private.service_forget_waiting(invite uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  person uuid;
BEGIN
  PERFORM private.require_service_owner();
  DELETE FROM public.invites i WHERE i.id = invite AND i.used_at IS NULL AND i.user_id IS NOT NULL
  RETURNING i.user_id INTO person;
  IF NOT FOUND THEN RETURN false; END IF;
  DELETE FROM public.users u WHERE u.id = person
    AND NOT EXISTS (SELECT FROM public.memberships m WHERE m.user_id = person);
  RETURN true;
END $$;
--> statement-breakpoint
-- When everything was last copied to another place, for the owner's page.
CREATE FUNCTION private.service_last_backup() RETURNS TABLE (at timestamptz, problems int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT s.backed_up_at, s.backup_problems FROM public.service_settings s WHERE private.is_service_owner()
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.service_forget_waiting(uuid), private.service_last_backup() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.service_forget_waiting(uuid), private.service_last_backup() TO app;
