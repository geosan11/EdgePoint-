-- EdgePoint+ security and performance hardening
-- Migration: 20261209_07_security_hardening.sql
-- Description: Resolves Supabase advisor findings without changing app behaviour.
--   1. Pin search_path on SECURITY DEFINER functions.
--   2. handle_new_user() is a trigger function only: remove RPC access. The
--      on_auth_user_created trigger keeps working (EXECUTE is not checked when a trigger fires).
--   3. is_active_subscriber() is used by the Pro RLS policies for the authenticated role,
--      so it stays executable by authenticated; anon/public never need it.
--   4. Wrap auth.uid() in (select ...) so RLS evaluates it once per query, not per row.
--   5. Cover foreign keys used by the app's joins/filters.
-- Safe to re-run.

-- 1. search_path
ALTER FUNCTION public.handle_new_user() SET search_path = public;
ALTER FUNCTION public.is_active_subscriber() SET search_path = public;

-- 2. Trigger-only function: no direct execution by API roles
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- 3. Subscriber check: needed by authenticated RLS policies only
REVOKE EXECUTE ON FUNCTION public.is_active_subscriber() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_active_subscriber() TO authenticated, service_role;

-- 4. Per-query auth.uid() in user-owned row policies
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile"
ON public.profiles FOR SELECT TO authenticated
USING (id = (select auth.uid()));

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile"
ON public.profiles FOR UPDATE TO authenticated
USING (id = (select auth.uid()))
WITH CHECK (id = (select auth.uid()));

DROP POLICY IF EXISTS "Users can manage own saved slips" ON public.user_saved_slips;
CREATE POLICY "Users can manage own saved slips"
ON public.user_saved_slips FOR ALL TO authenticated
USING (user_id = (select auth.uid()))
WITH CHECK (user_id = (select auth.uid()));

-- 5. Foreign-key indexes
CREATE INDEX IF NOT EXISTS idx_line_movements_fixture ON public.line_movements (fixture_id);
CREATE INDEX IF NOT EXISTS idx_predictions_league ON public.model_predictions (league_id);
