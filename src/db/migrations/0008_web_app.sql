ALTER TABLE "businesses" ADD COLUMN "delete_after" timestamp with time zone;--> statement-breakpoint
ALTER POLICY "files_not_suspended" ON "files" TO app WITH CHECK ("files"."business_id" in (select id from businesses where status = 'active' and delete_after is null)
      and not exists (select 1 from users where status <> 'active' and (
        id = (select private.current_user_id())
        or id in (select user_id from memberships where business_id = "files"."business_id" and role = 'owner'))));--> statement-breakpoint
ALTER POLICY "transactions_not_suspended" ON "transactions" TO app WITH CHECK ("transactions"."business_id" in (select id from businesses where status = 'active' and delete_after is null)
      and not exists (select 1 from users where status <> 'active' and (
        id = (select private.current_user_id())
        or id in (select user_id from memberships where business_id = "transactions"."business_id" and role = 'owner'))));--> statement-breakpoint
GRANT UPDATE (delete_after) ON businesses TO app;
--> statement-breakpoint
-- Which businesses our timer has something to do for. Nobody else gets an answer,
-- and the timer learns nothing about them but their IDs.
CREATE FUNCTION private.businesses_with_chores() RETURNS TABLE (id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT b.id FROM public.businesses b
  WHERE current_setting('app.queue', true) = 'on' AND (
    b.delete_after <= now()
    OR EXISTS (
      SELECT FROM public.transactions t
      WHERE t.business_id = b.id AND t.deleted_at <= now() - interval '30 days'
    )
    -- An upload that nobody finished. A closed account cannot take it any more.
    OR (b.status = 'active' AND b.delete_after IS NULL AND EXISTS (
      SELECT FROM public.files f
      WHERE f.business_id = b.id
        AND f.storage_path LIKE b.id::text || '/web/%'
        AND f.created_at <= now() - interval '3 hours'
        AND NOT EXISTS (
          SELECT FROM public.transactions t WHERE t.business_id = b.id AND t.file_id = f.id
        )
    ))
  )
$$;
--> statement-breakpoint
-- Deletes all that we know about a business whose time has come, and the people who
-- belong to no other one. Its stored files must be gone before.
CREATE FUNCTION private.delete_business(business uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  people uuid[];
BEGIN
  IF business::text IS DISTINCT FROM current_setting('app.business_id', true) OR NOT EXISTS (
    SELECT FROM public.businesses b WHERE b.id = business AND b.delete_after <= now()
  ) THEN
    RAISE EXCEPTION 'not to be deleted' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT coalesce(array_agg(m.user_id), '{}') INTO people FROM public.memberships m
  WHERE m.business_id = business AND NOT EXISTS (
    SELECT FROM public.memberships o WHERE o.user_id = m.user_id AND o.business_id <> business
  );
  -- Some of these came before we knew which business they are for.
  DELETE FROM public.inbound_events e USING public.user_identities i
  WHERE i.user_id = ANY (people) AND e.channel = i.channel AND e.sender_id = i.external_id;
  -- A code stays used, but no longer says by whom.
  DELETE FROM public.invites i WHERE i.user_id = ANY (people) AND i.code IS NULL;
  UPDATE public.invites i SET name = NULL, contact = NULL, user_id = NULL
  WHERE i.business_id = business OR i.user_id = ANY (people);
  DELETE FROM public.businesses b WHERE b.id = business;
  DELETE FROM public.users u WHERE u.id = ANY (people);
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.businesses_with_chores(), private.delete_business(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.businesses_with_chores(), private.delete_business(uuid) TO app;
