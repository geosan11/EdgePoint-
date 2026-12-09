"""
EdgePoint+ game-market analysis.

Turns one The Odds API event (h2h / spreads / totals across many books) into:

1. book_odds  -- each book's prices at the consensus line, in the mobile
   MatchFixture.bookOdds shape, so the Odds Matrix can compare books.
2. markets    -- the best available price per side across books.
3. edges      -- a no-vig fair probability per side (anchored to a sharp
   book such as Pinnacle when one is quoting, otherwise the average no-vig
   price across every book) and the EV of the best retail price against it.

This is a market-based edge, not a stats model: it says "this book is paying
more than the sharp/consensus market thinks the outcome is worth". It needs no
paid data beyond the odds call the scheduled ingest already makes.

Pure functions only -- no I/O -- so they are cheap to unit test.
"""

from __future__ import annotations

from collections import Counter
from dataclasses import asdict, dataclass
from statistics import median
from typing import Any, Dict, List, Optional, Tuple

# Books whose prices we trust as the "true" market, in priority order.
SHARP_BOOKS: Tuple[str, ...] = ("pinnacle", "betfair_ex_eu", "betfair_ex_uk", "matchbook", "smarkets")

# Exchanges: good for fair prices, but not a price a normal user "takes", so
# they never count as the best available price.
EXCHANGE_BOOKS = {"betfair_ex_eu", "betfair_ex_uk", "betfair_ex_au", "matchbook", "smarkets"}

# Guard rails against stale or broken lines.
MAX_PLAUSIBLE_EV_PCT = 25.0
MIN_BOOKS_FOR_CONSENSUS = 2

BOOK_LABELS: Dict[str, str] = {
    "pinnacle": "Pinnacle",
    "betfair_ex_eu": "Betfair Exchange",
    "betfair_ex_uk": "Betfair Exchange",
    "matchbook": "Matchbook",
    "smarkets": "Smarkets",
    "williamhill": "William Hill",
    "unibet_eu": "Unibet",
    "unibet_uk": "Unibet",
    "onexbet": "1xBet",
    "marathonbet": "Marathon Bet",
    "betsson": "Betsson",
    "nordicbet": "NordicBet",
    "sport888": "888sport",
    "betonlineag": "BetOnline",
    "draftkings": "DraftKings",
    "fanduel": "FanDuel",
    "betmgm": "BetMGM",
    "bovada": "Bovada",
    "coolbet": "Coolbet",
    "everygame": "Everygame",
    "gtbets": "GTbets",
    "suprabets": "Suprabets",
    "tipico_de": "Tipico",
    "betclic": "Betclic",
    "winamax_fr": "Winamax",
    "skybet": "Sky Bet",
    "paddypower": "Paddy Power",
    "ladbrokes_uk": "Ladbrokes",
    "coral": "Coral",
    "betvictor": "BetVictor",
    "betway": "Betway",
    "leovegas": "LeoVegas",
    "grosvenor": "Grosvenor",
}

MARKET_LABELS = {"moneyline": "Moneyline", "spread": "Spread", "total": "Total"}


def book_label(key: str) -> str:
    return BOOK_LABELS.get(key, key.replace("_", " ").title())


@dataclass
class GameEdge:
    market_key: str          # 'moneyline' | 'spread' | 'total'
    side: str                # 'home' | 'away' | 'draw' | 'over' | 'under'
    line: Optional[float]    # side's own point (spread) or the total; None for moneyline
    fair_prob: float         # no-vig probability
    fair_odds: float
    best_price: float
    best_book: str
    ev_pct: float
    source: str              # e.g. 'pinnacle' or 'consensus'
    books_compared: int
    pick: str                # human label, e.g. 'Lakers -3.5', 'Over 226.5', 'Draw'

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


def _no_vig(prices: List[float]) -> Optional[List[float]]:
    if not prices or any(p is None or p <= 1.0 for p in prices):
        return None
    implied = [1.0 / p for p in prices]
    total = sum(implied)
    return [i / total for i in implied]


def _fmt_point(point: float) -> str:
    text = f"{point:g}"
    return f"+{text}" if point > 0 else text


def _consensus_point(points_by_book: Dict[str, float]) -> Optional[float]:
    """Sharp book's line if one is quoting, else the most common line (ties -> nearest the median)."""
    if not points_by_book:
        return None
    for sharp in SHARP_BOOKS:
        if sharp in points_by_book:
            return points_by_book[sharp]
    counts = Counter(points_by_book.values())
    top = max(counts.values())
    candidates = [p for p, c in counts.items() if c == top]
    mid = median(points_by_book.values())
    return min(candidates, key=lambda p: (abs(p - mid), p))


