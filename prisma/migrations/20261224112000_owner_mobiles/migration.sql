-- The mobile number the owner of a shop gave for it, at sign-up or under Setup, Team (decision 377), so
-- that Khayt's team can reach them from the console: of the owner app_admin_shops() names, and nobody
-- else in the shop. Beside that function, not in it: the version before goes on calling it as it is
-- (decision 370). It runs as the database's owner, as that one does (migration "visits").
CREATE FUNCTION app_owner_mobiles(only_shop uuid)
  RETURNS TABLE (shop_id uuid, user_id uuid, mobile text)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp
  AS $$
    SELECT o.tenant_id, o.user_id, o.mobile
      FROM (
        SELECT DISTINCT ON (s.tenant_id) s.tenant_id, s.user_id, s.mobile
          FROM public.staff s
         WHERE s.role = 'owner' AND (only_shop IS NULL OR s.tenant_id = only_shop)
         ORDER BY s.tenant_id, s.active DESC, s.created_at, s.id
      ) o
     WHERE o.mobile IS NOT NULL
  $$;

-- Only the app role may call it: scripts/db-setup.ts grants it.
REVOKE ALL ON FUNCTION app_owner_mobiles(uuid) FROM PUBLIC;
