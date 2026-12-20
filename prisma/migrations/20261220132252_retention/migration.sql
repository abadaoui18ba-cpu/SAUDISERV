-- Retention (PDPL; src/domain/retention.ts): every night the worker applies the rule shop by shop,
-- inside each shop's own context. The app role sees one shop at a time and can't delete from the
-- access log, so two functions do what it can't, and nothing more:
--
-- app_shop_ids() lists the shops' ids, so the job knows where to go. Nothing else about a shop.
-- app_forget_old_access_logs() deletes the current shop's access-log entries older than two years.
--   The period is fixed here, so the app can never use it to remove recent entries.
--
-- Both run as the role that owns the tables (the one running this migration). Row-level security
-- is forced on the owner too, unless it is a superuser: shops_for_jobs lets the owner, and only the
-- owner, read every shop's row, which app_shop_ids() needs. The access log keeps its usual policy:
-- the delete only reaches the shop whose context is set.

CREATE POLICY shops_for_jobs ON "tenants" FOR SELECT TO CURRENT_USER USING (true);

CREATE FUNCTION app_shop_ids() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp
  AS $$ SELECT id FROM public.tenants ORDER BY id $$;

CREATE FUNCTION app_forget_old_access_logs() RETURNS integer
  LANGUAGE sql VOLATILE SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp
  AS $$
    WITH gone AS (
      DELETE FROM public.access_logs
       WHERE tenant_id = public.app_current_tenant() AND at < now() - interval '2 years'
      RETURNING 1
    )
    SELECT count(*)::integer FROM gone
  $$;

-- Only the app role may call them: scripts/db-setup.ts grants it.
REVOKE ALL ON FUNCTION app_shop_ids() FROM PUBLIC;
REVOKE ALL ON FUNCTION app_forget_old_access_logs() FROM PUBLIC;
