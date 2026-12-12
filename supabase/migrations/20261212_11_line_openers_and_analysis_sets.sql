-- Rules engine v2: opening-line snapshots and analysis sets.
--
-- line_openers: the first consensus line EdgePoint saw for each fixture / market /
-- period, plus the latest one. Powers the 3+ point total-move veto and the 4+ point
-- spread-collapse veto across ingest runs. "Opening" = first seen by EdgePoint.
-- analysis_sets: one row per slate date with the Core Analysis Set, the optional
-- High-Variance Set and the rule-dropped picks (JSON payload). Analysis only.

CREATE TABLE IF NOT EXISTS public.line_openers (
    fixture_id      TEXT NOT NULL,
    market_key      TEXT NOT NULL CHECK (market_key IN ('spread', 'total')),
    period          TEXT NOT NULL CHECK (period IN ('full', '1h', '1q')),
    opening_line    NUMERIC(6, 2),
    opening_prices  JSONB,
    opened_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    current_line    NUMERIC(6, 2),
    current_prices  JSONB,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (fixture_id, market_key, period)
);
CREATE INDEX IF NOT EXISTS idx_line_openers_opened_at ON public.line_openers (opened_at);

ALTER TABLE public.line_openers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Line openers are readable by everyone" ON public.line_openers;
CREATE POLICY "Line openers are readable by everyone"
ON public.line_openers FOR SELECT USING (true);
DROP POLICY IF EXISTS "Service role full access on line_openers" ON public.line_openers;
CREATE POLICY "Service role full access on line_openers"
ON public.line_openers FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.analysis_sets (
    slate_date     TEXT PRIMARY KEY,
    rules_version  TEXT NOT NULL,
    payload        JSONB NOT NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.analysis_sets ENABLE ROW LEVEL SECURITY;
-- Pro-only content, same gate as Pro curated_parlays; writes are service_role only.
DROP POLICY IF EXISTS "Analysis sets visible to active subscribers" ON public.analysis_sets;
CREATE POLICY "Analysis sets visible to active subscribers"
ON public.analysis_sets FOR SELECT TO authenticated USING (public.is_active_subscriber());
DROP POLICY IF EXISTS "Service role full access on analysis_sets" ON public.analysis_sets;
CREATE POLICY "Service role full access on analysis_sets"
ON public.analysis_sets FOR ALL TO service_role USING (true) WITH CHECK (true);
