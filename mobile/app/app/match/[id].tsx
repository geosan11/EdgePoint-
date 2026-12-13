import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  AlertCircle,
  ArrowLeft,
  Bookmark,
  Check,
  ChevronRight,
  Clock,
  Flame,
  Info,
  Radio,
  Share2,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from '../../../components/icons/EdgeIcons';
import { OddsMatrix } from '../../../components/OddsMatrix';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Progress,
  Separator,
  Skeleton,
  Text,
} from '../../../components/reusables';
import {
  fairOdds,
  formatKickoffWAT,
  generateKeyInsight,
  getFixtureMarketEdge,
  getPrimaryOdds,
  getTeamMonogram,
  winProb,
} from '../../../lib/homeSelectors';
import { getFixtures, getPredictions, isSupabaseConfigured, MOCK_FIXTURES, MOCK_PREDICTIONS } from '../../../lib/supabase';
import { MatchFixture, Prediction } from '../../../lib/types';
import { useBetStore } from '../../../stores/useBetStore';

export default function MatchDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { toggleCustomLeg, isLegInSlip } = useBetStore();

  const [fixture, setFixture] = useState<MatchFixture | null>(null);
  const [prediction, setPrediction] = useState<Prediction | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    async function loadData() {
      try {
        setLoading(true);
        const [fixtures, predictions] = await Promise.all([
          getFixtures(),
          getPredictions(),
        ]);

        if (!isMounted) return;

        // Find matching fixture by id
        // Live builds never substitute sample data: an unknown id shows "Match Not Found".
        let matchedFix = fixtures.find((f) => f.id === id);
        if (!matchedFix && !isSupabaseConfigured) {
          matchedFix = MOCK_FIXTURES.find((f) => f.id === id) || fixtures[0] || MOCK_FIXTURES[0];
        }

        // Associated prediction: prefer the one matching the fixture's edge market/side
        const fixturePreds = predictions.filter((p) => p.fixture_id === matchedFix?.id);
        const edgeSide = matchedFix?.modelEdge?.side;
        const matchedPred =
          fixturePreds.find((p) => p.analysis_notes?.side && p.analysis_notes.side === edgeSide) ||
          fixturePreds[0] ||
          (!isSupabaseConfigured ? MOCK_PREDICTIONS.find((p) => p.fixture_id === matchedFix?.id) : undefined) ||
          null;

        setFixture(matchedFix ?? null);
        setPrediction(matchedPred);
      } catch (err) {
        console.error('Failed to load match detail:', err);
        if (!isSupabaseConfigured) {
          const fallbackFix = MOCK_FIXTURES.find((f) => f.id === id) || MOCK_FIXTURES[0];
          setFixture(fallbackFix);
          setPrediction(MOCK_PREDICTIONS.find((p) => p.fixture_id === fallbackFix.id) || null);
        } else {
          setFixture(null);
          setPrediction(null);
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    loadData();
    return () => {
      isMounted = false;
    };
  }, [id]);

  const homeCrest = useMemo(
    () => getTeamMonogram(fixture?.homeTeam || 'Home Team'),
    [fixture?.homeTeam]
  );
  const awayCrest = useMemo(
    () => getTeamMonogram(fixture?.awayTeam || 'Away Team'),
    [fixture?.awayTeam]
  );

  const isLive = fixture?.status === 'live' && fixture?.dataSource === 'live';
  const isSample = fixture?.dataSource !== 'live';

  // Derived metrics via single source edge selector
  const fixtureMarketEdge = useMemo(() => {
    return getFixtureMarketEdge(fixture, prediction);
  }, [fixture, prediction]);

  const edgePct = fixtureMarketEdge.edgePct;
  const marketLabel = fixtureMarketEdge.marketLabel;
  const edgeScore = fixtureMarketEdge.edgeScore ?? prediction?.edge_score ?? null;
  const hasValidEdgeScore = typeof edgeScore === 'number' && edgeScore > 0 && edgeScore <= 100;

  const probability = winProb(prediction) || winProb(fixture);
  const fairOddsVal = fairOdds(probability);

  const primary = getPrimaryOdds(fixture, fixture?.modelEdge?.marketKey, fixture?.modelEdge?.side);
  const isSampleFixture = fixture?.dataSource !== 'live';
  const rawOdds = primary.odds ?? prediction?.sportsbook_odds ?? null;
  const rawLabel = primary.odds !== null ? primary.label : prediction?.best_bookmaker || primary.label;
  const hideSporty = !isSampleFixture && /sportybet/i.test(rawLabel || '');
  const sportyOdds = hideSporty ? null : rawOdds;
  const primaryLabel = hideSporty ? 'Best book' : isSampleFixture && /sportybet/i.test(rawLabel || '') ? 'SportyBet (sample)' : rawLabel;

  const keyInsight = generateKeyInsight({
    summary: typeof prediction?.analysis_notes?.summary === 'string' ? prediction.analysis_notes.summary : undefined,
    bookName: primaryLabel,
    pickName: fixtureMarketEdge.pickName || fixture?.modelEdge?.pick || prediction?.match_title,
    modelProb: probability,
    sportyOdds,
    edgePct,
  });

  const pickName = fixtureMarketEdge.pickName || fixture?.modelEdge?.pick || `${prediction?.selection || 'Sharp Pick'} (${marketLabel})`;
  const legId = prediction?.id || fixture?.id || '';
  const legInSlip = isLegInSlip(legId);

  const handleToggleSlip = () => {
    if (!fixture) return;
    toggleCustomLeg({
      prediction_id: legId,
      fixture: `${fixture.awayTeam} vs ${fixture.homeTeam}`,
      prop: fixture.modelEdge?.market || 'Model Edge',
      selection: pickName,
      odds: sportyOdds ?? 1.9,
      ev: `+${edgePct.toFixed(1)}% EV`,
      bookmaker: primaryLabel,
      edge_score: edgeScore ?? undefined,
    });
  };

  if (loading) {
    return (
      <ScrollView
        className="flex-1 bg-[#F5F6F8]"
        contentContainerStyle={{
          alignItems: 'center',
          paddingHorizontal: 16,
          paddingTop: 16,
          paddingBottom: 80,
        }}
      >
        <View className="w-full max-w-[560px]">
          <Skeleton className="h-10 w-24 mb-4 rounded-xl" />
          <Skeleton className="h-44 w-full mb-4 rounded-[20px]" />
          <Skeleton className="h-28 w-full mb-4 rounded-[20px]" />
          <Skeleton className="h-64 w-full rounded-[20px]" />
        </View>
      </ScrollView>
    );
  }

  if (!fixture) {
    return (
      <View className="flex-1 bg-[#F5F6F8] items-center justify-center p-6">
        <Text className="font-display text-lg font-bold text-[#0B0D10] mb-2">Match Not Found</Text>
        <Text className="font-sans text-sm text-[#4B5260] text-center mb-6">
          The requested fixture could not be located in today's active slate.
        </Text>
        <Button variant="default" onPress={() => router.back()}>
          <Text className="font-sans text-white font-semibold">Go Back</Text>
        </Button>
      </View>
    );
  }

  return (
    <ScrollView
      className="flex-1 bg-[#F5F6F8]"
      contentContainerStyle={{
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingTop: 16,
        paddingBottom: 128,
      }}
      showsVerticalScrollIndicator={false}
    >
      <View className="w-full max-w-[560px]">
        {/* Navigation Bar */}
        <View className="flex-row items-center justify-between mb-4">
          <TouchableOpacity
            className="flex-row items-center bg-white px-3 py-2 rounded-xl border border-[#ECEEF1]"
            onPress={() => router.back()}
            activeOpacity={0.7}
          >
            <ArrowLeft size={16} color="#0B0D10" />
            <Text className="font-sans text-xs font-semibold text-[#0B0D10] ml-1.5">Back</Text>
          </TouchableOpacity>

          <View className="flex-row items-center gap-2">
            <Badge variant="outline" className="border-[#ECEEF1] bg-white px-2.5 py-1">
              <Text className="font-sans text-xs font-bold text-[#4B5260]">{fixture.league}</Text>
            </Badge>
            {isSample && (
              <Badge variant="amber" className="px-2.5 py-1">
                <Text className="font-sans text-xs font-semibold text-amber-800">Sample Data</Text>
              </Badge>
            )}
          </View>
        </View>

        {/* Hero Match Card */}
        <Card className="bg-white border-[#ECEEF1] shadow-sm mb-4 p-5">
          {/* Status Row */}
          <View className="flex-row items-center justify-between pb-3 mb-3 border-b border-[#F1F5F9]">
            <View className="flex-row items-center">
              {isLive ? (
                <View className="flex-row items-center bg-sky-50 border border-sky-200 px-2.5 py-1 rounded-full">
                  <View className="w-2 h-2 rounded-full bg-[#0284C7] mr-1.5" />
                  <Text className="font-sans text-xs font-bold text-[#0284C7]">LIVE {fixture.gameClock}</Text>
                </View>
              ) : (
                <View className="flex-row items-center">
                  <Clock size={13} color="#0B0D10" />
                  <Text className="font-sans text-xs font-medium text-[#4B5260] ml-1.5">{formatKickoffWAT(fixture.commenceTime)}</Text>
                </View>
              )}
            </View>

            {fixture.stadium && (
              <Text className="font-sans text-xs text-[#717886]" numberOfLines={1}>
                {fixture.stadium}
              </Text>
            )}
          </View>

          {/* Teams Row with Crests */}
          <View className="flex-row items-center justify-between py-2">
            {/* Away Team */}
            <View className="flex-1 items-center">
              <View
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 24,
                  backgroundColor: awayCrest.bgColor,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                className="mb-2 shadow-xs"
              >
                <Text
                  style={{
                    color: awayCrest.textColor,
                    fontSize: awayCrest.initials.length > 2 ? 12 : 14,
                    fontWeight: '700',
                    textAlign: 'center',
                    letterSpacing: -0.2,
                  }}
                >
                  {awayCrest.initials}
                </Text>
              </View>
              <Text className="font-sans text-xs font-bold text-[#0B0D10] text-center" numberOfLines={2}>
                {fixture.awayTeam}
              </Text>
              {isLive && fixture.awayScore !== undefined && (
                <Text className="font-mono text-2xl font-bold text-[#0B0D10] mt-1">{fixture.awayScore}</Text>
              )}
            </View>

            {/* Score / VS Center */}
            <View className="px-4 items-center">
              <View className="bg-[#F1F5F9] px-2.5 py-1 rounded-full">
                <Text className="font-sans text-xs font-bold text-[#4B5260]">
                  {isLive ? 'LIVE' : 'VS'}
                </Text>
              </View>
            </View>

            {/* Home Team */}
            <View className="flex-1 items-center">
              <View
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 24,
                  backgroundColor: homeCrest.bgColor,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                className="mb-2 shadow-xs"
              >
                <Text
                  style={{
                    color: homeCrest.textColor,
                    fontSize: homeCrest.initials.length > 2 ? 12 : 14,
                    fontWeight: '700',
                    textAlign: 'center',
                    letterSpacing: -0.2,
                  }}
                >
                  {homeCrest.initials}
                </Text>
              </View>
              <Text className="font-sans text-xs font-bold text-[#0B0D10] text-center" numberOfLines={2}>
                {fixture.homeTeam}
              </Text>
              {isLive && fixture.homeScore !== undefined && (
                <Text className="font-mono text-2xl font-bold text-[#0B0D10] mt-1">{fixture.homeScore}</Text>
              )}
            </View>
          </View>
        </Card>

        {/* Quant Edge & Pick Rating Card */}
        <Card className="bg-white border-[#ECEEF1] shadow-sm mb-4 p-5">
          <View className="flex-row flex-wrap items-center justify-between mb-3 gap-2">
            <View className="flex-row items-center">
              <View className="h-6 w-6 rounded-md bg-[#3A8E8C]/10 items-center justify-center mr-2">
                <Sparkles size={14} color="#0B0D10" />
              </View>
              <Text className="font-sans text-sm font-bold text-[#0B0D10]">Model valuation</Text>
            </View>

            <Badge variant="green" className="px-2 py-0.5">
              <Text className="font-mono text-xs font-bold text-teal-800">+{edgePct.toFixed(1)}% {marketLabel} Edge</Text>
            </Badge>
          </View>

          {/* Key Metrics Row */}
          <View className="flex-row items-center justify-between bg-[#F5F6F8] rounded-xl p-3 border border-[#ECEEF1] mb-4">
            {/* Edge Rating / Score */}
            <View className="items-center flex-1">
              <Text className="font-sans text-xs font-bold text-[#4B5260] uppercase text-center mb-1 tracking-[0.07em]">
                {marketLabel}
              </Text>
              {hasValidEdgeScore ? (
                <View className="h-11 w-11 rounded-full border-2 border-[#3A8E8C] items-center justify-center bg-white shadow-xs">
                  <Text className="font-mono text-sm font-bold text-[#3A8E8C]">{Math.round(edgeScore)}</Text>
                </View>
              ) : (
                <Text className="font-mono text-base font-bold text-[#3A8E8C]">+{edgePct.toFixed(1)}%</Text>
              )}
            </View>

            <View className="h-8 w-[1px] bg-[#ECEEF1]" />

            {/* Win Probability */}
            <View className="items-center flex-1">
              <Text className="font-sans text-xs font-bold text-[#4B5260] uppercase tracking-[0.07em] mb-1">
                Win Prob
              </Text>
              <Text className="font-mono text-base font-bold text-[#0B0D10]">
                {probability > 0 ? `${Math.round(probability * 100)}%` : '—'}
              </Text>
            </View>

            <View className="h-8 w-[1px] bg-[#ECEEF1]" />

            {/* Primary book line */}
            <View className="items-center flex-1">
              <Text className="font-sans text-xs font-bold text-[#4B5260] uppercase text-center mb-1 tracking-[0.07em]">
                {primaryLabel}
              </Text>
              <Text className="font-mono text-base font-bold text-[#0B0D10]">
                {sportyOdds ? sportyOdds.toFixed(2) : '—'}
              </Text>
            </View>

            <View className="h-8 w-[1px] bg-[#ECEEF1]" />

            {/* Fair Odds */}
            <View className="items-center flex-1">
              <Text className="font-sans text-xs font-bold text-[#4B5260] uppercase tracking-[0.07em] mb-1">
                Fair Odds
              </Text>
              <Text className="font-mono text-base font-bold text-[#0284C7]">
                {fairOddsVal > 0 ? fairOddsVal.toFixed(2) : '—'}
              </Text>
            </View>
          </View>

          {/* Model Pick Highlight */}
          <View className="bg-teal-50/60 border border-teal-200/80 rounded-xl p-3 mb-3">
            <View className="flex-row items-center justify-between mb-1">
              <Text className="font-sans text-xs font-bold text-teal-900">Recommended Model Pick</Text>
              <Text className="font-sans text-xs font-semibold text-teal-700">{primaryLabel}</Text>
            </View>
            <Text className="font-sans text-sm font-bold text-[#0B0D10] mb-1">{pickName}</Text>
            <Text className="font-sans text-xs text-[#4B5260] leading-relaxed">{keyInsight}</Text>
          </View>

          {/* Add to Watchlist CTA */}
          <Button
            variant={legInSlip ? 'secondary' : 'default'}
            className={`w-full h-11 rounded-xl ${legInSlip ? 'bg-[#F1F5F9]' : 'bg-[#3A8E8C]'}`}
            onPress={handleToggleSlip}
          >
            <View className="flex-row items-center justify-center">
              {legInSlip ? (
                <>
                  <Check size={16} color="#0B0D10" style={{ marginRight: 8 }} />
                  <Text className="font-sans text-xs font-bold text-[#3A8E8C]">Added to Watchlist</Text>
                </>
              ) : (
                <>
                  <Bookmark size={16} color="#FFFFFF" style={{ marginRight: 8 }} />
                  <Text className="font-sans text-xs font-bold text-white">Add Pick to Watchlist</Text>
                </>
              )}
            </View>
          </Button>
        </Card>

        {/* Section: OddsMatrix Integration */}
        <View className="mb-6">
          <View className="flex-row items-center justify-between mb-2.5 px-1">
            <View>
              <Text className="font-display text-base font-bold text-[#0B0D10]">Cross-Book Odds Matrix</Text>
              <Text className="font-sans text-xs text-[#4B5260]">
                {isSample ? 'Sample SportyBet lines vs benchmark sportsbooks' : 'Live prices at the consensus line, Pinnacle as the sharp benchmark'}
              </Text>
            </View>
            <Badge variant="outline" className="border-[#ECEEF1] bg-white px-2 py-0.5">
              <Text className="font-sans text-xs font-bold text-[#4B5260]">Multi-Book</Text>
            </Badge>
          </View>

          {/* Render OddsMatrix component */}
          <View className="rounded-[20px] overflow-hidden border border-[#ECEEF1] shadow-sm">
            <OddsMatrix match={fixture} />
          </View>
        </View>

        {/* Disclaimer Footer */}
        <View className="items-center py-4">
          <Text className="font-sans text-xs text-[#717886] text-center">
            Analysis, not betting advice. Edges can lose.
          </Text>
          <Text className="font-sans text-xs text-[#CBD5E1] text-center mt-1">
            EdgePoint+ Quantitative Research Engine • Lagos WAT
          </Text>
        </View>
      </View>
    </ScrollView>
  );
}
