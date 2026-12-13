# EdgePoint typography + monochrome icon polish (Dec 2026)

## Research note
The `refero_*` MCP tools (styles, screens) returned `NO_SUBSCRIPTION` ("Your subscription is not active or has expired") on every call on 13 Dec 2026, so no live Refero styles or screens could be retrieved.
Per the Refero Design method's fallback, this pass is reference-locked to the bundled Refero craft references (typography, icons, color, anti-AI-slop) plus the already-approved APIXER light analytics direction (PR #10) and Sanni's brief.

## Reference lock
- **Primary direction:** APIXER light analytics (PR #10): `#F5F6F8` canvas, white cards, dark `#141517` floating pill nav. This pass makes it sharper and monochrome.
- **Preserve:** light canvas, the 4-tab pill nav, the KPI grid, the teal kickoff bar chart, honest sample/price-source labelling.
- **Borrow only:** the data-terminal habit of putting every number in a tabular mono, and spec-sheet micro labels (all caps, +0.07em).
- **Role rules:** teal `#3A8E8C` is a *data* accent only (chart bars, edge values, live dot). Chrome, CTAs, icons and selected states use ink.
- **Reject:** emoji, rainbow or pastel icon circles, stock icon sets (Lucide/Ionicons/Material), Inter/Roboto/Arial/system-ui, indigo, 800/900 weights.

## Decision ledger
| Decision | Source | Why |
|---|---|---|
| Space Grotesk 700 for display, wordmark and headings, with tight tracking (-0.035em display, -0.03em H2) | Sanni's existing brand fonts + Refero typography guide (tight headlines) | Distinctive geometric grotesk. It isn't a generic UI face. |
| Hanken Grotesk 400/500/600/700 for UI and body | Sanni's brand + one-UI-font rule | Neutral but has character. Readable at 12–16px. |
| JetBrains Mono 400–700 + `tabular-nums` for every number (KPIs, odds, edges, %, kickoff times, axis ticks, delta pills) | Refero "mono accent" pairing + data-dense product rule | Columns of numbers line up. Gives a terminal-grade feel. |
| 7 sizes (12/13/14/16/20/24/26 in app; landing adds 28/36/56 display) and 4 weights | Refero typography: max 6–8 sizes | Fewer sizes give a steadier rhythm. |
| Ink hierarchy `#0B0D10 / #4B5260 / #717886`, hairline `#E5E7EB`, well `#F0F2F5` | Refero color/typography text-color system | Never pure black. 3 text tones, used the same way everywhere. |
| Bespoke `EdgeIcons` (24 grid, 1.75px stroke, square caps, mitred joins, pixel-square dots, currentColor ink) | Refero icons guide: one language, own spec, outline for data-dense UI | Replaces lucide-react-native completely (the package is uninstalled). |
| Monochrome icon wells (ink on `#F0F2F5` with a 1px border) | Brief: no rainbow/pastel circles | Monochrome, consistent wells. |
| Zero emoji | Brief + anti-slop tell #5 | Emoji replaced by EdgeIcons or plain text. |
| Landing: numbered module table with hairlines (not floating cards), mono spec strip, black pill CTAs, recaptured previews | Anti-slop tell #2 (cards everywhere) + brief | Memorable spec-sheet detail. The previews match the shipped app exactly. |

## Icon inventory
Sports: Basketball, Football, Hockey, AmericanFootball, AllSlates.
Nav: LayoutDashboard, CalendarDays, LineChart (Analysis), MoreHorizontal.
KPI: CalendarDays, Activity, Target, Layers3, OddsMatrix, BarChart3.
Signals: Zap/Bolt (pace), Shield/ShieldCheck (defense), Sparkles/Spark (edge), Bookmark/Watchlist, Bell, User/Profile, Filter, Chevron*, Arrow*, Check, Download, Lock, Info, Clock, Radio (live).
