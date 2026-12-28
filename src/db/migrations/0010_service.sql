CREATE TABLE "service_alerts" (
	"day" date NOT NULL,
	"level" smallint NOT NULL,
	"ai_budget_usd" numeric(8, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_alerts_pk" PRIMARY KEY("day","level","ai_budget_usd")
);
--> statement-breakpoint
ALTER TABLE "service_alerts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "service_owners" (
	"channel" "channel" NOT NULL,
	"external_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_owners_pk" PRIMARY KEY("channel","external_id")
);
--> statement-breakpoint
ALTER TABLE "service_owners" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "service_settings" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"ai_budget_usd" numeric(8, 2) DEFAULT 1 NOT NULL,
	CONSTRAINT "service_settings_one_row" CHECK ("service_settings"."id"),
	CONSTRAINT "service_settings_budget_range" CHECK ("service_settings"."ai_budget_usd" between 0 and 1000)
);
--> statement-breakpoint
ALTER TABLE "service_settings" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
INSERT INTO "service_settings" DEFAULT VALUES;
--> statement-breakpoint
-- What the owner of the service sees and changes. The app still sees one customer
-- at a time: these functions run as their owner, and each asks for itself who
-- wants to know. None of them gives anything out of a bill or a message.
CREATE FUNCTION private.is_service_owner() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT FROM public.service_owners o
    JOIN public.user_identities i ON i.channel = o.channel AND i.external_id = o.external_id
    WHERE i.user_id = private.current_user_id()
  )
$$;
--> statement-breakpoint
CREATE FUNCTION private.require_service_owner() RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_service_owner() THEN
    RAISE EXCEPTION 'only for the owner of the service' USING ERRCODE = 'insufficient_privilege';
  END IF;
