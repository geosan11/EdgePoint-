-- EdgePoint+ MVP data plane
-- Migration: 20261209_06_mvp_live_board.sql
-- Description:
--   1. fixtures: carry the multi-book board the app renders directly (no mock data on core screens).
--   2. model_predictions: allow the 'Draw' selection used by 3-way football moneylines.
--   3. pick_record: link each public pick to its fixture/market so the ingest job can settle it
--      from final scores, and support push/void results.
--   4. ingest_runs: one row per scheduled ingest, for monitoring cost and failures.
--   5. Seed the leagues the default ingest pulls (fixtures.league_id is a foreign key).
-- Safe to re-run.

-- 1. Fixture board -------------------------------------------------------------
-- data_source defaults to 'sample' so any rows from seed_mock_data.sql stay labelled as samples;
-- the ingest job always writes 'live'.
ALTER TABLE public.fixtures
    ADD COLUMN IF NOT EXISTS league_name TEXT,
    ADD COLUMN IF NOT EXISTS markets JSONB,          -- best price per side across books
    ADD COLUMN IF NOT EXISTS book_odds JSONB,        -- { bookKey: { moneyline, spread, total } } at the consensus line
    ADD COLUMN IF NOT EXISTS model_edge JSONB,       -- best no-vig edge on the game, or null
    ADD COLUMN IF NOT EXISTS data_source TEXT NOT NULL DEFAULT 'sample' CHECK (data_source IN ('live', 'sample')),
    ADD COLUMN IF NOT EXISTS odds_updated_at TIMESTAMPTZ;

-- 2. Draw selection is free text already; document the allowed set for game markets
COMMENT ON COLUMN public.model_predictions.selection IS 'Over | Under | Home | Away | Draw | Yes | No';

-- 3. Track record settlement fields --------------------------------------------
ALTER TABLE public.pick_record
    ADD COLUMN IF NOT EXISTS prediction_key TEXT,
    ADD COLUMN IF NOT EXISTS fixture_id TEXT,
    ADD COLUMN IF NOT EXISTS sport_key TEXT,
    ADD COLUMN IF NOT EXISTS market_key TEXT CHECK (market_key IN ('moneyline', 'spread', 'total')),
    ADD COLUMN IF NOT EXISTS side TEXT CHECK (side IN ('home', 'away', 'draw', 'over', 'under')),
    ADD COLUMN IF NOT EXISTS line NUMERIC(6, 2),
    ADD COLUMN IF NOT EXISTS commence_time TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS settled_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS idx_pick_record_prediction_key ON public.pick_record (prediction_key);
CREATE INDEX IF NOT EXISTS idx_pick_record_pending ON public.pick_record (result, commence_time);

ALTER TABLE public.pick_record DROP CONSTRAINT IF EXISTS pick_record_result_check;
ALTER TABLE public.pick_record
    ADD CONSTRAINT pick_record_result_check CHECK (result IN ('won', 'lost', 'push', 'void', 'pending'));

-- 4. Ingest run log (service role only) ------------------------------------------
CREATE TABLE IF NOT EXISTS public.ingest_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    started_at TIMESTAMPTZ NOT NULL,
    finished_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    mode TEXT NOT NULL,
    fixtures_count INTEGER NOT NULL DEFAULT 0,
    predictions_count INTEGER NOT NULL DEFAULT 0,
    picks_settled INTEGER NOT NULL DEFAULT 0,
    odds_requests_remaining INTEGER,
    error TEXT
);
CREATE INDEX IF NOT EXISTS idx_ingest_runs_started ON public.ingest_runs (started_at DESC);
ALTER TABLE public.ingest_runs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Service role manages ingest_runs" ON public.ingest_runs;
CREATE POLICY "Service role manages ingest_runs"
ON public.ingest_runs FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 5. Leagues pulled by the default ODDS_SPORTS ----------------------------------
INSERT INTO public.sports_leagues (id, name, sport, region, active) VALUES
('basketball_nba', 'NBA', 'basketball', 'North America', true),
('basketball_ncaab', 'NCAA Basketball', 'basketball', 'North America', true),
('basketball_euroleague', 'EuroLeague', 'basketball', 'Europe', true),
('soccer_epl', 'Premier League', 'football', 'Europe', true),
('soccer_spain_la_liga', 'La Liga', 'football', 'Europe', true),
('soccer_uefa_champs_league', 'UEFA Champions League', 'football', 'Europe', true)
ON CONFLICT (id) DO NOTHING;

-- Upcoming-board query used by the app
CREATE INDEX IF NOT EXISTS idx_predictions_commence ON public.model_predictions (commence_time);
