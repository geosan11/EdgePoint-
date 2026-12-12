"""
EdgePoint+ Ingestion & Pipeline Orchestrator
Coordinates:
1. Polling fixtures and odds feeds (The Odds API / Mock)
2. Running quantitative modeling (game-market no-vig edges on live data; prop and
   Poisson models on the mock slate)
3. Applying the rules engine (hard vetoes + soft warnings, local-price honesty)
   and building the Core Analysis Set / High-Variance Set (analysis only)
4. Detecting EdgeRadar line divergences (mock slate)
5. Synchronizing one shared copy to Supabase (fixtures + odds board, odds
   snapshots, predictions, the public track record) and settling finished picks

Cost rule: this runs on a schedule (GitHub Actions / Vercel Cron). The app reads
the shared copy from Supabase; it never calls a paid API per user.
"""

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple
from uuid import NAMESPACE_URL, UUID, uuid5

from supabase import create_client, Client

from config import settings
from analysis_sets import build_analysis_sets
from game_markets import (
    MAX_PLAUSIBLE_EV_PCT,
    GameEdge,
    book_label,
    build_board,
    describe_edge,
    entry_key,
    extract_book_markets,
    game_edge_score,
)
from line_tracker import InMemoryLineStore, LineContext, LineTracker, SQLiteLineStore, SupabaseLineStore
from rules_engine import Candidate, LegVerdict, RuleConfig, evaluate_leg
from sportsdb_context import SportsDBContext
from math_engine import (
    BasketballPropModel,
    FootballMatchModel,
    calculate_edge_delta,
    calculate_edge_score,
    calculate_expected_value,
    calculate_parlay_metrics,
    decimal_to_american
)
from models import (
    AnalysisSlate,
    CuratedParlay,
    Fixture,
    LineMovement,
    MarketType,
    ModelPrediction,
    ParlayLeg,
    PredictionStatus,
    Selection,
    Sport,
    Tier
)
from odds_fetcher import LEAGUE_NAMES, OddsFetcher, league_name_for_key
from settlement import parse_final_score, settle

PREDICTION_NAMESPACE = uuid5(NAMESPACE_URL, "https://edgepoint.app/predictions")
SNAPSHOT_RETENTION_DAYS = 14

GAME_MARKET_TYPES = {
    "moneyline": MarketType.MONEYLINE,
    "spread": MarketType.SPREAD,
    "total": MarketType.MATCH_TOTAL,
    "btts": MarketType.BTTS,
}
SIDE_SELECTIONS = {
    "home": Selection.HOME,
    "away": Selection.AWAY,
    "draw": Selection.DRAW,
    "over": Selection.OVER,
    "under": Selection.UNDER,
    "yes": Selection.YES,
    "no": Selection.NO,
}
MARKET_KEYS_BY_TYPE = {
    MarketType.MONEYLINE: "moneyline",
    MarketType.SPREAD: "spread",
    MarketType.MATCH_TOTAL: "total",
    MarketType.BTTS: "btts",
}
# A local-price shortfall is a reason to keep a pick out of an analysis set, not
# to hide the cross-book comparison itself. Every other hard veto removes the pick.
SET_ONLY_VETOES = {"edge_gone_at_local_price"}


def rule_config() -> RuleConfig:
    return RuleConfig(local_haircut=settings.LOCAL_BOOK_HAIRCUT, min_local_edge_pct=settings.MIN_LOCAL_EDGE_PCT)


def local_book_keys() -> set:
    return {k.strip().lower() for k in settings.LOCAL_BOOK_KEYS.split(",") if k.strip()}


def local_quote_for_edge(raw: Dict[str, Dict[str, Any]], edge: GameEdge) -> Optional[float]:
    """A direct local-book price for exactly this side and line, if a local book is in the feed."""
    keys = local_book_keys()
    for book, markets in raw.items():
        if book.lower() not in keys:
            continue
        if edge.market_key == "moneyline":
            price = (markets.get("moneyline") or {}).get(edge.side)
        elif edge.market_key == "btts":
            price = (markets.get(entry_key("btts", edge.period)) or {}).get(edge.side)
        elif edge.market_key == "spread":
            m = markets.get(entry_key("spreads", edge.period)) or {}
            home_point = edge.line if edge.side == "home" else (-edge.line if edge.line is not None else None)
            price = m.get(edge.side) if m.get("home_point") == home_point else None
        elif edge.market_key == "total":
            m = markets.get(entry_key("totals", edge.period)) or {}
            price = m.get(edge.side) if m.get("point") == edge.line else None
        else:
            price = None
        if price:
            return float(price)
    return None
