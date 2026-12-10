"""
EdgePoint+ Ingestion & Pipeline Orchestrator
Coordinates:
1. Polling fixtures and odds feeds (The Odds API / Mock)
2. Running quantitative modeling (game-market no-vig edges on live data; prop and
   Poisson models on the mock slate)
3. Constructing the PointBlank Daily Slip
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
from game_markets import (
    MAX_PLAUSIBLE_EV_PCT,
    GameEdge,
    book_label,
    build_board,
    describe_edge,
    game_edge_score,
)
from math_engine import (
    BasketballPropModel,
    FootballMatchModel,
    calculate_edge_delta,
    calculate_edge_score,
    calculate_expected_value,
    calculate_kelly_units,
    calculate_parlay_metrics,
    decimal_to_american
)
from models import (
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
}
SIDE_SELECTIONS = {
    "home": Selection.HOME,
    "away": Selection.AWAY,
    "draw": Selection.DRAW,
    "over": Selection.OVER,
    "under": Selection.UNDER,
}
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

        for item in raw_data:
            # Live The Odds API event: game markets across books.
            if "bookmakers" in item:
                fixture = fixture_map.get(item.get("id"))
                if fixture:
                    predictions.extend(self._process_game_event(item, fixture))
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

        predictions.sort(key=lambda x: x.edge_score, reverse=True)

        # Top N are the free teaser tier, the rest are pro
        for idx, pred in enumerate(predictions):
            pred.tier = Tier.FREE if idx < settings.FREE_TIER_DAILY_PICKS else Tier.PRO

        self.cached_predictions = predictions
        self.cached_radar = radar_events

        curated_parlay = self._build_pointblank_slip(predictions)
        if curated_parlay:
            self.cached_parlays = [curated_parlay]

        settled = 0
        sync_error: Optional[str] = None
        if self.supabase and self.is_live:
            try:
                settled = await asyncio.to_thread(
                    self._sync_to_supabase_blocking, fixtures, raw_data, predictions, curated_parlay, radar_events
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

    def _process_game_event(self, event: Dict[str, Any], fixture: Fixture) -> List[ModelPrediction]:
        """
        Builds the multi-book board for one live event, attaches it to the fixture
        row (markets / book_odds / model_edge) and returns one prediction per
        priced side. The caller applies the EV / EdgeScore quality gate.
        """
        board = build_board(event)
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
                recommended_units=calculate_kelly_units(
                    edge.fair_prob, edge.best_price, settings.KELLY_FRACTION, settings.MAX_RECOMMENDED_UNITS
                ),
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
        units = calculate_kelly_units(model_prob, best_odds, settings.KELLY_FRACTION, settings.MAX_RECOMMENDED_UNITS)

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
            recommended_units=units,
            tier=Tier.PRO,
            analysis_notes={
                "rolling_l3": prop["l3"],
                "rolling_l5": prop["l5"],
                "rolling_l10": prop["l10"],
                "opp_def_rank": prop["opp_def_rank"],
                "game_pace": prop["pace"]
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
        Projects football match totals (Over/Under) and BTTS with Bivariate Poisson.
        """
        preds: List[ModelPrediction] = []
        radars: List[LineMovement] = []
        league_id = fixture.league_id if fixture else "soccer_epl"
        league_name = LEAGUE_NAMES.get(league_id, league_id)
        match_title = _match_title(fixture, fixture_id, Sport.FOOTBALL)
        commence_time = fixture.commence_time if fixture else datetime.utcnow()

        home_xg = metrics.get("home_xg", 1.5)
        away_xg = metrics.get("away_xg", 1.2)
        total_line = metrics.get("total_line", 2.5)
        books_total = metrics.get("books_total", {})
        books_btts = metrics.get("books_btts", {})

        probs = FootballMatchModel.calculate_match_probabilities(home_xg, away_xg, total_line)

        # 1. Total Goals Over/Under
        if books_total:
            best_book = max(books_total, key=books_total.get)
            best_odds = books_total[best_book]
            model_prob = probs["over_line"]
            ev_percent = calculate_expected_value(model_prob, best_odds)
            projected_total = round(home_xg + away_xg, 2)
            edge_delta = calculate_edge_delta(projected_total, total_line)
            edge_score = calculate_edge_score(ev_percent, edge_delta, total_line)
            units = calculate_kelly_units(model_prob, best_odds, settings.KELLY_FRACTION, settings.MAX_RECOMMENDED_UNITS)

            pred_total = ModelPrediction(
                fixture_id=fixture_id,
                sport=Sport.FOOTBALL,
                league_id=league_id,
                league_name=league_name,
                match_title=match_title,
                commence_time=commence_time,
                market_type=MarketType.MATCH_TOTAL,
                selection=Selection.OVER,
                line=total_line,
                best_bookmaker=best_book,
                sportsbook_odds=best_odds,
                american_odds=decimal_to_american(best_odds),
                implied_probability=round(1.0 / best_odds, 4),
                fair_odds=round(1.0 / model_prob, 3),
                model_probability=model_prob,
                model_projected_stat=projected_total,
                edge_delta=edge_delta,
                ev_percentage=ev_percent,
                edge_score=edge_score,
                recommended_units=units,
                tier=Tier.PRO,
                analysis_notes={
                    "home_xg": home_xg,
                    "away_xg": away_xg,
                    "poisson_over_prob": model_prob
                }
            )
            preds.append(pred_total)

        # 2. Both Teams To Score (BTTS)
        if books_btts:
            best_book = max(books_btts, key=books_btts.get)
            best_odds = books_btts[best_book]
            model_prob = probs["btts_yes"]
            ev_percent = calculate_expected_value(model_prob, best_odds)
            edge_score = calculate_edge_score(ev_percent)
            units = calculate_kelly_units(model_prob, best_odds, settings.KELLY_FRACTION, settings.MAX_RECOMMENDED_UNITS)

            pred_btts = ModelPrediction(
                fixture_id=fixture_id,
                sport=Sport.FOOTBALL,
                league_id=league_id,
                league_name=league_name,
                match_title=match_title,
                commence_time=commence_time,
                market_type=MarketType.BTTS,
                selection=Selection.YES,
                line=0.5,
                best_bookmaker=best_book,
                sportsbook_odds=best_odds,
                american_odds=decimal_to_american(best_odds),
                implied_probability=round(1.0 / best_odds, 4),
                fair_odds=round(1.0 / model_prob, 3),
                model_probability=model_prob,
                model_projected_stat=1.0,
                edge_delta=0.5,
                ev_percentage=ev_percent,
                edge_score=edge_score,
                recommended_units=units,
                tier=Tier.PRO,
                analysis_notes={
                    "btts_yes_prob": model_prob,
                    "home_xg": home_xg,
                    "away_xg": away_xg
                }
            )
            preds.append(pred_btts)

        return preds, radars

    def _build_pointblank_slip(self, predictions: List[ModelPrediction]) -> Optional[CuratedParlay]:
        """
        Selects the top 3 correlated positive EV legs across global slates.
        """
        if len(predictions) < 2:
            return None

        # Take up to 3 highest EdgeScore picks from distinct fixtures
        selected_legs: List[ModelPrediction] = []
        seen_fixtures = set()

        for p in predictions:
            if p.fixture_id not in seen_fixtures:
                selected_legs.append(p)
                seen_fixtures.add(p.fixture_id)
            if len(selected_legs) >= 3:
                break

        if len(selected_legs) < 2:
            return None

        # Build parlay legs
        parlay_legs: List[ParlayLeg] = []
        legs_data: List[Dict[str, float]] = []

        for p in selected_legs:
            notes = p.analysis_notes or {}
            leg_name = notes.get("pick") or f"{p.player_name or ''} {p.selection.value} {p.line or ''}".strip()
            parlay_legs.append(
                ParlayLeg(
                    prediction_id=str(p.id),
                    fixture=p.fixture_id,
                    prop=leg_name,
                    selection=p.selection.value,
                    odds=p.sportsbook_odds,
                    ev=f"+{p.ev_percentage}%",
                    bookmaker=p.best_bookmaker
                )
            )
            legs_data.append({
                "odds": p.sportsbook_odds,
                "model_prob": p.model_probability
            })

        # Calculate combined metrics with slight cross-league correlation factor
        metrics = calculate_parlay_metrics(legs_data, correlation_factor=1.12)

        slate_date = _utcnow().strftime("%Y-%m-%d")
        return CuratedParlay(
            id=uuid5(PREDICTION_NAMESPACE, f"parlay|{slate_date}"),
            title="PointBlank: Global Cross-League Slate",
            slate_date=slate_date,
            legs=parlay_legs,
            total_sportsbook_odds=metrics["total_sportsbook_odds"],
            total_fair_odds=metrics["total_fair_odds"],
            model_win_probability=metrics["model_win_probability"],
            combined_ev_percentage=metrics["combined_ev_percentage"],
            correlation_score=metrics["correlation_score"],
            recommended_units=0.50,
            tier=Tier.PRO,
            status=PredictionStatus.PENDING,
            summary_analysis="The highest-EdgeScore legs from distinct games on today's slate. Each leg is priced above its no-vig fair line; a parlay multiplies risk, so treat it as analysis, not a stake recommendation."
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
        radar: List[LineMovement]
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
            if "market_key" not in notes:
                continue  # only settleable game markets go on the public record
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
