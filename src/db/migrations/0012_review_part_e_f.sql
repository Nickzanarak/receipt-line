-- As before (0004), and new: name and contact from the waiting list go once they
-- are not needed any more, whoever used the code. The policy promises it.
CREATE OR REPLACE FUNCTION private.sign_up(
  invite_code text, person_name text, business_name text, business_type text,
  is_vat_registered boolean, business_tax_id text, start_categories jsonb, policy_versions jsonb,
  OUT problem text, OUT user_id uuid
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  person uuid := private.user_logging_in();
  invite uuid;
  given_to uuid;
  new_business uuid;
BEGIN
  -- Somebody who already has a business gets that one, and keeps the code.
  IF EXISTS (SELECT FROM public.memberships m WHERE m.user_id = person) THEN
    user_id := person;
    RETURN;
  END IF;

  UPDATE public.invites i SET used_at = now()
  WHERE i.code = invite_code AND i.used_at IS NULL
  RETURNING i.id, i.user_id INTO invite, given_to;
  IF invite IS NULL THEN
    problem := CASE WHEN EXISTS (SELECT FROM public.invites i WHERE i.code = invite_code)
      THEN 'code_used' ELSE 'code_unknown' END;
    RETURN;
  END IF;
  UPDATE public.invites i SET name = NULL, contact = NULL, user_id = NULL WHERE i.id = invite;

  IF person IS NULL THEN
    person := private.add_user_logging_in(person_name);
  ELSE
    UPDATE public.users u SET name = person_name WHERE u.id = person;
    -- Also when they were given a code and came with another one.
    DELETE FROM public.invites i WHERE i.user_id = person AND i.used_at IS NULL;
  END IF;
  -- They passed their code on, and are on no list any more.
  DELETE FROM public.users u WHERE u.id = given_to AND u.id <> person
    AND NOT EXISTS (SELECT FROM public.memberships m WHERE m.user_id = given_to);

  INSERT INTO public.businesses (name, type, vat_registered, tax_id)
  VALUES (business_name, business_type, is_vat_registered, business_tax_id)
  RETURNING id INTO new_business;
  UPDATE public.invites i SET business_id = new_business WHERE i.id = invite;
  INSERT INTO public.memberships (business_id, user_id, role) VALUES (new_business, person, 'owner');

  INSERT INTO public.categories (business_id, direction, name, position)
  SELECT new_business, lists.key::public.direction, names.name, names.nr - 1
  FROM pg_catalog.jsonb_each(start_categories) AS lists,
    pg_catalog.jsonb_array_elements_text(lists.value) WITH ORDINALITY AS names (name, nr);

  INSERT INTO public.consents (user_id, document, version)
  SELECT person, policies.key::public.policy_document, policies.value
  FROM pg_catalog.jsonb_each_text(policy_versions) AS policies
  ON CONFLICT DO NOTHING;

  user_id := person;
END $$;
--> statement-breakpoint
-- The same for those who signed up before.
UPDATE invites SET name = NULL, contact = NULL, user_id = NULL WHERE used_at IS NOT NULL;
--> statement-breakpoint
DELETE FROM invites i USING memberships m WHERE i.user_id = m.user_id AND i.used_at IS NULL;
--> statement-breakpoint
-- Whether whoever is logging in is on the waiting list.
CREATE FUNCTION private.is_waiting() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT FROM public.invites v JOIN public.user_identities i ON i.user_id = v.user_id
    WHERE v.used_at IS NULL
      AND i.channel::text = current_setting('app.identity_channel', true)
      AND i.external_id = current_setting('app.identity_id', true)
  )
$$;
--> statement-breakpoint
-- As before (0008), and new: a file from the chat that became no entry, because
-- the account was suspended meanwhile. The queue is done with it after a day.
CREATE OR REPLACE FUNCTION private.businesses_with_chores() RETURNS TABLE (id uuid)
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
        AND f.created_at <= now() - CASE WHEN f.storage_path LIKE b.id::text || '/web/%'
          THEN interval '3 hours' ELSE interval '1 day' END
        AND NOT EXISTS (
          SELECT FROM public.transactions t WHERE t.business_id = b.id AND t.file_id = f.id
        )
    ))
  )
$$;
--> statement-breakpoint
-- The owner has to hear when the AI does not answer: customers get entries without
-- an amount, and nothing else looks broken. Once a day, noted as level 0.
CREATE FUNCTION private.ai_outage_due() RETURNS TABLE (day date, external_id text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT t.day, o.external_id
  FROM (SELECT (now() AT TIME ZONE 'Asia/Bangkok')::date AS day) t
  CROSS JOIN public.service_owners o
  WHERE current_setting('app.queue', true) = 'on'
    AND (
      SELECT count(*) = 3 AND bool_and(last.outcome = 'ai_unavailable') FROM (
        SELECT u.outcome FROM public.ai_usage u
        WHERE u.created_at > now() - interval '1 day' AND u.outcome NOT IN ('note', 'note_unclear')
        ORDER BY u.created_at DESC LIMIT 3
      ) last
    )
    AND NOT EXISTS (SELECT FROM public.service_alerts a WHERE a.day = t.day AND a.level = 0)
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.is_waiting(), private.ai_outage_due() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.is_waiting(), private.ai_outage_due() TO app;
