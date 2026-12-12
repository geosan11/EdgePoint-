"""
EdgePoint+ Odds & Market Data Ingestion
Fetches live bookmaker lines from The Odds API / API-Sports or generates realistic
multi-league simulated slates (NBA, EuroLeague, CBA, PBA, NBL, EPL, UCL) in Mock Mode.
"""

from datetime import datetime, timedelta, timezone
import random
from typing import Any, Dict, List, Optional, Tuple
import httpx

from config import settings
from models import Fixture, OddsSnapshot, Outcome, Sport

# Display names for the mobile client. Falls back to The Odds API's sport_title.
LEAGUE_NAMES: Dict[str, str] = {
    "basketball_nba": "NBA",
    "basketball_ncaab": "NCAA Basketball",
    "basketball_wnba": "WNBA",
    "basketball_euroleague": "EuroLeague",
    "basketball_nbl": "NBL Australia",
    "basketball_cba": "Chinese Basketball Association (CBA)",
    "basketball_pba": "Philippine Basketball Association (PBA)",
    "soccer_epl": "Premier League",
    "soccer_spain_la_liga": "La Liga",
    "soccer_uefa_champs_league": "UEFA Champions League",
    "soccer_italy_serie_a": "Serie A",
    "soccer_germany_bundesliga": "Bundesliga",
    "soccer_france_ligue_one": "Ligue 1",
}


# Leagues Sanni analyses that The Odds API does not carry. Requesting them returns
# an error (and can still count against quota), so they are skipped up front and
# reported in the run summary instead. CBA / PBA need another source.
UNSUPPORTED_ODDS_API_KEYS = {"basketball_cba", "basketball_pba"}


def split_supported_sports(keys: List[str]) -> Tuple[List[str], List[str]]:
    supported = [k for k in keys if k not in UNSUPPORTED_ODDS_API_KEYS]
    skipped = [k for k in keys if k in UNSUPPORTED_ODDS_API_KEYS]
    return supported, skipped


def _split_csv(value: str) -> List[str]:
    return [v.strip() for v in (value or "").split(",") if v.strip()]


def sport_for_key(sport_key: str) -> Sport:
    return Sport.BASKETBALL if sport_key.startswith("basketball") else Sport.FOOTBALL


def league_name_for_key(sport_key: str, sport_title: Optional[str] = None) -> str:
    return LEAGUE_NAMES.get(sport_key) or sport_title or sport_key


