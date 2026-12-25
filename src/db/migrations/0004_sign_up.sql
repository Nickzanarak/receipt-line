-- The app may not add people, businesses or memberships, or see invite codes.
-- These two functions are the only way in. They run as their owner, for the
-- person that withScope says is logging in.
CREATE FUNCTION private.user_logging_in() RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  chat_app text := nullif(current_setting('app.identity_channel', true), '');
  chat_id text := nullif(current_setting('app.identity_id', true), '');
BEGIN
  IF chat_app IS NULL OR chat_id IS NULL THEN
    RAISE EXCEPTION 'nobody is logging in' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- A double tap: the second one waits here, and then finds what the first made.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(chat_app || ':' || chat_id, 0));
  RETURN (
    SELECT i.user_id FROM public.user_identities i
    WHERE i.channel = chat_app::public.channel AND i.external_id = chat_id
  );
END $$;
--> statement-breakpoint
CREATE FUNCTION private.add_user_logging_in(person_name text) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  new_id uuid;
BEGIN
  INSERT INTO public.users (name) VALUES (person_name) RETURNING id INTO new_id;
  INSERT INTO public.user_identities (channel, external_id, user_id) VALUES (
    current_setting('app.identity_channel')::public.channel,
    current_setting('app.identity_id'),
    new_id
  );
  RETURN new_id;
END $$;
--> statement-breakpoint
CREATE FUNCTION private.sign_up(
  invite_code text, person_name text, business_name text, business_type text,
  is_vat_registered boolean, business_tax_id text, start_categories jsonb, policy_versions jsonb,
  OUT problem text, OUT user_id uuid
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  person uuid := private.user_logging_in();
  invite uuid;
  new_business uuid;
BEGIN
  -- Somebody who already has a business gets that one, and keeps the code.
  IF EXISTS (SELECT FROM public.memberships m WHERE m.user_id = person) THEN
    user_id := person;
    RETURN;
  END IF;

  UPDATE public.invites i SET used_at = now()
  WHERE i.code = invite_code AND i.used_at IS NULL
  RETURNING i.id INTO invite;
  IF invite IS NULL THEN
    problem := CASE WHEN EXISTS (SELECT FROM public.invites i WHERE i.code = invite_code)
      THEN 'code_used' ELSE 'code_unknown' END;
    RETURN;
  END IF;

  IF person IS NULL THEN
    person := private.add_user_logging_in(person_name);
  ELSE
    UPDATE public.users u SET name = person_name WHERE u.id = person;
    DELETE FROM public.invites i WHERE i.user_id = person AND i.code IS NULL;
  END IF;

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
CREATE FUNCTION private.join_waiting_list(person_name text, person_contact text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  person uuid := private.user_logging_in();
BEGIN
  IF EXISTS (SELECT FROM public.memberships m WHERE m.user_id = person) THEN
    RETURN;
  END IF;
  person := coalesce(person, private.add_user_logging_in(person_name));
  INSERT INTO public.invites (name, contact, user_id) VALUES (person_name, person_contact, person)
  ON CONFLICT (user_id) DO UPDATE SET name = excluded.name, contact = excluded.contact;
END $$;
--> statement-breakpoint
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION
  private.sign_up(text, text, text, text, boolean, text, jsonb, jsonb),
  private.join_waiting_list(text, text) TO app;
