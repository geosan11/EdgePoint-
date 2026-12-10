-- EdgePoint+ lock down the RevenueCat RPC
-- Migration: 20261209_08_lock_revenuecat_rpc.sql
-- Description: process_revenuecat_event() is SECURITY DEFINER and grants Pro. With default
-- grants, anyone holding the public anon key could call it via /rest/v1/rpc and upgrade any
-- account. Only the server (service_role) may call it; the RevenueCat webhook must send the
-- service-role key in its Authorization header. Safe to re-run.

REVOKE EXECUTE ON FUNCTION public.process_revenuecat_event(JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_revenuecat_event(JSONB) TO service_role;