def extract_book_markets(event: Dict[str, Any]) -> Dict[str, Dict[str, Any]]:
    """
    Raw per-book prices: {book: {'moneyline': {...}, 'spreads': {...}, 'totals': {...}}}.
    Spreads are keyed by the HOME point so books can be grouped by line.
    """
    home, away = event.get("home_team"), event.get("away_team")
    out: Dict[str, Dict[str, Any]] = {}
    for book in event.get("bookmakers", []) or []:
        key = book.get("key")
        if not key:
            continue
        entry: Dict[str, Any] = {}
        for market in book.get("markets", []) or []:
            outcomes = market.get("outcomes", []) or []
            mkey = market.get("key")
            if mkey == "h2h":
                ml: Dict[str, float] = {}
                for o in outcomes:
                    if o.get("name") == home:
                        ml["home"] = float(o["price"])
                    elif o.get("name") == away:
                        ml["away"] = float(o["price"])
                    elif str(o.get("name", "")).lower() == "draw":
                        ml["draw"] = float(o["price"])
                if "home" in ml and "away" in ml:
                    entry["moneyline"] = ml
            elif mkey == "spreads":
                sp: Dict[str, Any] = {}
                for o in outcomes:
                    if o.get("point") is None:
                        continue
                    if o.get("name") == home:
                        sp["home_point"] = float(o["point"])
                        sp["home"] = float(o["price"])
                    elif o.get("name") == away:
                        sp["away_point"] = float(o["point"])
                        sp["away"] = float(o["price"])
                if {"home", "away", "home_point"} <= sp.keys():
                    entry["spreads"] = sp
            elif mkey == "totals":
                tt: Dict[str, Any] = {}
                for o in outcomes:
                    name = str(o.get("name", "")).lower()
                    if o.get("point") is None:
                        continue
                    if name == "over":
                        tt["over"] = float(o["price"])
                        tt["point"] = float(o["point"])
                    elif name == "under":
                        tt["under"] = float(o["price"])
                if {"over", "under", "point"} <= tt.keys():
                    entry["totals"] = tt
        if entry:
            out[key] = entry
    return out


def _fair_probs(prices_by_book: Dict[str, List[float]]) -> Optional[Tuple[List[float], str]]:
    for sharp in SHARP_BOOKS:
        if sharp in prices_by_book:
            probs = _no_vig(prices_by_book[sharp])
            if probs:
                return probs, sharp
    devigged = [p for p in (_no_vig(v) for v in prices_by_book.values()) if p]
    if len(devigged) < MIN_BOOKS_FOR_CONSENSUS:
        return None
    n = len(devigged[0])
    avg = [sum(d[i] for d in devigged) / len(devigged) for i in range(n)]
    total = sum(avg)
    return [a / total for a in avg], "consensus"


def _edges_for_market(
    market_key: str,
    sides: List[str],
    picks: List[str],
    lines: List[Optional[float]],
    prices_by_book: Dict[str, List[float]],
) -> List[GameEdge]:
    fair = _fair_probs(prices_by_book)
    if not fair:
        return []
    probs, source = fair
    edges: List[GameEdge] = []
    for i, side in enumerate(sides):
        retail = {b: p[i] for b, p in prices_by_book.items() if b not in EXCHANGE_BOOKS}
        if not retail:
            continue
        best_book = max(retail, key=lambda b: (retail[b], b))
        best_price = retail[best_book]
        prob = probs[i]
        edges.append(GameEdge(
            market_key=market_key,
            side=side,
            line=lines[i],
            fair_prob=round(prob, 4),
            fair_odds=round(1.0 / prob, 3) if prob > 0 else 99.0,
            best_price=round(best_price, 3),
            best_book=best_book,
            ev_pct=round((prob * best_price - 1.0) * 100.0, 2),
            source=source,
            books_compared=len(prices_by_book),
            pick=picks[i],
        ))
    return edges


