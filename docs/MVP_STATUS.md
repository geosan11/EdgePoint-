# EdgePoint MVP status

_Last updated: 9 Dec 2026 (branch `feat/mvp-completion`)_

**MVP definition:** the app opens to real fixtures and odds across books for the main leagues, served from one central database (no mock data on core screens); a basic analysis/edge per game; a working Watchlist; Track Record; Supabase auth; the waitlist paywall; a scheduled ingest that fills the database from The Odds API; deployed web and an Expo build that runs.

| # | Item | Status | Where |
|---|------|--------|-------|
| 1 | Scheduled ingest from The Odds API into one shared DB (never per user) | **Done** (needs secrets) | `.github/workflows/odds-ingest.yml`, `backend/main.py --run-once`, `/api/cron/ingest`, `backend/supabase_sync.py` |
| 2 | Real fixtures + multi-book odds on core screens, no mock fallback | **Done** (needs env + migration) | `mobile/lib/supabase.ts`, `mobile/lib/fixtureMapper.ts`, `mobile/lib/books.ts`, `mobile/components/OddsMatrix.tsx` |
| 3 | Basic analysis / edge per game | **Done** — market-based no-vig edge (Pinnacle anchor, else consensus) vs best retail price, with a numbers-only explanation | `backend/game_markets.py`, `mobile/lib/homeSelectors.ts#getPrimaryOdds` |
| 4 | Watchlist | **Done** — local (AsyncStorage) + cloud sync to `user_saved_slips` when signed in | `mobile/stores/useBetStore.ts`, `mobile/lib/watchlistSync.ts` |
| 5 | Track Record | **Done** — every posted edge goes to `pick_record` at first price, closing price tracked, graded from final scores | `backend/settlement.py`, `backend/supabase_sync.py`, `mobile/app/(tabs)/record.tsx` |
| 6 | Auth via Supabase | **Done** — email/password, session persisted, Pro read from `profiles` | `mobile/lib/auth.ts`, `mobile/app/auth.tsx`, More tab |
| 7 | Waitlist paywall | **Replaced** by Paystack web billing when `EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY` is set (waitlist remains as fallback) | `mobile/components/PaywallModal.tsx`, `waitlist` table |
| 8 | Deployed web | **Partial** — `npm run build:web` passes; live site needs the EXPO_PUBLIC_* env vars and a redeploy | root `vercel.json` |
| 9 | Expo native build | **Partial** — bundles for web; no EAS config / device build verified yet | `mobile/app.json` |
| 10 | Player props, steam radar, insights, community, pick log | **Out of MVP** — still sample/mock data (labelled) | `mobile/lib/supabase.ts` MOCK_* |
| 11 | Paystack web billing & 14-day card-first trial | **Code complete** — needs Paystack keys, plan codes, webhook URL, and migrations 09/10 applied | `api/billing/*`, `mobile/lib/billing.ts`, `mobile/app/billing/return.tsx` |
| 12 | Betting-logic rules from lessons_learned (no ML, cushion on Unders, avoid key-number lines…) | **Missing** — next iteration on top of the edge engine | — |

## Known limits
- The Odds API does not carry SportyBet / Bet9ja / BetKing. Live boards compare the books it does carry (Pinnacle, 1xBet, Betway, William Hill, Unibet…). SportyBet still shows first wherever its prices exist.
- Free Odds API plan (500 credits/month) ≈ one ingest a day for the 6 default leagues (~18–30 credits a run).
- Only basketball and football are supported by the schema (`sport` CHECK).

## SportyBet prices and player/stats data
- SportyBet has no public official API.
- We are evaluating third-party odds aggregators for SportyBet prices, and player/stats data sources. Nothing is integrated yet.
- Until a real SportyBet feed exists, live (non-sample) views do not show SportyBet prices: they show "—" or "Coming soon". Sample views keep the "(sample)" label.
