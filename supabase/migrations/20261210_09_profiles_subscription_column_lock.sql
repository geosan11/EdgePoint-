-- EdgePoint+ Security Hardening: Lock subscription columns on public.profiles
-- Migration: 20261210_09_profiles_subscription_column_lock.sql
--
-- Why: The existing RLS policy "Users can update own profile" checks only
-- (id = auth.uid()), which allows authenticated users to UPDATE any column on
-- their own row, including subscription_tier and subscription_status, and
-- self-grant Pro access. We restrict column-level UPDATE privileges for
-- authenticated users to profile display fields only, and add a BEFORE UPDATE
-- trigger as defence in depth.

REVOKE UPDATE ON public.profiles FROM anon, authenticated;
GRANT UPDATE (full_name, avatar_url, updated_at) ON public.profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_profile_subscription_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  jwt_role TEXT := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    auth.role()
  );
  is_super BOOLEAN := false;
BEGIN
  SELECT rolsuper INTO is_super
  FROM pg_roles
  WHERE rolname = current_user;

  IF COALESCE(is_super, false) OR current_user = 'postgres' OR jwt_role = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF NEW.subscription_tier IS DISTINCT FROM OLD.subscription_tier
     OR NEW.subscription_status IS DISTINCT FROM OLD.subscription_status
     OR NEW.subscription_period_end IS DISTINCT FROM OLD.subscription_period_end
     OR NEW.revenuecat_app_user_id IS DISTINCT FROM OLD.revenuecat_app_user_id THEN
    RAISE EXCEPTION 'Only service_role may modify subscription fields on public.profiles';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_subscription_columns ON public.profiles;
CREATE TRIGGER trg_guard_profile_subscription_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_profile_subscription_columns();
