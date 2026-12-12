"""
EdgePoint+ Backend Configuration
Handles environment variables, API keys, database settings, and modeling thresholds.
"""

from typing import Optional
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field, field_validator


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore"
    )

    # Project Info
    APP_NAME: str = "EdgePoint+ Quantitative Engine"
    ENVIRONMENT: str = "development"
    DEBUG: bool = True

    # Supabase Configuration
    SUPABASE_URL: Optional[str] = Field(default=None, description="Supabase project URL")
    SUPABASE_KEY: Optional[str] = Field(default=None, description="Supabase key (legacy name; prefer SUPABASE_SERVICE_ROLE_KEY)")
    SUPABASE_SERVICE_ROLE_KEY: Optional[str] = Field(
        default=None,
        description="Supabase service role key. The ingest job writes fixtures, odds, predictions and "
                    "the track record, which RLS only allows for service_role. Server-side only -- "
                    "never ship it in the mobile app."
    )
    
    # Sports API Configuration
    THE_ODDS_API_KEY: Optional[str] = Field(default=None, description="API Key for The Odds API")
    ODDS_SPORTS: str = Field(
        default="basketball_nba,basketball_ncaab,basketball_euroleague,soccer_epl,soccer_spain_la_liga,soccer_uefa_champs_league",
        description="Comma-separated The Odds API sport keys pulled by each ingest run. Each costs "
                    "(markets x regions) credits per run, so trim this on the free plan."
    )
    ODDS_REGIONS: str = Field(
        default="eu",
        description="The Odds API regions. 'eu' includes Pinnacle (the sharp anchor for fair prices) "
                    "and most books Nigerians can compare against. Each extra region multiplies cost."
    )
    ODDS_MARKETS: str = Field(default="h2h,spreads,totals", description="The Odds API markets to pull.")
    FETCH_SCORES: bool = Field(
        default=True,
        description="Fetch final scores (2 credits per sport, only for sports with pending picks) to "
                    "settle the public Track Record."
    )
    API_FOOTBALL_KEY: Optional[str] = Field(default=None, description="API Key for API-Football / API-Sports")
    
    # Execution & Pipeline Modes
    # If MOCK_MODE is True or API keys are not supplied, the system automatically uses
    # realistic synthetic fixtures and odds boards for zero-cost offline development.
    MOCK_MODE: bool = Field(default=True, description="Enable simulated live data without calling external paid APIs")
    POLL_INTERVAL_MINUTES: int = Field(default=15, description="Minutes between automated data polling cycles")

    # Edge Modeling Thresholds
    MIN_EV_PERCENTAGE: float = Field(default=3.0, description="Minimum +EV percentage to qualify as a model pick")
    MIN_EDGE_SCORE: float = Field(default=70.0, description="Minimum EdgeScore (0-100) to recommend to users")
    
    # Local-book pricing honesty (rules engine v2). The Odds API carries no Nigerian
    # books, so a local price is either a direct quote (when a LOCAL_BOOK_KEYS book is
    # in the feed) or the best comparison price x LOCAL_BOOK_HAIRCUT, always tagged
    # price_source="estimated_haircut" -- never shown as a live local quote.
    LOCAL_BOOK_NAME: str = Field(default="SportyBet", description="Local book named in price notes.")
    LOCAL_BOOK_KEYS: str = Field(default="sportybet", description="Comma-separated book keys that count as direct local quotes.")
    LOCAL_BOOK_HAIRCUT: float = Field(default=0.95, ge=0.5, le=1.0, description="Estimated local price = best comparison price x this (SportyBet pays ~3-6% less).")
    MIN_LOCAL_EDGE_PCT: float = Field(default=0.0, description="A leg's model edge at the local reference price must be at least this to enter an analysis set.")
    LINE_SNAPSHOT_DB_PATH: Optional[str] = Field(
        default=None,
        description="SQLite file for opening-line snapshots when Supabase isn't used (local/dev). "
                    "Live runs with Supabase use the line_openers table (migration 11)."
    )

    # Optional read-only historical database on the analysis box (see sportsdb_context.py).
    SPORTS_DB_PATH: Optional[str] = Field(default=None, description="Path to sports.db (e.g. /workspace/sportsdata/sports.db). Unset or missing = skipped.")
    SPORTS_DB_MAX_STALE_DAYS: int = Field(default=7, description="Ignore a team's last-N games if its latest game is older than this.")
    SPORTS_DB_INJURY_MAX_AGE_HOURS: int = Field(default=36, description="Ignore an injury snapshot older than this (treated as unknown).")

    # Free Tier Gating
    FREE_TIER_DAILY_PICKS: int = Field(default=2, description="Number of teaser picks accessible to non-paying users daily")

    # ML Model Blending (backend/ml_pipeline/)
    ML_BLEND_ENABLED: bool = Field(
        default=False,
        description="Master switch for blending the trained football_xgb model's probability "
                     "into predictions. Off by default -- turn on only once a model trained on "
                     "real (non-synthetic) historical data has been validated out-of-sample."
    )
    ML_BLEND_WEIGHT: float = Field(
        default=0.3,
        ge=0.0,
        le=1.0,
        description="Weight given to the ML model's probability vs. the analytical heuristic "
                     "when ML_BLEND_ENABLED is True. Starts conservative (favoring the proven "
                     "heuristic) until the model demonstrates real edge on held-out data."
    )

    # Historical Data Pipeline (backend/historical_data/)
    FOOTBALL_DATA_CO_UK_BASE_URL: str = Field(
        default="https://www.football-data.co.uk/mmz4281",
        description="Base URL for football-data.co.uk historical season CSVs. NOTE: this "
                     "free, no-auth source has no explicit commercial-use license found (only "
                     "source credits, no terms of use) -- confirm with the site owner before "
                     "this pipeline's output ever influences live, paying-subscriber "
                     "predictions. Safe for internal backtesting/model-validation in the "
                     "meantime."
    )
    HISTORICAL_DATA_LEAGUES: str = Field(
        default="E0",
        description="Comma-separated football-data.co.uk league codes to fetch (E0 = EPL). "
                     "Scoped to EPL only for now; multi-league is a future extension."
    )
    HISTORICAL_DATA_START_SEASON: int = Field(
        default=1993,
        description="Earliest season start-year to fetch (1993 = 1993/94, the first EPL "
                     "season in football-data.co.uk's archive)."
    )
    HISTORICAL_DATA_END_SEASON: Optional[int] = Field(
        default=None,
        description="Latest season start-year to fetch (None = auto-detect the current "
                     "season). Set explicitly to freeze a dataset snapshot for reproducible "
                     "backtests."
    )
    HISTORICAL_DATA_CACHE_DIR: str = Field(
        default="data/raw/football_data_co_uk",
        description="Directory (relative to backend/) for cached season CSVs. Lives under "
                     "backend/data/, already excluded by .gitignore."
    )
    HISTORICAL_DATA_PROCESSED_DIR: str = Field(
        default="data/processed",
        description="Directory (relative to backend/) for the assembled historical dataset CSV."
    )
    HISTORICAL_ROLLING_WINDOWS: str = Field(
        default="3,5,10",
        description="Comma-separated rolling-form window sizes (in matches) for pre-match form."
    )
    HISTORICAL_MIN_ROLLING_WINDOW_REQUIRED: int = Field(
        default=5,
        description="Minimum rolling window that must have sufficient prior-match history for "
                     "a row to be kept in the training dataset; rows lacking this many prior "
                     "matches for either team are dropped, never imputed."
    )
    HISTORICAL_DATA_REQUEST_DELAY_SECONDS: float = Field(
        default=1.0,
        description="Delay between sequential football-data.co.uk downloads. This host has "
                     "been observed returning HTTP 429 after only a handful of rapid requests "
                     "-- fetch sequentially, never in parallel."
    )

    # API / CORS
    INTERNAL_API_KEY: Optional[str] = Field(
        default=None,
        description="When set, /api/predictions, /api/parlay/daily and /api/analysis-sets require this value in "
                     "the X-API-Key header to receive Pro-tier data; callers without it only "
                     "see free-tier picks. Leave unset for local/dev use (fully open, matching "
                     "MOCK_MODE's zero-config experience) -- set it before exposing this API "
                     "beyond trusted internal callers, since the mobile app itself talks to "
                     "Supabase directly and its RLS policies are the real per-user gate."
    )
    CRON_SECRET: Optional[str] = Field(
        default=None,
        description="Shared secret for POST/GET /api/cron/ingest and POST /api/run-pipeline. Send it as "
                    "'Authorization: Bearer <secret>' (Vercel Cron does this automatically). When unset "
                    "and MOCK_MODE is off, those endpoints refuse to run so nobody can burn API credits."
    )
    ALLOWED_ORIGINS: str = Field(
        default="*",
        description="Comma-separated list of allowed CORS origins for the REST API. "
                     "Leave as '*' for local development only; set to your app's real "
                     "origin(s) in production so credentialed requests are permitted."
    )


    @field_validator("ODDS_SPORTS", "ODDS_REGIONS", "ODDS_MARKETS", mode="before")
    @classmethod
    def _blank_means_default(cls, value, info):
        # CI/CD often passes unset variables as empty strings; treat those as "use the default".
        if value is None or (isinstance(value, str) and not value.strip()):
            return cls.model_fields[info.field_name].default
        return value

    @property
    def supabase_write_key(self) -> Optional[str]:
        return self.SUPABASE_SERVICE_ROLE_KEY or self.SUPABASE_KEY


settings = Settings()