END $$;
--> statement-breakpoint
-- Days begin at midnight in Thailand. Only for the functions below.
CREATE FUNCTION private.ai_budget_today(OUT day date, OUT spent numeric, OUT budget numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT t.day,
    (SELECT coalesce(sum(u.cost_usd), 0) FROM public.ai_usage u
     WHERE u.created_at >= t.day::timestamp AT TIME ZONE 'Asia/Bangkok'),
    (SELECT s.ai_budget_usd FROM public.service_settings s)
  FROM (SELECT (now() AT TIME ZONE 'Asia/Bangkok')::date AS day) t
$$;
--> statement-breakpoint
-- Tells everybody yes or no, and nobody how much.
CREATE FUNCTION private.is_ai_budget_used() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT b.spent >= b.budget FROM private.ai_budget_today() b $$;
--> statement-breakpoint
-- What the owner has to be told and has not been yet. Only for our own jobs.
CREATE FUNCTION private.ai_alerts_due()
RETURNS TABLE (day date, level int, spent float8, budget float8, channel text, external_id text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT b.day, l.level, b.spent::float8, b.budget::float8, o.channel::text, o.external_id
  FROM private.ai_budget_today() b
  CROSS JOIN LATERAL (SELECT CASE WHEN b.spent >= b.budget THEN 100 ELSE 80 END AS level) l
  CROSS JOIN public.service_owners o
  WHERE current_setting('app.queue', true) = 'on'
    AND b.budget > 0 AND b.spent >= b.budget * 0.8
    AND NOT EXISTS (
      SELECT FROM public.service_alerts a
      WHERE a.day = b.day AND a.level >= l.level AND a.ai_budget_usd = b.budget
    )
$$;
--> statement-breakpoint
CREATE FUNCTION private.ai_alert_sent(alert_day date, alert_level int, alert_budget float8) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF current_setting('app.queue', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'only for our own jobs' USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO public.service_alerts (day, level, ai_budget_usd) VALUES (alert_day, alert_level, alert_budget)
  ON CONFLICT DO NOTHING;
END $$;
--> statement-breakpoint
CREATE FUNCTION private.service_customers(month_start timestamptz) RETURNS TABLE (
  id uuid, name text, status text, delete_after timestamptz, quota int, used int,
  created_at timestamptz, last_entry_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT b.id, b.name, b.status::text, b.delete_after, b.monthly_quota,
    (SELECT count(*)::int FROM public.ai_usage u
     WHERE u.business_id = b.id AND u.outcome = 'saved' AND u.created_at >= month_start),
    b.created_at,
    (SELECT max(t.created_at) FROM public.transactions t WHERE t.business_id = b.id)
  FROM public.businesses b WHERE private.is_service_owner()
  ORDER BY b.created_at DESC, b.id
$$;
--> statement-breakpoint
CREATE FUNCTION private.service_ai_costs(since timestamptz)
RETURNS TABLE (day date, model text, outcome text, calls int, cost_usd float8)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT (u.created_at AT TIME ZONE 'Asia/Bangkok')::date, u.model, u.outcome, count(*)::int, sum(u.cost_usd)::float8
  FROM public.ai_usage u WHERE private.is_service_owner() AND u.created_at >= since
  GROUP BY 1, 2, 3 ORDER BY 1, 2, 3
$$;
--> statement-breakpoint
CREATE FUNCTION private.service_budget() RETURNS TABLE (spent float8, budget float8)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT b.spent::float8, b.budget::float8 FROM private.ai_budget_today() b WHERE private.is_service_owner() $$;
--> statement-breakpoint
-- What kind of message it was and what went wrong, never what it said or who sent it.
CREATE FUNCTION private.service_stuck_work() RETURNS TABLE (
  id uuid, business_name text, kind text, failed boolean, error text, attempts int, created_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT e.id, b.name, e.payload ->> 'kind', e.status = 'failed', e.last_error, e.attempts::int, e.created_at
  FROM public.inbound_events e LEFT JOIN public.businesses b ON b.id = coalesce(e.business_id, (
    SELECT m.business_id FROM public.user_identities i JOIN public.memberships m ON m.user_id = i.user_id
    WHERE i.channel = e.channel AND i.external_id = e.sender_id LIMIT 1
  ))
  WHERE private.is_service_owner() AND (
    (e.status = 'failed' AND e.created_at > now() - interval '30 days')
    OR (e.status = 'pending' AND e.created_at < now() - interval '15 minutes')
  )
  ORDER BY e.created_at DESC LIMIT 50
$$;
--> statement-breakpoint
-- Codes that nobody has used yet, and who is waiting for one.
CREATE FUNCTION private.service_open_invites() RETURNS TABLE (
  id uuid, code text, waiting boolean, name text, contact text, created_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT i.id, i.code, i.user_id IS NOT NULL, i.name, i.contact, i.created_at
  FROM public.invites i WHERE private.is_service_owner() AND i.used_at IS NULL
  ORDER BY i.created_at, i.id
$$;
--> statement-breakpoint
-- False when there is no such business.
CREATE FUNCTION private.service_change_customer(business uuid, new_quota int, new_status text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  old public.businesses;
  changed jsonb := '{}';
BEGIN
  PERFORM private.require_service_owner();
  SELECT * INTO old FROM public.businesses b WHERE b.id = business FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF new_quota IS DISTINCT FROM old.monthly_quota AND new_quota IS NOT NULL THEN
    changed := changed || jsonb_build_object('monthlyQuota', jsonb_build_object('from', old.monthly_quota, 'to', new_quota));
  END IF;
  IF new_status IS DISTINCT FROM old.status::text AND new_status IS NOT NULL THEN
    changed := changed || jsonb_build_object('status', jsonb_build_object('from', old.status, 'to', new_status));
  END IF;
  IF changed = '{}' THEN RETURN true; END IF;
  UPDATE public.businesses b SET
    monthly_quota = coalesce(new_quota, b.monthly_quota),
    status = coalesce(new_status::public.account_status, b.status)
  WHERE b.id = business;
  -- Without a name: the owner of the service is not one of their people.
  INSERT INTO public.audit_log (business_id, action, changes) VALUES (business, 'changed_by_service', changed);
  RETURN true;
END $$;
--> statement-breakpoint
-- A new code, for somebody who is waiting or for anybody. False when that
-- person has one already or waits no longer.
CREATE FUNCTION private.service_give_invite(new_code text, waiting uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM private.require_service_owner();
  IF waiting IS NULL THEN
    INSERT INTO public.invites (code) VALUES (new_code);
    RETURN true;
  END IF;
  UPDATE public.invites i SET code = new_code WHERE i.id = waiting AND i.code IS NULL AND i.used_at IS NULL;
  RETURN FOUND;
END $$;
--> statement-breakpoint
-- The code stops working. Whoever is waiting goes on waiting. False when it was used.
CREATE FUNCTION private.service_take_back_invite(invite uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM private.require_service_owner();
  UPDATE public.invites i SET code = NULL WHERE i.id = invite AND i.used_at IS NULL AND i.user_id IS NOT NULL;
  IF FOUND THEN RETURN true; END IF;
  DELETE FROM public.invites i WHERE i.id = invite AND i.used_at IS NULL AND i.user_id IS NULL;
  RETURN FOUND;
END $$;
--> statement-breakpoint
CREATE FUNCTION private.service_set_budget(new_budget float8) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM private.require_service_owner();
  UPDATE public.service_settings SET ai_budget_usd = new_budget;
END $$;
--> statement-breakpoint
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.is_service_owner(), private.is_ai_budget_used(), private.ai_alerts_due(),
  private.ai_alert_sent(date, int, float8), private.service_customers(timestamptz), private.service_ai_costs(timestamptz),
  private.service_budget(), private.service_stuck_work(), private.service_open_invites(),
  private.service_change_customer(uuid, int, text), private.service_give_invite(text, uuid),
  private.service_take_back_invite(uuid), private.service_set_budget(float8) TO app;
