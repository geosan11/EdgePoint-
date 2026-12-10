import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MarketType, ParlayLeg, Prediction, Sport } from '../lib/types';

interface BetStoreState {
  // Filters
  selectedSport: Sport | 'all';
  selectedMarket: MarketType | 'all';
  minEdgeScore: number;
  setSport: (sport: Sport | 'all') => void;
  setMarket: (market: MarketType | 'all') => void;
  setMinEdgeScore: (score: number) => void;

  // Slip Builder
  slipLegs: ParlayLeg[];
  addLegToSlip: (prediction: Prediction) => void;
  addCustomLeg: (leg: ParlayLeg) => void;
  toggleCustomLeg: (leg: ParlayLeg) => void;
  removeLegFromSlip: (predictionId: string) => void;
  clearSlip: () => void;
  isLegInSlip: (predictionId: string) => boolean;

  // Currency & Subscription State
  currency: 'USD' | 'NGN';
  setCurrency: (c: 'USD' | 'NGN') => void;

  // Subscription State
  isPro: boolean;
  setPro: (isPro: boolean) => void;
  toggleProMock: () => void;

  // Paywall Modal State
  isPaywallVisible: boolean;
  openPaywall: () => void;
  closePaywall: () => void;

  // Calculated Slip Metrics
  getSlipMetrics: () => {
    totalOdds: number;
    jointProb: number;
    jointEv: number;
  };
}

export const useBetStore = create<BetStoreState>()(
  persist(
    (set, get) => ({
      selectedSport: 'all',
      selectedMarket: 'all',
      minEdgeScore: 0,
      setSport: (sport) => set({ selectedSport: sport, selectedMarket: 'all' }),
      setMarket: (market) => set({ selectedMarket: market }),
      setMinEdgeScore: (minEdgeScore) => set({ minEdgeScore }),

      slipLegs: [],
      addLegToSlip: (pred) => {
        const existing = get().slipLegs.find((leg) => leg.prediction_id === pred.id);
        if (existing) return;

        const propTitle = `${pred.player_name ? pred.player_name + ' ' : ''}${pred.selection} ${pred.line !== undefined ? pred.line : ''}`.trim();
        const newLeg: ParlayLeg = {
          prediction_id: pred.id,
          fixture: pred.match_title,
          prop: propTitle,
          selection: pred.selection,
          odds: pred.sportsbook_odds,
          ev: `+${pred.ev_percentage}% EV`,
          bookmaker: pred.best_bookmaker,
          edge_score: pred.edge_score,
        };

        set((state) => ({ slipLegs: [...state.slipLegs, newLeg] }));
      },
      addCustomLeg: (leg) => {
        const existing = get().slipLegs.find((l) => l.prediction_id === leg.prediction_id);
        if (existing) return;
        set((state) => ({ slipLegs: [...state.slipLegs, leg] }));
      },
      toggleCustomLeg: (leg) => {
        const exists = get().slipLegs.some((l) => l.prediction_id === leg.prediction_id);
        if (exists) {
          set((state) => ({
            slipLegs: state.slipLegs.filter((l) => l.prediction_id !== leg.prediction_id),
          }));
        } else {
          set((state) => ({ slipLegs: [...state.slipLegs, leg] }));
        }
      },
      removeLegFromSlip: (predictionId) => {
        set((state) => ({
          slipLegs: state.slipLegs.filter((leg) => leg.prediction_id !== predictionId),
        }));
      },
      clearSlip: () => set({ slipLegs: [] }),
      isLegInSlip: (predictionId) => {
        return get().slipLegs.some((leg) => leg.prediction_id === predictionId);
      },

      currency: 'NGN',
      setCurrency: (currency) => set({ currency }),

      isPro: false,
      setPro: (isPro) => set({ isPro }),
      toggleProMock: () => set((state) => ({ isPro: !state.isPro })),

      isPaywallVisible: false,
      openPaywall: () => set({ isPaywallVisible: true }),
      closePaywall: () => set({ isPaywallVisible: false }),

      getSlipMetrics: () => {
        const { slipLegs } = get();
        if (slipLegs.length === 0) {
          return { totalOdds: 1.0, jointProb: 1.0, jointEv: 0 };
        }

        let totalOdds = 1.0;
        let jointProb = 1.0;

        for (const leg of slipLegs) {
          totalOdds *= leg.odds;
          const estProb = 1.0 / leg.odds + 0.05;
          jointProb *= Math.min(0.9, estProb);
        }

        const correlationMultiplier = slipLegs.length > 1 ? 1.08 : 1.0;
        jointProb = Math.min(0.95, jointProb * correlationMultiplier);

        const jointEv = Math.round((jointProb * totalOdds - 1.0) * 1000) / 10;

        return {
          totalOdds: Math.round(totalOdds * 100) / 100,
          jointProb: Math.round(jointProb * 1000) / 1000,
          jointEv,
        };
      },
    }),
    {
      name: 'edgepoint-bet-storage',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        currency: state.currency,
        slipLegs: state.slipLegs,
        isPro: state.isPro,
      }),
    }
  )
);