class OddsFetcher:
    """
    Pulls fixtures + odds (and final scores for settlement) from The Odds API.

    Cost rule: this is only ever called by the scheduled ingest job, which writes
    one shared copy to Supabase. Clients never call The Odds API.
    Each odds call costs (number of markets x number of regions) credits per sport;
    each scores call with daysFrom costs 2 credits per sport.
    """

    BASE_ODDS_URL = "https://api.the-odds-api.com/v4/sports"

    def __init__(
        self,
        api_key: Optional[str] = None,
        mock_mode: bool = True,
        sports: Optional[List[str]] = None,
        regions: Optional[str] = None,
        markets: Optional[str] = None,
    ):
        self.api_key = api_key or settings.THE_ODDS_API_KEY
        # No key -> always mock, whatever was requested.
        self.mock_mode = mock_mode if self.api_key else True
        self.sports, self.skipped_sports = split_supported_sports(sports or _split_csv(settings.ODDS_SPORTS))
        self.sport_errors: Dict[str, str] = {}
        self.regions = regions or settings.ODDS_REGIONS
        self.markets = markets or settings.ODDS_MARKETS
        self.requests_remaining: Optional[int] = None
        self.requests_used: Optional[int] = None

    def _track_quota(self, resp: Any) -> None:
        headers = getattr(resp, "headers", None) or {}
        try:
            if "x-requests-remaining" in headers:
                self.requests_remaining = int(float(headers["x-requests-remaining"]))
            if "x-requests-used" in headers:
                self.requests_used = int(float(headers["x-requests-used"]))
        except (TypeError, ValueError):
            pass

    async def fetch_fixtures_and_odds(self) -> Tuple[List[Fixture], List[Dict[str, Any]]]:
        """
        Main entrypoint: returns active fixtures and their raw odds payloads.
        Live payloads are The Odds API event objects (they carry a 'bookmakers' key).
        """
        if self.mock_mode or not self.api_key:
            return self._generate_mock_slate()

        fixtures: List[Fixture] = []
        odds_payloads: List[Dict[str, Any]] = []
        now = datetime.now(timezone.utc)
        self.sport_errors = {}

        async with httpx.AsyncClient(timeout=15.0) as client:
            for sport_key in self.sports:
                try:
                    url = f"{self.BASE_ODDS_URL}/{sport_key}/odds/"
                    params = {
                        "apiKey": self.api_key,
                        "regions": self.regions,
                        "markets": self.markets,
                        "oddsFormat": "decimal",
                        "dateFormat": "iso",
                    }
                    resp = await client.get(url, params=params)
                    self._track_quota(resp)
                    if resp.status_code != 200:
                        # 404 / 422 = unknown or out-of-season sport key: record it, keep going.
                        self.sport_errors[sport_key] = f"HTTP {resp.status_code}"
                        print(f"[Odds API] {sport_key}: HTTP {resp.status_code}")
                        continue
                    payload = resp.json()
                    if not isinstance(payload, list):
                        self.sport_errors[sport_key] = "unexpected payload"
                        continue
                    for event in payload:
                        if not all(event.get(f) for f in ("id", "home_team", "away_team", "commence_time")):
                            continue
                        commence = datetime.fromisoformat(event["commence_time"].replace("Z", "+00:00"))
                        fixtures.append(Fixture(
                            id=event["id"],
                            sport=sport_for_key(sport_key),
                            league_id=sport_key,
                            league_name=league_name_for_key(sport_key, event.get("sport_title")),
                            home_team=event["home_team"],
                            away_team=event["away_team"],
                            commence_time=commence,
                            status="scheduled" if commence > now else "live",
                            data_source="live",
                        ))
                        odds_payloads.append({**event, "sport_key": event.get("sport_key", sport_key)})
                except Exception as e:
                    self.sport_errors[sport_key] = str(e)
                    print(f"Error fetching live odds for {sport_key}: {e}")

        return fixtures, odds_payloads

    async def fetch_scores(self, sport_keys: List[str], days_from: int = 3) -> List[Dict[str, Any]]:
        """Recent results for settlement (2 credits per sport). Empty in mock mode."""
        if self.mock_mode or not self.api_key or not sport_keys:
            return []
        results: List[Dict[str, Any]] = []
        async with httpx.AsyncClient(timeout=15.0) as client:
            for sport_key in [k for k in sport_keys if k not in UNSUPPORTED_ODDS_API_KEYS]:
                try:
                    resp = await client.get(
                        f"{self.BASE_ODDS_URL}/{sport_key}/scores/",
                        params={"apiKey": self.api_key, "daysFrom": days_from, "dateFormat": "iso"},
                    )
                    self._track_quota(resp)
                    if resp.status_code == 200:
                        results.extend(resp.json())
                    else:
                        print(f"[Odds API] scores {sport_key}: HTTP {resp.status_code}")
                except Exception as e:
                    print(f"Error fetching scores for {sport_key}: {e}")
        return results

    def _generate_mock_slate(self) -> Tuple[List[Fixture], List[Dict[str, Any]]]:
        """
        Generates realistic cross-league slates across global time zones:
        - CBA (Morning Asia)
        - EuroLeague (Afternoon Europe)
        - Premier League / UCL (Afternoon Europe)
        - NBA (Evening North America)
        """
        now = datetime.utcnow()
        fixtures: List[Fixture] = [
            # NBA
            Fixture(
                id="nba_lal_gsw",
                sport=Sport.BASKETBALL,
                league_id="basketball_nba",
                home_team="Los Angeles Lakers",
                away_team="Golden State Warriors",
                commence_time=now + timedelta(hours=4),
                venue="Crypto.com Arena"
            ),
            Fixture(
                id="nba_bos_mil",
                sport=Sport.BASKETBALL,
                league_id="basketball_nba",
                home_team="Boston Celtics",
                away_team="Milwaukee Bucks",
                commence_time=now + timedelta(hours=6),
                venue="TD Garden"
            ),
            # EuroLeague
            Fixture(
                id="euro_rma_bar",
                sport=Sport.BASKETBALL,
                league_id="basketball_euroleague",
                home_team="Real Madrid Baloncesto",
                away_team="FC Barcelona Basquet",
                commence_time=now + timedelta(hours=8),
                venue="WiZink Center"
            ),
            # CBA (Asia)
            Fixture(
                id="cba_gua_lia",
                sport=Sport.BASKETBALL,
                league_id="basketball_cba",
                home_team="Guangdong Southern Tigers",
                away_team="Liaoning Flying Leopards",
                commence_time=now + timedelta(hours=11),
                venue="Dongguan Basketball Center"
            ),
            # Football (EPL)
            Fixture(
                id="epl_ars_che",
                sport=Sport.FOOTBALL,
                league_id="soccer_epl",
                home_team="Arsenal",
                away_team="Chelsea",
                commence_time=now + timedelta(hours=5),
                venue="Emirates Stadium"
            ),
            Fixture(
                id="epl_mci_liv",
                sport=Sport.FOOTBALL,
                league_id="soccer_epl",
                home_team="Manchester City",
                away_team="Liverpool",
                commence_time=now + timedelta(hours=24),
                venue="Etihad Stadium"
            )
        ]

        mock_raw_data = [
            {
                "fixture_id": "nba_lal_gsw",
                "sport": Sport.BASKETBALL,
                "props": [
                    {
                        "player_name": "Stephen Curry",
                        "team_name": "Golden State Warriors",
                        "stat_type": "points",
                        "line": 26.5,
                        "books": {"DraftKings": 1.95, "Pinnacle": 1.88, "Bet365": 1.90},
                        "l3": 31.0, "l5": 29.4, "l10": 28.2,
                        "opp_def_rank": 22,
                        "pace": 102.5
                    },
                    {
                        "player_name": "LeBron James",
                        "team_name": "Los Angeles Lakers",
                        "stat_type": "assists",
                        "line": 7.5,
                        "books": {"DraftKings": 1.90, "Pinnacle": 1.82, "1xBet": 2.05},
                        "l3": 9.3, "l5": 8.6, "l10": 8.1,
                        "opp_def_rank": 19,
                        "pace": 102.5
                    }
                ]
            },
            {
                "fixture_id": "cba_gua_lia",
                "sport": Sport.BASKETBALL,
                "props": [
                    {
                        "player_name": "Tremont Waters",
                        "team_name": "Guangdong Southern Tigers",
                        "stat_type": "assists",
                        "line": 8.5,
                        "books": {"1xBet": 2.10, "Pinnacle": 1.89, "SportyBet": 2.02},
                        "l3": 11.3, "l5": 10.2, "l10": 9.6,
                        "opp_def_rank": 25,
                        "pace": 105.0
                    }
                ]
            },
            {
                "fixture_id": "nba_bos_mil",
                "sport": Sport.BASKETBALL,
                "props": [
                    {
                        "player_name": "Giannis Antetokounmpo",
                        "team_name": "Milwaukee Bucks",
                        "stat_type": "pra",
                        "line": 47.5,
                        "books": {"Pinnacle": 1.88, "DraftKings": 1.95, "Bet365": 1.91},
                        "l3": 54.0, "l5": 50.8, "l10": 49.1,
                        "opp_def_rank": 14,
                        "pace": 101.8
                    }
                ]
            },
            {
                "fixture_id": "epl_ars_che",
                "sport": Sport.FOOTBALL,
                "match_metrics": {
                    "home_xg": 1.95,
                    "away_xg": 1.35,
                    "total_line": 2.5,
                    "books_total": {"Bet365": 1.91, "Pinnacle": 1.85, "SportyBet": 1.93},
                    "books_total_under": {"Bet365": 1.95, "Pinnacle": 2.02, "SportyBet": 1.88},
                    "books_btts": {"SportyBet": 1.75, "1xBet": 1.78, "Bet365": 1.72},
                    "books_btts_no": {"SportyBet": 2.02, "1xBet": 2.00, "Bet365": 2.05}
                }
            },
            {
                "fixture_id": "epl_mci_liv",
                "sport": Sport.FOOTBALL,
                "match_metrics": {
                    "home_xg": 2.10,
                    "away_xg": 1.65,
                    "total_line": 3.0,
                    "books_total": {"Pinnacle": 1.92, "Bet365": 1.95, "SportyBet": 1.90},
                    "books_total_under": {"Pinnacle": 1.95, "Bet365": 1.93, "SportyBet": 1.88},
                    "books_btts": {"Bet365": 1.68, "SportyBet": 1.70, "Pinnacle": 1.65},
                    "books_btts_no": {"Bet365": 2.25, "SportyBet": 2.15, "Pinnacle": 2.30}
                }
            }
        ]

        return fixtures, mock_raw_data
