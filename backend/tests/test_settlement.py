"""Tests for settlement grading."""

import os
import sys

import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from settlement import parse_final_score, settle


@pytest.mark.parametrize("market,side,line,home,away,expected", [
    ("moneyline", "home", None, 110, 100, "won"),
    ("moneyline", "away", None, 110, 100, "lost"),
    ("moneyline", "draw", None, 1, 1, "won"),
    ("moneyline", "home", None, 1, 1, "push"),
    ("spread", "home", -3.5, 110, 107, "lost"),
    ("spread", "home", -3.5, 110, 106, "won"),
    ("spread", "away", 3.5, 107, 110, "won"),
    ("spread", "away", 3.0, 103, 100, "push"),
    ("total", "over", 226.5, 120, 110, "won"),
    ("total", "under", 226.5, 120, 110, "lost"),
    ("total", "under", 230.0, 120, 110, "push"),
])
def test_settle(market, side, line, home, away, expected):
    assert settle(market, side, line, home, away) == expected


def test_settle_rejects_unknown_market():
    with pytest.raises(ValueError):
        settle("player_points", "over", 20.5, 1, 0)


def test_parse_final_score_only_for_completed_events():
    event = {"completed": True, "home_team": "A", "away_team": "B",
             "scores": [{"name": "A", "score": "101"}, {"name": "B", "score": "99"}]}
    assert parse_final_score(event) == (101, 99)
    assert parse_final_score({**event, "completed": False}) is None
    assert parse_final_score({**event, "scores": None}) is None


def test_btts_settles_both_sides():
    assert settle("btts", "yes", None, 1, 1) == "won"
    assert settle("btts", "yes", None, 2, 0) == "lost"
    assert settle("btts", "no", None, 0, 0) == "won"
    assert settle("btts", "no", None, 3, 1) == "lost"