LEAGUE_REGIONS = {
    "basketball_nba": "North America",
    "basketball_ncaab": "North America",
    "basketball_wnba": "North America",
    "basketball_euroleague": "Europe",
    "basketball_nbl": "Oceania",
    "basketball_cba": "Asia",
    "basketball_pba": "Asia",
}


def prediction_key(fixture_id: str, market: str, selection: str, line: Optional[float], player: Optional[str] = None) -> str:
    """Stable identity for a pick, so re-running the ingest updates rather than duplicates it."""
    line_text = "" if line is None else f"{float(line):g}"
    return f"{fixture_id}|{market}|{player or ''}|{selection}|{line_text}"


def prediction_uuid(key: str) -> UUID:
    return uuid5(PREDICTION_NAMESPACE, key)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _match_title(fixture: Optional[Fixture], fixture_id: str, sport: Sport) -> str:
    if not fixture:
        return fixture_id
    if sport == Sport.BASKETBALL:
        return f"{fixture.away_team} @ {fixture.home_team}"
    return f"{fixture.home_team} vs {fixture.away_team}"


class PipelineOrchestrator:
    """
    Executes the analytical pipeline and keeps Supabase database synchronized.
    """

    def __init__(self):
        self.odds_fetcher = OddsFetcher(
            api_key=settings.THE_ODDS_API_KEY,
            mock_mode=settings.MOCK_MODE
        )
        self.supabase: Optional[Client] = None
        if settings.SUPABASE_URL and settings.supabase_write_key:
            try:
                self.supabase = create_client(settings.SUPABASE_URL, settings.supabase_write_key)
            except Exception as e:
                print(f"[Supabase] Could not initialize client: {e}")

        # In-memory storage for local caching & offline API serving
        self.cached_predictions: List[ModelPrediction] = []
        self.cached_parlays: List[CuratedParlay] = []
        self.cached_radar: List[LineMovement] = []
        self.cached_fixtures: List[Fixture] = []
        self.cached_analysis: Optional[AnalysisSlate] = None
        self.cached_line_contexts: Dict[str, LineContext] = {}
        # Chosen lazily on the first run (live + Supabase -> line_openers table;
        # LINE_SNAPSHOT_DB_PATH -> SQLite; otherwise in-memory). Tests may inject one.
        self.line_tracker: Optional[LineTracker] = None
        # Optional read-only sports.db enrichment (box-side only; None when unset/missing).
        self.sports_db: Optional[SportsDBContext] = SportsDBContext.from_settings(settings)

    def _ensure_line_tracker(self) -> LineTracker:
        if self.line_tracker is None:
            if self.supabase and self.is_live:
                store = SupabaseLineStore(self.supabase)
            elif settings.LINE_SNAPSHOT_DB_PATH:
                store = SQLiteLineStore(settings.LINE_SNAPSHOT_DB_PATH)
            else:
                store = InMemoryLineStore()
            self.line_tracker = LineTracker(store)
        return self.line_tracker

    @property
    def is_live(self) -> bool:
        return not self.odds_fetcher.mock_mode

    async def run_pipeline(self) -> Dict[str, Any]:
        """
        Executes a single end-to-end analytical cycle across all sports.
        """
        started_at = _utcnow()
        print(f"[{started_at.isoformat()}] Starting EdgePoint+ run ({'live' if self.is_live else 'mock'})...")
        fixtures, raw_data = await self.odds_fetcher.fetch_fixtures_and_odds()
        self.cached_fixtures = fixtures
        fixture_map: Dict[str, Fixture] = {f.id: f for f in fixtures}

        predictions: List[ModelPrediction] = []
        radar_events: List[LineMovement] = []

        # Opening-line tracking: first consensus line ever seen vs now, per fixture.
        line_error: Optional[str] = None
        live_events = [item for item in raw_data if "bookmakers" in item]
        contexts: Dict[str, LineContext] = {}
        if live_events:
            try:
                tracker = self._ensure_line_tracker()
                contexts = await asyncio.to_thread(tracker.observe_events, live_events)
            except Exception as e:  # a tracking failure must not stop the board
                line_error = str(e)
                print(f"[LineTracker] {e}")
        self.cached_line_contexts = contexts

        for item in raw_data:
            # Live The Odds API event: game markets across books.
            if "bookmakers" in item:
                fixture = fixture_map.get(item.get("id"))
                if fixture:
                    predictions.extend(self._process_game_event(item, fixture, contexts.get(fixture.id)))
                continue

            fixture_id = item.get("fixture_id")
            sport = item.get("sport")
            fixture = fixture_map.get(fixture_id)

            if sport == Sport.BASKETBALL:
                props = item.get("props", [])
                for p in props:
                    pred, radar = self._process_basketball_prop(fixture_id, p, fixture)
                    if pred:
                        predictions.append(pred)
                    if radar:
                        radar_events.append(radar)

            elif sport == Sport.FOOTBALL:
                metrics = item.get("match_metrics", {})
                preds, radars = self._process_football_match(fixture_id, metrics, fixture)
                predictions.extend(preds)
                radar_events.extend(radars)

        # Gate out picks that don't clear the configured EV / EdgeScore quality bar
        predictions = [
            p for p in predictions
            if p.ev_percentage >= settings.MIN_EV_PERCENTAGE and p.edge_score >= settings.MIN_EDGE_SCORE
        ]

        # Stable ids so each run updates the same rows instead of duplicating them
        for p in predictions:
            p.id = prediction_uuid(self._key_for(p))

        # Rules engine: hard vetoes, soft warnings, local-price honesty.
        verdicts = self._apply_rules(predictions, contexts)
        predictions = [
            p for p in predictions
            if not any(v.code not in SET_ONLY_VETOES for v in verdicts[str(p.id)].vetoes)
        ]
        predictions.sort(key=lambda x: (verdicts[str(x.id)].adjusted_score, x.edge_score), reverse=True)

        # Top N are the free teaser tier, the rest are pro
        for idx, pred in enumerate(predictions):
            pred.tier = Tier.FREE if idx < settings.FREE_TIER_DAILY_PICKS else Tier.PRO

        self.cached_predictions = predictions
        self.cached_radar = radar_events

        slate_date = _utcnow().strftime("%Y-%m-%d")
        analysis = build_analysis_sets(
            list(verdicts.values()), slate_date, rule_config(),
            line_contexts={fid: ctx.to_dict() for fid, ctx in contexts.items()},
        )
        self.cached_analysis = analysis
        curated_parlay = self._legacy_parlay(analysis)
        self.cached_parlays = [curated_parlay] if curated_parlay else []

        settled = 0
        sync_error: Optional[str] = None
        if self.supabase and self.is_live:
            try:
                settled = await asyncio.to_thread(
                    self._sync_to_supabase_blocking, fixtures, raw_data, predictions, curated_parlay, radar_events,
                    analysis,
                )
                settled += await self._settle_finished_picks()
                print("[Supabase] Synchronized shared board to database.")
            except Exception as e:  # keep the API/worker alive; record the failure
                sync_error = str(e)
                print(f"[Supabase] Sync error: {e}")
        elif self.supabase:
            print("[Supabase] MOCK_MODE: skipping sync so sample data never reaches the shared database.")

        summary = {
            "timestamp": _utcnow().isoformat(),
            "mode": "live" if self.is_live else "mock",
            "fixtures_count": len(fixtures),
            "predictions_count": len(predictions),
            "radar_events_count": len(radar_events),
            "parlay_generated": curated_parlay is not None,
            "core_set_legs": analysis.core.leg_count if analysis.core else 0,
            "high_variance_set_legs": analysis.high_variance.leg_count if analysis.high_variance else 0,
            "rule_dropped_count": len(analysis.dropped),
            "line_contexts_count": len(contexts),
            "line_tracking_error": line_error,
            "skipped_sports": list(getattr(self.odds_fetcher, "skipped_sports", []) or []),
            "sport_errors": dict(getattr(self.odds_fetcher, "sport_errors", {}) or {}),
            "picks_settled": settled,
            "odds_requests_remaining": self.odds_fetcher.requests_remaining,
            "error": sync_error,
        }
        if self.supabase and self.is_live:
            await asyncio.to_thread(self._log_run, started_at, summary)

        print(f"[{summary['timestamp']}] Pipeline completed: {len(fixtures)} fixtures, {len(predictions)} edges.")
        return summary

    @staticmethod
    def _key_for(p: ModelPrediction) -> str:
        return prediction_key(p.fixture_id, p.market_type.value, p.selection.value, p.line, p.player_name)

    def _process_game_event(
        self, event: Dict[str, Any], fixture: Fixture, line_ctx: Optional[LineContext] = None
    ) -> List[ModelPrediction]:
        """
        Builds the multi-book board for one live event, attaches it to the fixture
        row (markets / book_odds / model_edge) and returns one prediction per
        priced side. The caller applies the EV / EdgeScore quality gate.
        """
        board = build_board(event)
        raw_books = extract_book_markets(event)
        fixture.markets = board["markets"] or None
        fixture.book_odds = board["book_odds"] or None
        fixture.model_edge = board["model_edge"]
        fixture.odds_updated_at = _utcnow()

        if _aware(fixture.commence_time) <= _utcnow():
            return []  # never post a pick on a game that has started

        league_name = fixture.league_name or league_name_for_key(fixture.league_id)
        match_title = _match_title(fixture, fixture.id, fixture.sport)
        preds: List[ModelPrediction] = []
        for edge in board["edges"]:
            if edge.ev_pct > MAX_PLAUSIBLE_EV_PCT or edge.best_price <= 1.0:
                continue
            score = game_edge_score(edge, calculate_edge_score(edge.ev_pct))
            team = None
            if edge.side == "home":
                team = fixture.home_team
            elif edge.side == "away":
                team = fixture.away_team
            preds.append(ModelPrediction(
                fixture_id=fixture.id,
                sport=fixture.sport,
                league_id=fixture.league_id,
                league_name=league_name,
                match_title=match_title,
                commence_time=fixture.commence_time,
                market_type=GAME_MARKET_TYPES[edge.market_key],
                team_name=team,
                selection=SIDE_SELECTIONS[edge.side],
                line=edge.line,
                best_bookmaker=book_label(edge.best_book),
                sportsbook_odds=edge.best_price,
                american_odds=decimal_to_american(edge.best_price),
                implied_probability=round(1.0 / edge.best_price, 4),
                fair_odds=edge.fair_odds,
                model_probability=edge.fair_prob,
                ev_percentage=edge.ev_pct,
                edge_score=score,
                tier=Tier.PRO,
                analysis_notes={
                    "summary": describe_edge(edge),
                    "pick": edge.pick,
                    "market_key": edge.market_key,
                    "side": edge.side,
                    "fair_source": edge.source,
                    "books_compared": edge.books_compared,
                    "best_book_key": edge.best_book,
                    "sport_key": fixture.league_id,
                    "period": edge.period,
                    "direct_local_price": local_quote_for_edge(raw_books, edge),
                    "settleable": edge.period == "full",
                    "line_context": line_ctx.to_dict() if line_ctx else None,
                },
            ))
        return preds

    def _process_basketball_prop(
        self, fixture_id: str, prop: Dict[str, Any], fixture: Optional[Fixture] = None
    ) -> Tuple[Optional[ModelPrediction], Optional[LineMovement]]:
        """
        Projects basketball player prop lines, calculates EV and EdgeScore.
        """
        player = prop["player_name"]
        team = prop["team_name"]
        stat_type = prop["stat_type"]
        line = prop["line"]
        books: Dict[str, float] = prop["books"]

        # Calculate projected mean adjusted for pace & defense
        projected_mean = BasketballPropModel.calculate_projected_mean(
            l3_avg=prop["l3"],
            l5_avg=prop["l5"],
            l10_avg=prop["l10"],
            opponent_def_rank=prop["opp_def_rank"],
            projected_game_pace=prop["pace"],
            league_avg_pace=100.0,
            rest_days=1
        )

        prob_over, prob_under = BasketballPropModel.calculate_prop_probabilities(
            projected_mean=projected_mean,
            prop_line=line,
            stat_type=stat_type
        )

        # Pick the side with higher edge
        best_book = max(books, key=books.get)
        best_odds = books[best_book]

        # Assuming betting Over for high projected stats
        model_prob = prob_over if projected_mean > line else prob_under
        selection = Selection.OVER if projected_mean > line else Selection.UNDER

        # Fair odds from the model's own probability. Note: devig_power/devig_proportional
        # remove vig from a single book's two-sided market (e.g. Over/Under from one book);
        # `books` here holds one side's price across multiple books, so devigging it would
        # be meaningless. They're exercised once real two-sided odds are ingested per book.
        fair_odds = round(1.0 / model_prob, 3) if model_prob > 0 else 99.0

        ev_percent = calculate_expected_value(model_prob, best_odds)
        edge_delta = calculate_edge_delta(projected_mean, line)
        edge_score = calculate_edge_score(ev_percent, edge_delta, line)

        # Map stat type to MarketType
        market_map = {
            "points": MarketType.PLAYER_POINTS,
            "rebounds": MarketType.PLAYER_REBOUNDS,
            "assists": MarketType.PLAYER_ASSISTS,
            "pra": MarketType.PRA_COMBO
        }

        league_id = fixture.league_id if fixture else "basketball_nba"
        pred = ModelPrediction(
            fixture_id=fixture_id,
            sport=Sport.BASKETBALL,
            league_id=league_id,
            league_name=LEAGUE_NAMES.get(league_id, league_id),
            match_title=_match_title(fixture, fixture_id, Sport.BASKETBALL),
            commence_time=fixture.commence_time if fixture else datetime.utcnow(),
            market_type=market_map.get(stat_type, MarketType.PLAYER_POINTS),
            player_name=player,
            team_name=team,
            selection=selection,
            line=line,
            best_bookmaker=best_book,
            sportsbook_odds=best_odds,
            american_odds=decimal_to_american(best_odds),
            implied_probability=round(1.0 / best_odds, 4),
            fair_odds=fair_odds,
            model_probability=model_prob,
            model_projected_stat=projected_mean,
            edge_delta=edge_delta,
            ev_percentage=ev_percent,
            edge_score=edge_score,
            tier=Tier.PRO,
            analysis_notes={
                "rolling_l3": prop["l3"],
                "rolling_l5": prop["l5"],
                "rolling_l10": prop["l10"],
                "opp_def_rank": prop["opp_def_rank"],
                "game_pace": prop["pace"],
                "pick": f"{player} {selection.value} {line:g} {stat_type}",
                "side": selection.value.lower(),
                "direct_local_price": next(
                    (float(v) for k, v in books.items() if k.lower() in local_book_keys()), None),
            }
        )

        # Line movement / divergence check
        radar: Optional[LineMovement] = None
        if "Pinnacle" in books and best_book != "Pinnacle":
            pinnacle_odds = books["Pinnacle"]
            divergence = round(((best_odds - pinnacle_odds) / pinnacle_odds) * 100.0, 2)
            if divergence > 5.0:
                radar = LineMovement(
                    fixture_id=fixture_id,
                    sport=Sport.BASKETBALL,
                    match_title=_match_title(fixture, fixture_id, Sport.BASKETBALL),
                    market_key=f"player_{stat_type}",
                    selection=f"{player} {selection.value} {line}",
                    opening_odds=best_odds,
                    current_odds=best_odds,
                    sharp_book="Pinnacle",
                    divergent_book=best_book,
                    divergence_percentage=divergence,
                    alert_type="off_market_line"
                )

        return pred, radar

    def _process_football_match(
        self, fixture_id: str, metrics: Dict[str, Any], fixture: Optional[Fixture] = None
    ) -> Tuple[List[ModelPrediction], List[LineMovement]]:
        """
        Bivariate Poisson on both sides of every football market: Over AND Under,
        BTTS Yes AND No. Each side is priced against its own book prices, so the
        engine can find value on whichever side the market has mispriced.
        """
        preds: List[ModelPrediction] = []
        radars: List[LineMovement] = []
        league_id = fixture.league_id if fixture else "soccer_epl"
        league_name = LEAGUE_NAMES.get(league_id, league_id)
        match_title = _match_title(fixture, fixture_id, Sport.FOOTBALL)
        commence_time = fixture.commence_time if fixture else datetime.now(timezone.utc)

        home_xg = metrics.get("home_xg", 1.5)
        away_xg = metrics.get("away_xg", 1.2)
        total_line = metrics.get("total_line", 2.5)
        probs = FootballMatchModel.calculate_match_probabilities(home_xg, away_xg, total_line)
        projected_total = round(home_xg + away_xg, 2)

        sides = [
            ("total", "over", Selection.OVER, MarketType.MATCH_TOTAL, total_line, metrics.get("books_total", {}),
             probs["over_line"], f"Over {total_line:g}"),
            ("total", "under", Selection.UNDER, MarketType.MATCH_TOTAL, total_line, metrics.get("books_total_under", {}),
             probs["under_line"], f"Under {total_line:g}"),
            ("btts", "yes", Selection.YES, MarketType.BTTS, None, metrics.get("books_btts", {}),
             probs["btts_yes"], "BTTS Yes"),
            ("btts", "no", Selection.NO, MarketType.BTTS, None, metrics.get("books_btts_no", {}),
             probs["btts_no"], "BTTS No"),
        ]
        for market_key, side, selection, market_type, line, books, model_prob, pick in sides:
            if not books or model_prob <= 0:
                continue
            best_book = max(books, key=books.get)
            best_odds = books[best_book]
            ev_percent = calculate_expected_value(model_prob, best_odds)
            if market_key == "total":
                delta = calculate_edge_delta(projected_total, total_line)
                edge_delta = delta if side == "over" else -delta
                edge_score = calculate_edge_score(ev_percent, edge_delta, total_line)
            else:
                edge_delta = None
                edge_score = calculate_edge_score(ev_percent)
            preds.append(ModelPrediction(
                fixture_id=fixture_id,
                sport=Sport.FOOTBALL,
                league_id=league_id,
                league_name=league_name,
                match_title=match_title,
                commence_time=commence_time,
                market_type=market_type,
                selection=selection,
                line=line,
                best_bookmaker=best_book,
                sportsbook_odds=best_odds,
                american_odds=decimal_to_american(best_odds),
                implied_probability=round(1.0 / best_odds, 4),
                fair_odds=round(1.0 / model_prob, 3),
                model_probability=model_prob,
                model_projected_stat=projected_total if market_key == "total" else None,
                edge_delta=edge_delta,
                ev_percentage=ev_percent,
                edge_score=edge_score,
                tier=Tier.PRO,
                analysis_notes={
                    "pick": pick,
                    "side": side,
                    "model_market": market_key,
                    "home_xg": home_xg,
                    "away_xg": away_xg,
                    "model_prob": model_prob,
                    "direct_local_price": next(
                        (float(v) for k, v in books.items() if k.lower() in local_book_keys()), None),
                },
            ))
        return preds, radars

    # ------------------------------------------------------------------
    # Rules engine + analysis sets
    # ------------------------------------------------------------------
    @staticmethod
    def candidate_for(p: ModelPrediction, ctx: Optional[LineContext] = None,
                      enrich: Optional[Dict[str, Any]] = None) -> Candidate:
        notes = p.analysis_notes or {}
        enrich = enrich or {}
        market_key = notes.get("market_key") or notes.get("model_market") or MARKET_KEYS_BY_TYPE.get(p.market_type, "prop")
        side = notes.get("side") or p.selection.value.lower()
        period = notes.get("period", "full")
        projected = notes.get("projected_period_total")
        if projected is None and period in ("1h", "1q") and market_key == "total":
            projected = (enrich.get(f"projection_{period}") or {}).get("projection")
        h1_sample = None
        if p.sport == Sport.FOOTBALL and period == "1h" and p.line is not None:
            sample = (enrich.get("h1_under_samples") or {}).get(f"{float(p.line):g}")
            h1_sample = tuple(sample) if sample else None
        injury_known = notes.get("injury_report_available")
        if injury_known is None:
            injury_known = enrich.get("injury_report_available")
        return Candidate(
            key=PipelineOrchestrator._key_for(p),
            prediction_id=str(p.id),
            fixture_id=p.fixture_id,
            sport=p.sport.value,
            league_id=p.league_id,
            league_name=p.league_name,
            match_title=p.match_title,
            commence_time=_aware(p.commence_time).isoformat(),
            market_key=market_key,
            side=side,
            pick=notes.get("pick") or f"{p.selection.value} {p.line if p.line is not None else ''}".strip(),
            line=p.line,
            period=period,
            fair_prob=p.model_probability,
            reference_price=p.sportsbook_odds,
            reference_book=p.best_bookmaker,
            direct_local_price=notes.get("direct_local_price"),
            local_book=settings.LOCAL_BOOK_NAME,
            edge_score=p.edge_score,
            player=p.player_name,
            opening_total=ctx.opening_total if ctx else None,
            current_total=ctx.current_total if ctx else None,
            opening_home_spread=ctx.opening_home_spread if ctx else None,
            current_home_spread=ctx.current_home_spread if ctx else None,
            full_spread_shrink=ctx.full_spread_shrink if ctx else None,
            # No live injury feed yet: unknown stays unknown (never "healthy").
            injury_report_available=injury_known,
            absent_key_players=dict(enrich.get("absent_key_players") or {}),
            timing_reason=notes.get("timing_reason"),
            projected_total=projected,
            h1_under_sample=h1_sample,
        )

    def _apply_rules(self, predictions: List[ModelPrediction], contexts: Dict[str, LineContext]) -> Dict[str, LegVerdict]:
        cfg = rule_config()
        verdicts: Dict[str, LegVerdict] = {}
        enrichments = self._sportsdb_enrichments(predictions)
        for p in predictions:
            enrich = enrichments.get(p.fixture_id)
            verdict = evaluate_leg(self.candidate_for(p, contexts.get(p.fixture_id), enrich), cfg)
            verdicts[str(p.id)] = verdict
            notes = dict(p.analysis_notes or {})
            notes["rules"] = verdict.to_dict()
            notes["price_source"] = verdict.local_price.source
            notes["local_reference_price"] = verdict.local_price.price
            notes["local_edge_pct"] = verdict.local_edge_pct
            if enrich:
                notes["sportsdb"] = enrich
            p.analysis_notes = notes
        return verdicts

    def _sportsdb_enrichments(self, predictions: List[ModelPrediction]) -> Dict[str, Dict[str, Any]]:
        if not self.sports_db:
            return {}
        fixtures = {f.id: f for f in self.cached_fixtures}
        out: Dict[str, Dict[str, Any]] = {}
        for fid in {p.fixture_id for p in predictions}:
            f = fixtures.get(fid)
            if f:
                data = self.sports_db.enrich(f.league_id, f.home_team, f.away_team, _aware(f.commence_time))
                if data:
                    out[fid] = data
        return out

    def _legacy_parlay(self, analysis: AnalysisSlate) -> Optional[CuratedParlay]:
        """
        The Core Analysis Set in the existing curated_parlays / /api/parlay/daily
        shape, so current clients keep working. Leg odds are the comparison price
        and book (what the app already labels); local reference prices live in
        /api/analysis-sets with their price_source.
        """
        core = analysis.core
        if not core:
            return None
        legs = [
            ParlayLeg(
                prediction_id=leg.prediction_id,
                fixture=leg.fixture_id,
                prop=leg.pick,
                selection=leg.pick,
                odds=leg.comparison_price,
                ev=f"{leg.model_edge_pct:+.2f}%",
                bookmaker=leg.comparison_book,
            )
            for leg in core.legs
        ]
        fair = 1.0 / core.model_probability if core.model_probability > 0 else 0.0
        estimated = (
            f" {core.estimated_price_legs} of {core.leg_count} local prices are estimates "
            f"(comparison price x {settings.LOCAL_BOOK_HAIRCUT:.2f}), not live {settings.LOCAL_BOOK_NAME} quotes."
            if core.estimated_price_legs else ""
        )
        return CuratedParlay(
            id=uuid5(PREDICTION_NAMESPACE, f"parlay|{core.slate_date}"),
            title=core.title,
            slate_date=core.slate_date,
            legs=legs,
            total_sportsbook_odds=core.combined_comparison_odds,
            total_fair_odds=round(fair, 3),
            model_win_probability=core.model_probability,
            combined_ev_percentage=round((core.model_probability * core.combined_comparison_odds - 1.0) * 100.0, 2),
            correlation_score=1.0,  # one pick per game; cross-game legs treated as independent
            tier=Tier.PRO,
            status=PredictionStatus.PENDING,
            summary_analysis=(
                f"{core.notes} Combined local reference odds {core.combined_local_reference_odds:.2f}."
                f"{estimated} Analysis only, not betting advice."
            ),
        )

    # ------------------------------------------------------------------
    # Supabase sync (live data only; service-role key required by RLS)
    # ------------------------------------------------------------------
    def _sync_to_supabase_blocking(
        self,
        fixtures: List[Fixture],
        raw_data: List[Dict[str, Any]],
        predictions: List[ModelPrediction],
        parlay: Optional[CuratedParlay],
        radar: List[LineMovement],
        analysis: Optional[AnalysisSlate] = None,
    ) -> int:
        db = self.supabase
        now = _utcnow()
        now_iso = now.isoformat()

        # 1. Leagues first (fixtures.league_id is a foreign key)
        league_rows = {
            f.league_id: {
                "id": f.league_id,
                "name": f.league_name or LEAGUE_NAMES.get(f.league_id, f.league_id),
                "sport": f.sport.value,
                "region": LEAGUE_REGIONS.get(f.league_id, "Europe" if f.league_id.startswith("soccer") else "Global"),
                "active": True,
            }
            for f in fixtures
        }
        if league_rows:
            db.table("sports_leagues").upsert(list(league_rows.values()), on_conflict="id", ignore_duplicates=True).execute()

        # 2. Fixtures with their multi-book board
        if fixtures:
            fixture_rows = [f.model_dump(mode="json") for f in fixtures]
            for row in fixture_rows:
                row["updated_at"] = now_iso
                # Don't let a re-ingest wipe scores the settlement step already wrote
                if row.get("home_score") is None:
                    row.pop("home_score", None)
                    row.pop("away_score", None)
            db.table("fixtures").upsert(fixture_rows, on_conflict="id").execute()

        # 3. Raw odds snapshots (line history for CLV / steam later), with retention
        snapshot_rows = []
        for event in raw_data:
            for book in event.get("bookmakers", []) or []:
                for market in book.get("markets", []) or []:
                    snapshot_rows.append({
                        "fixture_id": event["id"],
                        "bookmaker": book.get("key"),
                        "market_key": market.get("key"),
                        "outcomes": market.get("outcomes", []),
                        "captured_at": now_iso,
                    })
        for i in range(0, len(snapshot_rows), 500):
            db.table("odds_snapshots").insert(snapshot_rows[i:i + 500]).execute()
        cutoff = (now - timedelta(days=SNAPSHOT_RETENTION_DAYS)).isoformat()
        db.table("odds_snapshots").delete().lt("captured_at", cutoff).execute()

        # 4. Predictions: upsert current edges, drop upcoming ones whose edge has gone
        pred_rows = [p.model_dump(mode="json") for p in predictions]
        if pred_rows:
            db.table("model_predictions").upsert(pred_rows, on_conflict="id").execute()
        stale = db.table("model_predictions").delete().gt("commence_time", now_iso).eq("status", "pending")
        if pred_rows:
            stale = stale.not_.in_("id", [r["id"] for r in pred_rows])
        stale.execute()

        # 5. Public track record: post each pick once at its first price, then keep
        #    closing_odds updated until kick-off
        record_rows = []
        for p in predictions:
            notes = p.analysis_notes or {}
            if "market_key" not in notes or not notes.get("settleable", True):
                continue  # only full-game, settleable markets go on the public record
            record_rows.append({
                "prediction_key": self._key_for(p),
                "fixture_id": p.fixture_id,
                "sport_key": p.league_id,
                "selection": f"{notes.get('pick')} · {p.match_title}",
                "market": notes["market_key"],
                "market_key": notes["market_key"],
                "side": notes["side"],
                "line": p.line,
                "league": p.league_name or p.league_id,
                "posted_odds": round(p.sportsbook_odds, 2),
                "closing_odds": round(p.sportsbook_odds, 2),
                "model_probability": p.model_probability,
                "commence_time": _aware(p.commence_time).isoformat(),
                "result": "pending",
            })
        if record_rows:
            db.table("pick_record").upsert(record_rows, on_conflict="prediction_key", ignore_duplicates=True).execute()
            for row in record_rows:
                (db.table("pick_record")
                   .update({"closing_odds": row["closing_odds"]})
                   .eq("prediction_key", row["prediction_key"])
                   .eq("result", "pending")
                   .gt("commence_time", now_iso)
                   .execute())

        # 6. Daily slip (one row per slate date)
        if parlay:
            db.table("curated_parlays").upsert([parlay.model_dump(mode="json")], on_conflict="id").execute()

        # 7. Radar alerts
        if radar:
            db.table("line_movements").upsert([r.model_dump(mode="json") for r in radar]).execute()

        # 8. Analysis sets (migration 11). Logged, not fatal, if the table isn't there yet.
        if analysis:
            try:
                db.table("analysis_sets").upsert([{
                    "slate_date": analysis.slate_date,
                    "rules_version": analysis.rules_version,
                    "payload": analysis.model_dump(mode="json"),
                    "updated_at": now_iso,
                }], on_conflict="slate_date").execute()
            except Exception as e:
                print(f"[Supabase] analysis_sets not written: {e}")

        return 0

    async def _settle_finished_picks(self) -> int:
        """
        Grades pending track-record picks whose games have started, using final
        scores. Only calls the scores endpoint for sports that have such picks.
        """
        if not (self.supabase and self.is_live and settings.FETCH_SCORES):
            return 0
        now_iso = _utcnow().isoformat()
        pending = await asyncio.to_thread(
            lambda: self.supabase.table("pick_record")
            .select("prediction_key,fixture_id,sport_key,market_key,side,line")
            .eq("result", "pending")
            .lt("commence_time", now_iso)
            .execute()
            .data
            or []
        )
        if not pending:
            return 0
        sport_keys = sorted({row["sport_key"] for row in pending if row.get("sport_key")})
        scores = await self.odds_fetcher.fetch_scores(sport_keys)
        return await asyncio.to_thread(self._apply_scores, pending, scores)

    def _apply_scores(self, pending: List[Dict[str, Any]], scores: List[Dict[str, Any]]) -> int:
        db = self.supabase
        finals: Dict[str, Tuple[int, int]] = {}
        for event in scores:
            final = parse_final_score(event)
            if final:
                finals[event["id"]] = final
        now_iso = _utcnow().isoformat()
        for fixture_id, (home, away) in finals.items():
            db.table("fixtures").update({
                "status": "finished", "home_score": home, "away_score": away, "updated_at": now_iso,
            }).eq("id", fixture_id).execute()

        settled = 0
        for row in pending:
            final = finals.get(row["fixture_id"])
            if not final or not row.get("market_key"):
                continue
            line = float(row["line"]) if row.get("line") is not None else None
            result = settle(row["market_key"], row["side"], line, final[0], final[1])
            db.table("pick_record").update({"result": result, "settled_at": now_iso}).eq(
                "prediction_key", row["prediction_key"]
            ).execute()
            db.table("model_predictions").update({"status": result}).eq(
                "id", str(prediction_uuid(row["prediction_key"]))
            ).execute()
            settled += 1
        return settled

    def _log_run(self, started_at: datetime, summary: Dict[str, Any]) -> None:
        try:
            self.supabase.table("ingest_runs").insert({
                "started_at": started_at.isoformat(),
                "finished_at": _utcnow().isoformat(),
                "mode": summary["mode"],
                "fixtures_count": summary["fixtures_count"],
                "predictions_count": summary["predictions_count"],
                "picks_settled": summary["picks_settled"],
                "odds_requests_remaining": summary["odds_requests_remaining"],
                "error": summary["error"],
            }).execute()
        except Exception as e:
            print(f"[Supabase] Could not log ingest run: {e}")
