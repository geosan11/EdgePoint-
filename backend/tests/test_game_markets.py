"""Tests for game_markets: multi-book board, no-vig fair prices and EV."""

import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from game_markets import build_board, describe_edge, game_edge_score


def _book(key, h2h=None, spread=None, total=None):
    markets = []
    if h2h:
        markets.append({"key": "h2h", "outcomes": [{"name": n, "price": p} for n, p in h2h]})
    if spread:
        (hp, hprice), (ap, aprice) = spread
        markets.append({"key": "spreads", "outcomes": [
            {"name": "Los Angeles Lakers", "price": hprice, "point": hp},
            {"name": "Golden State Warriors", "price": aprice, "point": ap},
        ]})
    if total:
        point, over, under = total
        markets.append({"key": "totals", "outcomes": [
            {"name": "Over", "price": over, "point": point},
            {"name": "Under", "price": under, "point": point},
        ]})
    return {"key": key, "title": key, "markets": markets}


NBA_EVENT = {
    "id": "evt1",
    "sport_key": "basketball_nba",
    "home_team": "Los Angeles Lakers",
    "away_team": "Golden State Warriors",
    "commence_time": "2030-01-01T03:00:00Z",
    "bookmakers": [
        _book("pinnacle",
              h2h=[("Los Angeles Lakers", 1.70), ("Golden State Warriors", 2.25)],
              spread=((-3.5, 1.95), (3.5, 1.95)),
              total=(226.5, 1.95, 1.95)),
        _book("williamhill",
              h2h=[("Los Angeles Lakers", 1.65), ("Golden State Warriors", 2.40)],
              spread=((-3.5, 1.91), (3.5, 1.91)),
              total=(226.5, 2.10, 1.80)),
        # Off-consensus spread line: must not be compared at -3.5
        _book("onexbet",
              h2h=[("Los Angeles Lakers", 1.68), ("Golden State Warriors", 2.30)],
              spread=((-4.5, 2.05), (4.5, 1.80)),
              total=(226.5, 1.93, 1.93)),
    ],
}


def test_board_uses_mobile_shape_with_away_point_as_spread_line():
    board = build_board(NBA_EVENT)
    assert board["markets"]["spread"]["line"] == 3.5
    assert board["book_odds"]["pinnacle"]["spread"] == {"line": 3.5, "homeOdds": 1.95, "awayOdds": 1.95}
    assert board["book_odds"]["williamhill"]["total"]["overOdds"] == 2.10
    assert board["markets"]["moneyline"]["away"] == 2.40


def test_off_consensus_lines_are_left_out_of_the_comparison():
    board = build_board(NBA_EVENT)
    assert "spread" not in board["book_odds"]["onexbet"]
    assert "moneyline" in board["book_odds"]["onexbet"]


def test_fair_price_is_anchored_to_pinnacle_and_ev_uses_best_retail_price():
    board = build_board(NBA_EVENT)
    over = next(e for e in board["edges"] if e.market_key == "total" and e.side == "over")
    assert over.source == "pinnacle"
    assert abs(over.fair_prob - 0.5) < 1e-9
    assert over.best_book == "williamhill"
    assert over.best_price == 2.10
    assert abs(over.ev_pct - 5.0) < 1e-6


def test_model_edge_is_the_best_plausible_positive_edge():
    board = build_board(NBA_EVENT)
    edge = board["model_edge"]
    assert edge is not None
    assert edge["marketKey"] in {"moneyline", "spread", "total"}
    assert edge["edgePct"] == max(e.ev_pct for e in board["edges"])


def test_consensus_fallback_without_a_sharp_book():
    event = {**NBA_EVENT, "bookmakers": NBA_EVENT["bookmakers"][1:]}
    board = build_board(event)
    assert all(e.source == "consensus" for e in board["edges"])


def test_single_soft_book_produces_no_edges():
    event = {**NBA_EVENT, "bookmakers": NBA_EVENT["bookmakers"][1:2]}
    board = build_board(event)
    assert board["edges"] == []
    assert board["model_edge"] is None
    assert board["book_odds"]["williamhill"]["moneyline"]["home"] == 1.65


def test_three_way_football_moneyline_includes_draw():
    event = {
        "id": "epl1", "home_team": "Arsenal", "away_team": "Chelsea",
        "commence_time": "2030-01-01T15:00:00Z",
        "bookmakers": [
            {"key": "pinnacle", "markets": [{"key": "h2h", "outcomes": [
                {"name": "Arsenal", "price": 1.9}, {"name": "Chelsea", "price": 4.2}, {"name": "Draw", "price": 3.7}]}]},
            {"key": "unibet_eu", "markets": [{"key": "h2h", "outcomes": [
                {"name": "Arsenal", "price": 1.85}, {"name": "Chelsea", "price": 4.5}, {"name": "Draw", "price": 3.6}]}]},
        ],
    }
    board = build_board(event)
    assert set(board["markets"]["moneyline"]) == {"home", "away", "draw", "bestBook"}
    sides = {e.side for e in board["edges"]}
    assert sides == {"home", "away", "draw"}
    probs = sum(e.fair_prob for e in board["edges"])
    assert abs(probs - 1.0) < 1e-3


def test_describe_and_score_are_numbers_only_and_bounded():
    board = build_board(NBA_EVENT)
    over = next(e for e in board["edges"] if e.market_key == "total" and e.side == "over")
    text = describe_edge(over)
    assert "Pinnacle" in text and "William Hill" in text and "+5.0% EV" in text
    assert game_edge_score(over, 60.0) == 70.0
    assert game_edge_score(over, 99.0) == 100.0