def build_board(event: Dict[str, Any]) -> Dict[str, Any]:
    """
    Returns {'book_odds', 'markets', 'edges', 'model_edge', 'books'} for one event.
    book_odds / markets use the mobile MatchFixture shape, where a spread
    'line' is the AWAY team's point (that's how the Odds Matrix labels rows).
    """
    home, away = event.get("home_team", ""), event.get("away_team", "")
    raw = extract_book_markets(event)

    book_odds: Dict[str, Dict[str, Any]] = {b: {} for b in raw}
    edges: List[GameEdge] = []
    markets: Dict[str, Any] = {}

    # --- Moneyline -------------------------------------------------------
    ml_books = {b: m["moneyline"] for b, m in raw.items() if "moneyline" in m}
    has_draw = any("draw" in v for v in ml_books.values())
    if has_draw:
        ml_books = {b: v for b, v in ml_books.items() if "draw" in v}
    if ml_books:
        sides = ["home", "away"] + (["draw"] if has_draw else [])
        prices = {b: [v[s] for s in sides] for b, v in ml_books.items()}
        for b, v in ml_books.items():
            book_odds[b]["moneyline"] = {s: v[s] for s in sides}
        edges += _edges_for_market(
            "moneyline", sides, [f"{home} ML", f"{away} ML", "Draw"][: len(sides)], [None] * len(sides), prices
        )
        best = {s: max(v[s] for v in ml_books.values()) for s in sides}
        best_book = max(ml_books, key=lambda b: (ml_books[b]["home"], b))
        markets["moneyline"] = {**best, "bestBook": book_label(best_book)}

    # --- Spread (grouped at the consensus home point) ---------------------
    sp_points = {b: m["spreads"]["home_point"] for b, m in raw.items() if "spreads" in m}
    home_point = _consensus_point(sp_points)
    if home_point is not None:
        at_line = {b: raw[b]["spreads"] for b, p in sp_points.items() if p == home_point}
        away_point = -home_point
        prices = {b: [v["home"], v["away"]] for b, v in at_line.items()}
        for b, v in at_line.items():
            book_odds[b]["spread"] = {"line": away_point, "homeOdds": v["home"], "awayOdds": v["away"]}
        edges += _edges_for_market(
            "spread", ["home", "away"],
            [f"{home} {_fmt_point(home_point)}", f"{away} {_fmt_point(away_point)}"],
            [home_point, away_point], prices,
        )
        best_book = max(at_line, key=lambda b: (at_line[b]["home"], b))
        markets["spread"] = {
            "line": away_point,
            "homeOdds": max(v["home"] for v in at_line.values()),
            "awayOdds": max(v["away"] for v in at_line.values()),
            "bestBook": book_label(best_book),
        }

    # --- Total (grouped at the consensus point) ---------------------------
    tt_points = {b: m["totals"]["point"] for b, m in raw.items() if "totals" in m}
    total_point = _consensus_point(tt_points)
    if total_point is not None:
        at_line = {b: raw[b]["totals"] for b, p in tt_points.items() if p == total_point}
        prices = {b: [v["over"], v["under"]] for b, v in at_line.items()}
        for b, v in at_line.items():
            book_odds[b]["total"] = {"line": total_point, "overOdds": v["over"], "underOdds": v["under"]}
        edges += _edges_for_market(
            "total", ["over", "under"], [f"Over {total_point:g}", f"Under {total_point:g}"],
            [total_point, total_point], prices,
        )
        best_book = max(at_line, key=lambda b: (at_line[b]["over"], b))
        markets["total"] = {
            "line": total_point,
            "overOdds": max(v["over"] for v in at_line.values()),
            "underOdds": max(v["under"] for v in at_line.values()),
            "bestBook": book_label(best_book),
        }

    book_odds = {b: v for b, v in book_odds.items() if v}
    plausible = [e for e in edges if e.ev_pct <= MAX_PLAUSIBLE_EV_PCT]
    top = max(plausible, key=lambda e: e.ev_pct, default=None)
    model_edge = None
    if top and top.ev_pct > 0:
        model_edge = {
            "market": MARKET_LABELS[top.market_key],
            "pick": top.pick,
            "edgePct": top.ev_pct,
            "modelProb": top.fair_prob,
            "marketKey": top.market_key,
            "side": top.side,
            "book": top.best_book,
            "bookLabel": book_label(top.best_book),
            "price": top.best_price,
            "source": top.source,
        }

    return {
        "book_odds": book_odds,
        "markets": markets,
        "edges": edges,
        "model_edge": model_edge,
        "books": sorted(book_odds.keys()),
    }


def describe_edge(edge: GameEdge) -> str:
    """One-sentence, numbers-only explanation of an edge (no invented narrative)."""
    anchor = book_label(edge.source) + " no-vig price" if edge.source != "consensus" else "The no-vig consensus"
    return (
        f"{anchor} puts {edge.pick} at {edge.fair_prob * 100:.1f}% (fair {edge.fair_odds:.2f}); "
        f"{book_label(edge.best_book)} pays {edge.best_price:.2f} "
        f"({100.0 / edge.best_price:.1f}% implied), {edge.ev_pct:+.1f}% EV across {edge.books_compared} books."
    )


def game_edge_score(edge: GameEdge, base_score: float) -> float:
    """
    EdgeScore for a game market: the shared EV-based score plus confidence
    for a sharp-anchored fair price and for broad book coverage.
    """
    bonus = 0.0
    if edge.source != "consensus":
        bonus += 10.0
    if edge.books_compared >= 5:
        bonus += 5.0
    return round(max(0.0, min(100.0, base_score + bonus)), 1)
