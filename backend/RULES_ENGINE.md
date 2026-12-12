# Rules engine v2

EdgePoint is an analysis and odds-comparison tool. The rules engine encodes the
knowledge-pack rules (sections 4.1-4.8) and the Dec 9-12 learning-log lessons
as code. It never sizes, stakes or places anything.

## Layers

| Layer | Module | What it does |
|---|---|---|
| Market normalisation | `game_markets.py` | Parses The Odds API h2h / spreads / totals / btts, plus period markets (`spreads_h1`, `totals_h1`, `totals_q1`) when present. De-vigs at the sharp book (Pinnacle first) or the consensus. Malformed outcomes are skipped. |
| Opening lines | `line_tracker.py` | Records the first consensus line seen per fixture/market/period, then the latest. Stores: in-memory (mock/tests), SQLite (`LINE_SNAPSHOT_DB_PATH`), Supabase `line_openers` (migration 11). |
| Leg rules | `rules_engine.py` | Hard vetoes (pick removed, reason kept) and soft warnings (score multipliers and badges). |
| Sets | `analysis_sets.py` | Core Analysis Set and optional High-Variance Set. |

## Hard vetoes

| Code | Rule |
|---|---|
| `moneyline` | No moneylines. A football draw is allowed in the High-Variance Set only. |
| `basketball_short_favourite_line` | Basketball lines from -1.5 to 0 behave like a moneyline. |
| `low_odds_filler` | Local reference price below 1.15. |
| `total_moved_against` | Full-game total moved 3+ points against the side since EdgePoint first saw it. |
| `spread_collapse_period_handicap` | 1H/1Q handicap on the opening favourite after its full-game spread shrank 4+ points. |
| `ncaa_mismatch_under` | NCAA Under with a full-game spread of 20 or more. |
| `football_h1_under_no_cushion` | Football 1H Under 1.5 or lower without 10+ games at an 80%+ under rate. |
| `edge_gone_at_local_price` | Model edge is below `MIN_LOCAL_EDGE_PCT` at the local reference price. This only keeps the pick out of sets. The cross-book comparison stays on the board. |
| Set: `contradictory_legs`, `duplicate_leg` | Opposite sides of one game, or the same pick twice. |
| Set: `same_game_under_plus_period_handicap` | Under and 1H handicap from one game in a set of 5 legs or fewer. |
| Set: `football_too_many_legs` | 6+ football legs. |
| Cross-set: `cross_set_duplicate`, `cross_set_same_side`, `cross_set_same_market_family` | One game can only sink one set. A second pick on a game must be a different market family, such as a total next to a spread. |

## Soft warnings (multiplier)

| Code | x | Source |
|---|---|---|
| `ncaa_injury_unknown` | 0.90 | No NCAA injury feed. The engine treats that as unknown and never as healthy. |
| `ncaa_big_favourite` | 0.80 | -17.5+ favourites covered 20/55 in the Dec logs. |
| `ncaa_big_dog_blowout_risk` | 0.90 | Big favourites can still run it up. |
| `nba_home_favourite` | 0.90 | Home favourites of -4.5 or more went 0/3 on Dec 10. Small sample. |
| `short_handed_favourite` | 0.80 | Favourite missing key players. Needs an injury feed. |
| `period_no_timing_reason` | 0.85 | 1H/1Q leg with no written timing reason. Keeps it out of Core. |
| `thin_period_cushion` | 0.80 | Basketball 1H total with less than 4 points of room vs the projection, or 1Q with less than 2.5. Keeps it out of Core. |
| `period_cushion_unverified` | 0.90 | No period projection to check the cushion against. |
| `quarter_or_combo` | 0.90 | Quarter and combo markets. |
| `football_result_market` | 0.80 | Draw. High-Variance Set only. |
| Set: `high_variance` | badge | Combined odds of 15+. |
| Set: `mixed_many_legs` | badge | 6+ legs across sports. |

## Price honesty

Every leg carries `price_source`:

- `direct`: a `LOCAL_BOOK_KEYS` book quoted this exact side and line in the run.
- `estimated_haircut`: the best comparison price x `LOCAL_BOOK_HAIRCUT` (default 0.95). The leg's `price_note` says it is not a live local quote.

## Sets

- **Core Analysis Set:** 2-5 legs with combined local reference odds of 15.0 or less. Basketball comes first, with one pick per fixture. It uses full-game legs, plus period legs that have a timing reason and a verified cushion. No legs are added just to reach the 8-15 band.
- **High-Variance Set:** combined odds of 15.0 or more, 3-8 legs, and at most 5 football legs. It shares no pick, side or market family on any game with Core.

API: `GET /api/analysis-sets` (Pro). `GET /api/parlay/daily` still returns the Core set in the legacy shape.

## Optional sports.db enrichment

`sportsdb_context.py` reads `SPORTS_DB_PATH` (e.g. `/workspace/sportsdata/sports.db`) read-only when it is set and the file exists:

- last-5 1H totals (and 1Q for NBA/WNBA) -> `projected_total` for the cushion checks,
- the NBA/WNBA injury snapshot -> `injury_report_available` and key players Out (20+ average minutes over the last 10 games),
- EPL / La Liga first-half history -> the `(games, unders)` sample for the 1H Under rule.

Teams that can't be matched, games older than `SPORTS_DB_MAX_STALE_DAYS` (7) and injury snapshots older than `SPORTS_DB_INJURY_MAX_AGE_HOURS` (36) are ignored and treated as unknown. The database currently runs through 17 Nov 2026, so on today's slates it adds nothing until it is refreshed. It is box-only and is never shipped to Vercel.

## Mobile

The Watchlist tab's "Analysis sets" view shows the Core Analysis Set, the High-Variance Set and a "Dropped by rules" list. It reads `EXPO_PUBLIC_ANALYTICS_API_URL`/api/analysis-sets first, then the Supabase `analysis_sets` table, then the legacy `curated_parlays` row. Each leg shows a "Quote" (direct) or "Est." (estimated haircut) badge, and the price note says when a price isn't a live SportyBet quote.
