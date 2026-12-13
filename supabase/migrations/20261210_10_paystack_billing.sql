-- EdgePoint+ Paystack Web Billing & 14-Day Card-First Trial
-- Migration: 20261210_10_paystack_billing.sql

CREATE TABLE IF NOT EXISTS public.billing_subscriptions (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    provider TEXT NOT NULL DEFAULT 'paystack',
    plan TEXT CHECK (plan IN ('weekly', 'annual')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'trialing', 'active', 'past_due', 'canceled', 'free')),
    paystack_customer_code TEXT,
    paystack_subscription_code TEXT UNIQUE,
    paystack_email_token TEXT,
    paystack_authorization_code TEXT,
    card_brand TEXT,
    card_last4 TEXT,
    trial_started_at TIMESTAMPTZ,
    trial_ends_at TIMESTAMPTZ,
    trial_used_at TIMESTAMPTZ,
    current_period_end TIMESTAMPTZ,
    cancel_at_period_end BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_billing_subscriptions_customer_code
    ON public.billing_subscriptions(paystack_customer_code);

CREATE TABLE IF NOT EXISTS public.billing_checkouts (
    reference TEXT PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    plan TEXT NOT NULL CHECK (plan IN ('weekly', 'annual')),
    purpose TEXT NOT NULL CHECK (purpose IN ('trial', 'paid')),
    amount_kobo INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed', 'rejected')),
    refund_status TEXT,
    error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_billing_checkouts_user_id
    ON public.billing_checkouts(user_id);

CREATE TABLE IF NOT EXISTS public.billing_trial_cards (
    signature TEXT PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.billing_events (
    id TEXT PRIMARY KEY,
    event TEXT NOT NULL,
    payload JSONB NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    processed_at TIMESTAMPTZ,
    error TEXT
);

-- Enable Row-Level Security on all billing tables
ALTER TABLE public.billing_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_checkouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_trial_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_events ENABLE ROW LEVEL SECURITY;

-- Restrict table privileges for anon/authenticated; paystack_email_token and
-- paystack_authorization_code must never be readable by authenticated clients.
REVOKE ALL ON public.billing_subscriptions FROM anon, authenticated;
GRANT SELECT (
    user_id,
    plan,
    status,
    card_brand,
    card_last4,
    trial_started_at,
    trial_ends_at,
    current_period_end,
    cancel_at_period_end,
    created_at,
    updated_at
) ON public.billing_subscriptions TO authenticated;

REVOKE ALL ON public.billing_checkouts FROM anon, authenticated;
GRANT SELECT ON public.billing_checkouts TO authenticated;

REVOKE ALL ON public.billing_trial_cards FROM anon, authenticated;
REVOKE ALL ON public.billing_events FROM anon, authenticated;

-- RLS Policies (idempotent)
DROP POLICY IF EXISTS "Users can view own billing subscription" ON public.billing_subscriptions;
CREATE POLICY "Users can view own billing subscription"
ON public.billing_subscriptions
FOR SELECT
TO authenticated
USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Service role manages billing subscriptions" ON public.billing_subscriptions;
CREATE POLICY "Service role manages billing subscriptions"
ON public.billing_subscriptions
FOR ALL
TO service_role
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS "Users can view own billing checkouts" ON public.billing_checkouts;
CREATE POLICY "Users can view own billing checkouts"
ON public.billing_checkouts
FOR SELECT
TO authenticated
USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Service role manages billing checkouts" ON public.billing_checkouts;
CREATE POLICY "Service role manages billing checkouts"
ON public.billing_checkouts
FOR ALL
TO service_role
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS "Service role manages billing trial cards" ON public.billing_trial_cards;
CREATE POLICY "Service role manages billing trial cards"
ON public.billing_trial_cards
FOR ALL
TO service_role
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS "Service role manages billing events" ON public.billing_events;
CREATE POLICY "Service role manages billing events"
ON public.billing_events
FOR ALL
TO service_role
USING (true)
WITH CHECK (true);
