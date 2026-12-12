"""
EdgePoint+ settlement: grade game-market picks from final scores.

Pure functions. Scores come from The Odds API /scores endpoint, fetched by the
scheduled ingest (never per user).
"""

from __future__ import annotations

from typing import Any, Dict, Optional, Tuple


def settle(market_key: str, side: str, line: Optional[float], home_score: int, away_score: int) -> str:
    """Returns 'won', 'lost' or 'push'. Scores include overtime, as books settle NBA/NCAA."""
    if market_key == "moneyline":
        if side == "draw":
            return "won" if home_score == away_score else "lost"
        if home_score == away_score:
            # A tie in a 2-way market (no draw option offered) is a push.
            return "push"
        home_won = home_score > away_score
        return "won" if (home_won if side == "home" else not home_won) else "lost"

    if market_key == "btts":
        both = home_score > 0 and away_score > 0
        return "won" if (both if side == "yes" else not both) else "lost"

    if market_key == "spread":
        if line is None:
            raise ValueError("spread needs a line")
        mine, theirs = (home_score, away_score) if side == "home" else (away_score, home_score)
        margin = mine + line - theirs
    elif market_key == "total":
        if line is None:
            raise ValueError("total needs a line")
        total = home_score + away_score
        margin = (total - line) if side == "over" else (line - total)
    else:
        raise ValueError(f"unsupported market {market_key}")

    if margin > 0:
        return "won"
    if margin == 0:
        return "push"
    return "lost"


def parse_final_score(event: Dict[str, Any]) -> Optional[Tuple[int, int]]:
    """(home, away) for a completed /scores event, else None."""
    if not event.get("completed"):
        return None
    scores = event.get("scores") or []
    by_name = {s.get("name"): s.get("score") for s in scores}
    try:
        return int(by_name[event["home_team"]]), int(by_name[event["away_team"]])
    except (KeyError, TypeError, ValueError):
        return None
