import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Platform,
  RefreshControl,
  ScrollView,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  CalendarDays,
  Check,
  ChevronRight,
  Clock,
  Flame,
  Info,
  Radio,
  RefreshCw,
  Sparkles,
  TrendingUp,
} from '../../../components/icons/EdgeIcons';
import { InstallApp } from '../../../components/InstallApp';
import { KpiGrid, KpiItem, PillBarChart, SectionHeader } from '../../../components/apixer';
import { apixerFonts } from '../../../theme/apixer';
import {
  computeDashboardMetrics,
  defaultTimeframe,
  edgeSignalsByKickoff,
  filterByTimeframe,
  Timeframe,
  TIMEFRAMES,
} from '../../../lib/dashboardMetrics';
import { Activity, Layers3, Target } from '../../../components/icons/EdgeIcons';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Separator,
  Skeleton,
  Text,
} from '../../../components/reusables';
import {
  bestPick,
  fairOdds,
  featured,
  formatKickoffWAT,
  generateKeyInsight,
  getFixtureMarketEdge,
  getPrimaryOdds,
  getTeamMonogram,
  todaysPicks,
  winProb,
} from '../../../lib/homeSelectors';
import { getFixtures, getPredictions } from '../../../lib/supabase';
import { MatchFixture, Prediction } from '../../../lib/types';
import { useBetStore } from '../../../stores/useBetStore';

export default function HomeScreen() {
  const router = useRouter();
  const { toggleCustomLeg, isLegInSlip } = useBetStore();

  const [fixtures, setFixtures] = useState<MatchFixture[]>([]);
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const [fData, pData] = await Promise.all([getFixtures(), getPredictions()]);
      setFixtures(fData || []);
      setPredictions(pData || []);
    } catch (err: any) {
      console.error('Home data load error:', err);
      setError('Unable to load analytics slate. Tap to retry.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData();
  }, [loadData]);

  // Derived selectors
  const bestPickResult = useMemo(() => {
    return bestPick(predictions, fixtures);
  }, [predictions, fixtures]);

  const heroPick = bestPickResult?.pick;
  const heroFixture = bestPickResult?.fixture;

  const secondaryPicks = useMemo(() => {
    return todaysPicks(predictions, heroPick?.id, 4);
  }, [predictions, heroPick?.id]);

  const featuredList = useMemo(() => {
    return featured(fixtures, 6);
  }, [fixtures]);

  const hasSampleData = useMemo(() => {
    return fixtures.some((f) => f.dataSource !== 'live');
  }, [fixtures]);

  // ---- APIXER board overview: every number below comes from the loaded fixtures/predictions ----
  const [timeframe, setTimeframe] = useState<Timeframe | null>(null);
  const activeTimeframe: Timeframe = timeframe ?? defaultTimeframe(fixtures);
  const windowFixtures = useMemo(() => filterByTimeframe(fixtures, activeTimeframe), [fixtures, activeTimeframe]);
  const boardMetrics = useMemo(() => computeDashboardMetrics(windowFixtures, predictions), [windowFixtures, predictions]);
  const chartSlots = useMemo(
    () => edgeSignalsByKickoff(windowFixtures, predictions, activeTimeframe),
    [windowFixtures, predictions, activeTimeframe]
  );
  const sourceTag = boardMetrics.isSample ? 'Sample' : 'Live';
  const kpis: KpiItem[] = [
    {
      key: 'matches',
      label: 'Matches Tracked',
      value: String(boardMetrics.matchesTracked),
      icon: CalendarDays,
      tone: 'purple',
      delta: boardMetrics.liveMatches > 0
        ? { tone: boardMetrics.isSample ? 'sample' : 'up', label: boardMetrics.liveMatches + ' in play' }
        : { tone: boardMetrics.isSample ? 'sample' : 'neutral', label: sourceTag },
    },
    {
      key: 'signals',
      label: 'Value Signals',
      value: String(boardMetrics.valueSignals),
      icon: Activity,
      tone: 'tealBlue',
      delta: {
        tone: 'neutral',
        label: boardMetrics.matchesTracked > 0
          ? Math.round((boardMetrics.valueSignals / boardMetrics.matchesTracked) * 100) + '% of board'
          : '—',
      },
    },
    {
      key: 'top-edge',
      label: 'Top Edge (Est.)',
      value: boardMetrics.topEdgePct !== null ? '+' + boardMetrics.topEdgePct.toFixed(1) + '%' : '—',
      icon: Target,
      tone: 'lime',
      delta: boardMetrics.topEdgePct !== null
        ? { tone: 'up', label: 'vs fair', arrow: 'up' }
        : { tone: 'neutral', label: 'None yet' },
    },
    {
      key: 'markets',
      label: 'Markets Compared',
      value: String(boardMetrics.marketsCompared),
      icon: Layers3,
      tone: 'amber',
      delta: {
        tone: boardMetrics.isSample ? 'sample' : 'neutral',
        label: boardMetrics.booksCovered + (boardMetrics.booksCovered === 1 ? ' book' : ' books') + (boardMetrics.isSample ? ' (sample)' : ''),
      },
    },
  ];
  const totalSignals = chartSlots.reduce((n, sl) => n + sl.signals, 0);

  // Hero calculations via single-source edge selector
  const heroProb = winProb(heroPick) || winProb(heroFixture);
  const heroPrimary = getPrimaryOdds(heroFixture, heroFixture?.modelEdge?.marketKey, heroFixture?.modelEdge?.side);
  const heroIsSample = heroFixture?.dataSource !== 'live';
  const heroRawOdds = heroPrimary.odds ?? heroPick?.sportsbook_odds ?? null;
  const heroRawLabel = heroPrimary.odds !== null ? heroPrimary.label : heroPick?.best_bookmaker || heroPrimary.label;
  const heroHideSporty = !heroIsSample && /sportybet/i.test(heroRawLabel || '');
  const heroSportyOdds = heroHideSporty ? null : heroRawOdds;
  const heroBookLabel = heroHideSporty ? 'Best book' : heroIsSample && /sportybet/i.test(heroRawLabel || '') ? 'SportyBet (sample)' : heroRawLabel;

  const heroMarketEdge = useMemo(() => {
    return getFixtureMarketEdge(heroFixture, heroPick, predictions);
  }, [heroFixture, heroPick, predictions]);

  const heroEdgePct = heroMarketEdge.edgePct;
  const heroMarketLabel = heroMarketEdge.marketLabel;
  const heroEdgeScore = heroMarketEdge.edgeScore ?? heroPick?.edge_score ?? null;
  const hasValidHeroScore =
    typeof heroEdgeScore === 'number' && heroEdgeScore > 0 && heroEdgeScore <= 100;

  const heroInsight = useMemo(() => {
    return generateKeyInsight({
      pickName: heroPick?.selection || heroFixture?.modelEdge?.pick,
      modelProb: heroProb,
      sportyOdds: heroSportyOdds,
      edgePct: heroEdgePct,
      bookName: heroBookLabel,
      summary: typeof heroPick?.analysis_notes?.summary === 'string' ? heroPick.analysis_notes.summary : undefined,
    });
  }, [heroPick, heroFixture, heroProb, heroSportyOdds, heroEdgePct, heroBookLabel]);

  // Monogram Crests for Hero
  const heroTeams = useMemo(() => {
    if (heroFixture) {
      return {
        home: heroFixture.homeTeam,
        away: heroFixture.awayTeam,
        league: heroFixture.league,
        commence: heroFixture.commenceTime,
      };
    }
    if (heroPick?.match_title) {
      const parts = heroPick.match_title.split(/ vs | @ /i);
      return {
        away: parts[0]?.trim() || 'Team A',
        home: parts[1]?.trim() || 'Team B',
        league: heroPick.league_name || 'Sports',
        commence: heroPick.commence_time,
      };
    }
    return {
      away: 'Team A',
      home: 'Team B',
      league: 'Sports',
      commence: 'Today',
    };
  }, [heroFixture, heroPick]);

  const homeCrest = useMemo(() => getTeamMonogram(heroTeams.home), [heroTeams.home]);
  const awayCrest = useMemo(() => getTeamMonogram(heroTeams.away), [heroTeams.away]);

  const heroPickName =
    heroFixture?.modelEdge?.pick ||
    (heroPick ? `${heroPick.selection} ${heroPick.line ?? ''} (${heroPick.market_type})` : 'Best Edge');
  const heroLegId = heroPick?.id || heroFixture?.id || 'hero-leg';
  const isHeroInSlip = isLegInSlip(heroLegId);

  const handleToggleHeroSlip = () => {
    toggleCustomLeg({
      prediction_id: heroLegId,
      fixture: `${heroTeams.away} vs ${heroTeams.home}`,
      prop: heroFixture?.modelEdge?.market || heroPick?.market_type || 'Model Pick',
      selection: heroPickName,
      odds: heroSportyOdds ?? 1.9,
      ev: `+${heroEdgePct.toFixed(1)}% EV`,
      bookmaker: heroBookLabel,
      edge_score: heroEdgeScore ?? undefined,
    });
  };

  const navigateToFixture = (fixId?: string) => {
    if (!fixId) {
      router.push('/app/(tabs)/matches');
      return;
    }
    router.push({
      pathname: '/app/match/[id]',
      params: { id: fixId },
    });
  };

  // ========================================================
  // RENDER STATES: Loading Skeleton
  // ========================================================
  if (loading && !refreshing) {
    return (
      <ScrollView
        className="flex-1 bg-[#F5F6F8]"
        contentContainerStyle={{
          alignItems: 'center',
          paddingHorizontal: 16,
          paddingTop: 16,
          paddingBottom: 128,
        }}
      >
        <View className="w-full max-w-[560px]">
          {/* Top Banner Skeleton */}
          <Skeleton className="h-7 w-full rounded-xl mb-4" />

          {/* Hero Card Skeleton */}
          <View className="rounded-[20px] bg-white border border-[#ECEEF1] p-5 mb-6 shadow-xs">
            <View className="flex-row justify-between mb-4">
              <Skeleton className="h-6 w-32 rounded-lg" />
              <Skeleton className="h-6 w-16 rounded-full" />
            </View>
            <View className="flex-row items-center justify-between py-4">
              <Skeleton className="h-14 w-14 rounded-[20px]" />
              <Skeleton className="h-6 w-12 rounded-lg" />
              <Skeleton className="h-14 w-14 rounded-[20px]" />
            </View>
            <Skeleton className="h-14 w-full rounded-xl my-3" />
            <Skeleton className="h-10 w-full rounded-xl" />
          </View>

          {/* Carousel Skeleton */}
          <View className="mb-6">
            <Skeleton className="h-6 w-40 rounded-lg mb-3" />
            <View className="flex-row gap-3">
              <Skeleton className="h-32 w-44 rounded-[20px]" />
              <Skeleton className="h-32 w-44 rounded-[20px]" />
            </View>
          </View>

          {/* List Skeleton */}
          <Skeleton className="h-6 w-36 rounded-lg mb-3" />
          <Skeleton className="h-20 w-full rounded-[20px] mb-2" />
          <Skeleton className="h-20 w-full rounded-[20px]" />
        </View>
      </ScrollView>
    );
  }

  // ========================================================
  // RENDER STATES: Error State
  // ========================================================
  if (error && fixtures.length === 0) {
    return (
      <View className="flex-1 bg-[#F5F6F8] items-center justify-center p-6">
        <View className="w-14 h-14 rounded-[20px] bg-red-50 border border-red-200 items-center justify-center mb-4">
          <AlertCircle size={28} color="#DC2626" />
        </View>
        <Text className="font-display text-lg font-bold text-[#0B0D10] mb-1">Slate Unavailable</Text>
        <Text className="font-sans text-sm text-[#4B5260] text-center mb-6 max-w-[320px]">
          {error}
        </Text>
        <Button variant="default" className="bg-[#3A8E8C] px-6 h-11" onPress={loadData}>
          <View className="flex-row items-center">
            <RefreshCw size={16} color="#FFFFFF" style={{ marginRight: 8 }} />
            <Text className="font-sans text-white font-semibold">Retry Loading</Text>
          </View>
        </Button>
      </View>
    );
  }

  // ========================================================
  // RENDER STATES: Empty Slate State
  // ========================================================
  if (!loading && fixtures.length === 0 && predictions.length === 0) {
    return (
      <View className="flex-1 bg-[#F5F6F8] items-center justify-center p-6">
        <View className="w-16 h-16 rounded-[20px] bg-[#3A8E8C]/10 items-center justify-center mb-4">
          <CalendarDays size={32} color="#0B0D10" />
        </View>
        <Text className="font-display text-xl font-bold text-[#0B0D10] mb-1">No Analysed Matches Yet</Text>
        <Text className="font-sans text-sm text-[#4B5260] text-center mb-6 max-w-[360px] leading-relaxed">
          The quant models are currently processing upcoming lines for today's slate. Check back shortly.
        </Text>
        <Button variant="default" className="bg-[#3A8E8C] px-6" onPress={() => router.push('/app/(tabs)/matches')}>
          <Text className="font-sans text-white font-semibold">View Live Board</Text>
        </Button>
      </View>
    );
  }

  // ========================================================
  // MAIN VIEW
  // ========================================================
  return (
    <ScrollView
      className="flex-1 bg-[#F5F6F8]"
      contentContainerStyle={{
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingTop: 12,
        paddingBottom: 128,
      }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#3A8E8C" />}
      showsVerticalScrollIndicator={false}
    >
      <View className="w-full max-w-[560px]">
        {/* 1. Slim Sample Data Notice Banner */}
        {hasSampleData && (
          <View className="flex-row items-start justify-between bg-amber-50/80 border border-amber-200/90 rounded-xl px-3 py-2 mb-3">
            <View className="flex-row items-center flex-1 mr-2">
              <Info size={14} color="#0B0D10" />
              <Text className="font-sans text-xs text-amber-900 ml-2 font-medium flex-1">
                Sample data active · Live odds appear once the board is connected
              </Text>
            </View>
            <Badge variant="amber" className="px-2 py-0.5 border-amber-300">
              <Text className="font-sans text-xs font-bold text-amber-800">Sample</Text>
            </Badge>
          </View>
        )}

        {/* APIXER Board Overview: time range, 2x2 KPIs, edge signals chart */}
        <View style={{ marginBottom: 24, zIndex: 10 }}>
          <SectionHeader
            title="Board Overview"
            subtitle={boardMetrics.isSample ? 'Sample slate · figures are illustrative' : 'From the odds we track right now'}
            options={TIMEFRAMES}
            value={activeTimeframe}
            onChange={setTimeframe}
          />
          <KpiGrid items={kpis} />
          <View style={{ height: 12 }} />
          <PillBarChart
            title="Edge Signals by Kickoff"
            badge={{ tone: boardMetrics.isSample ? 'sample' : 'up', label: totalSignals + (totalSignals === 1 ? ' signal' : ' signals') + (boardMetrics.isSample ? ' · sample' : '') }}
            data={chartSlots.map((sl) => ({
              key: sl.key,
              label: sl.label,
              title: sl.title,
              value: sl.signals,
              detail: sl.matches + (sl.matches === 1 ? ' match' : ' matches') + ' kicking off',
            }))}
            unit={(v) => v + (v === 1 ? ' signal' : ' signals')}
            emptyText="No value signals in this window yet. Model edges are estimates and can change before kickoff."
          />
        </View>

        {/* 2. Best Analysis Pick of the Day Hero Card */}
        {heroPick && (
          <View className="mb-6">
            <Card className="bg-white border-[#ECEEF1] shadow-sm rounded-[20px] p-5">
              {/* Card Header: League Tag + Kickoff + Sample pill */}
              <View className="flex-row items-center justify-between flex-wrap gap-2 mb-3 pb-2.5 border-b border-[#F1F5F9]">
                <View className="flex-row items-center flex-wrap gap-1.5 shrink">
                  <Badge variant="outline" className="border-[#ECEEF1] bg-[#F5F6F8] px-2 py-0.5">
                    <Text className="font-sans text-xs font-bold text-[#4B5260]">{heroTeams.league}</Text>
                  </Badge>
                  <View className="flex-row items-center ml-1 shrink-0">
                    <Clock size={12} color="#0B0D10" />
                    <Text className="font-sans text-xs text-[#4B5260] ml-1 font-medium">{formatKickoffWAT(heroTeams.commence)}</Text>
                  </View>
                </View>

                <View className="flex-row items-center flex-wrap gap-1.5 shrink-0">
                  <View className="bg-teal-50 px-2 py-0.5 rounded-full border border-teal-200">
                    <Text className="font-sans text-xs font-bold text-teal-800">PICK OF THE DAY</Text>
                  </View>
                  {heroFixture?.dataSource !== 'live' && (
                    <Badge variant="amber" className="px-1.5 py-0.5">
                      <Text className="font-sans text-xs font-bold text-amber-800">Sample</Text>
                    </Badge>
                  )}
                </View>
              </View>

              {/* Matchup Row with Monogram Crests */}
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
                    className="mb-1.5 shadow-xs"
                  >
                    <Text
                      style={{
                        color: awayCrest.textColor,
                        fontSize: awayCrest.initials.length > 2 ? 12 : 14,
                        fontFamily: apixerFonts.mono,
                        fontWeight: '700',
                        textAlign: 'center',
                        letterSpacing: -0.2,
                      }}
                    >
                      {awayCrest.initials}
                    </Text>
                  </View>
                  <Text className="font-sans text-xs font-bold text-[#0B0D10] text-center" numberOfLines={2}>
                    {heroTeams.away}
                  </Text>
                </View>

                {/* Center Edge Rating Ring */}
                <View className="px-3 items-center">
                  <Text className="font-sans text-xs font-bold text-[#4B5260] uppercase tracking-[0.07em] mb-1">
                    Edge Rating
                  </Text>
                  {hasValidHeroScore ? (
                    <View className="h-12 w-12 rounded-full border-[2.5px] border-[#3A8E8C] items-center justify-center bg-white shadow-xs">
                      <Text className="font-mono text-base font-bold text-[#3A8E8C]">{Math.round(heroEdgeScore)}</Text>
                    </View>
                  ) : (
                    <View className="bg-teal-50 px-3 py-1 rounded-full border border-teal-200">
                      <Text className="font-mono text-sm font-bold text-[#3A8E8C]">+{heroEdgePct.toFixed(1)}%</Text>
                    </View>
                  )}
                  <Text className="font-sans text-xs text-[#717886] mt-0.5 font-medium">Model Conf</Text>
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
                    className="mb-1.5 shadow-xs"
                  >
                    <Text
                      style={{
                        color: homeCrest.textColor,
                        fontSize: homeCrest.initials.length > 2 ? 12 : 14,
                        fontFamily: apixerFonts.mono,
                        fontWeight: '700',
                        textAlign: 'center',
                        letterSpacing: -0.2,
                      }}
                    >
                      {homeCrest.initials}
                    </Text>
                  </View>
                  <Text className="font-sans text-xs font-bold text-[#0B0D10] text-center" numberOfLines={2}>
                    {heroTeams.home}
                  </Text>
                </View>
              </View>

              {/* Metrics Row: Win Prob, SportyBet, Fair Odds */}
              <View className="flex-row items-center justify-between bg-[#F5F6F8] rounded-xl p-3 border border-[#ECEEF1] my-3">
                <View className="items-center flex-1">
                  <Text className="font-sans text-xs font-bold text-[#4B5260] uppercase tracking-[0.07em]">Win Prob</Text>
                  <Text className="font-mono text-base font-bold text-[#0B0D10]">
                    {heroProb > 0 ? `${Math.round(heroProb * 100)}%` : '—'}
                  </Text>
                </View>

                <View className="h-7 w-[1px] bg-[#ECEEF1]" />

                <View className="items-center flex-1">
                  <Text className="font-sans text-xs font-bold text-[#4B5260] uppercase text-center tracking-[0.07em]">{heroBookLabel}</Text>
                  <Text className="font-mono text-base font-bold text-[#0B0D10]">
                    {heroSportyOdds ? heroSportyOdds.toFixed(2) : '—'}
                  </Text>
                </View>

                <View className="h-7 w-[1px] bg-[#ECEEF1]" />

                <View className="items-center flex-1">
                  <Text className="font-sans text-xs font-bold text-[#4B5260] uppercase tracking-[0.07em]" numberOfLines={1}>
                    {heroMarketLabel}
                  </Text>
                  <Text className="font-mono text-base font-bold text-[#3A8E8C]">+{heroEdgePct.toFixed(1)}%</Text>
                </View>
              </View>

              {/* Key Insight Block */}
              <View className="bg-teal-50/70 border border-teal-200/80 rounded-xl p-3 mb-4">
                <View className="flex-row items-center mb-1">
                  <Sparkles size={13} color="#0B0D10" />
                  <Text className="font-sans text-xs font-bold text-teal-950 ml-1.5">
                    Recommended: {heroPickName}
                  </Text>
                </View>
                <Text className="font-sans text-xs text-[#4B5260] leading-relaxed">{heroInsight}</Text>
              </View>

              {/* CTAs: View Full Analysis & Watchlist */}
              <View className="gap-2">
                <Button
                  variant="default"
                  className="w-full bg-[#3A8E8C] h-11 rounded-xl"
                  onPress={() => navigateToFixture(heroFixture?.id || heroPick.fixture_id)}
                >
                  <View className="flex-row items-center justify-center">
                    <Text className="font-sans text-white font-bold text-sm mr-2">View Full Analysis</Text>
                    <ArrowRight size={16} color="#FFFFFF" />
                  </View>
                </Button>

                <TouchableOpacity
                  className="flex-row items-center justify-center py-2"
                  onPress={handleToggleHeroSlip}
                  activeOpacity={0.7}
                >
                  {isHeroInSlip ? (
                    <>
                      <Check size={14} color="#0B0D10" />
                      <Text className="font-sans text-xs font-bold text-[#3A8E8C] ml-1.5">Saved in Watchlist</Text>
                    </>
                  ) : (
                    <>
                      <Bookmark size={14} color="#0B0D10" />
                      <Text className="font-sans text-xs font-semibold text-[#4B5260] ml-1.5">+ Add to Watchlist</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </Card>
          </View>
        )}

        {/* 3. Featured Matches Horizontal Carousel */}
        {featuredList.length > 0 && (
          <View className="mb-6">
            <View className="flex-row items-center justify-between mb-3 px-1">
              <View className="flex-row items-center">
                <Text className="font-display text-base font-bold text-[#0B0D10]">Featured Matches</Text>
                <Badge variant="outline" className="border-[#ECEEF1] bg-white ml-2 px-2 py-0.5">
                  <Text className="font-sans text-xs font-bold text-[#4B5260]">{featuredList.length}</Text>
                </Badge>
              </View>
              <TouchableOpacity onPress={() => router.push('/app/(tabs)/matches')}>
                <Text className="font-sans text-xs font-bold text-[#3A8E8C]">See Board →</Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingRight: 16, gap: 12 }}
            >
              {featuredList.map((m) => {
                const homeM = getTeamMonogram(m.homeTeam);
                const awayM = getTeamMonogram(m.awayTeam);
                const isMatchLive = m.status === 'live' && m.dataSource === 'live';
                const marketEdge = getFixtureMarketEdge(m, undefined, predictions);
                const edge = marketEdge.edgePct;
                const edgeMarketLabel = marketEdge.marketLabel;

                return (
                  <TouchableOpacity
                    key={m.id}
                    className="w-[175px] bg-white border border-[#ECEEF1] rounded-[20px] p-3.5 shadow-xs"
                    onPress={() => navigateToFixture(m.id)}
                    activeOpacity={0.8}
                  >
                    {/* Top row: league and live or kickoff */}
                    <View className="flex-row flex-wrap items-center justify-between mb-2.5 gap-1">
                      <Text className="font-sans text-xs font-bold text-[#4B5260]">{m.league}</Text>
                      {isMatchLive ? (
                        <View className="flex-row items-center bg-sky-50 px-1.5 py-0.5 rounded-full border border-sky-200">
                          <View className="w-1.5 h-1.5 rounded-full bg-[#0284C7] mr-1" />
                          <Text className="font-sans text-xs font-bold text-[#0284C7]">{m.gameClock || 'LIVE'}</Text>
                        </View>
                      ) : (
                        <Text className="font-sans text-xs text-[#717886]">
                          {formatKickoffWAT(m.commenceTime)}
                        </Text>
                      )}
                    </View>

                    {/* Matchup Monograms */}
                    <View className="flex-row items-center justify-between my-1">
                      <View className="items-center flex-1">
                        <View
                          style={{
                            width: 38,
                            height: 38,
                            borderRadius: 19,
                            backgroundColor: awayM.bgColor,
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                          className="mb-1 shadow-xs"
                        >
                          <Text
                            style={{
                              color: awayM.textColor,
                              fontSize: 12,
                              fontFamily: apixerFonts.mono,
                              fontWeight: '700',
                              textAlign: 'center',
                              letterSpacing: -0.2,
                            }}
                          >
                            {awayM.initials}
                          </Text>
                        </View>
                        <Text className="font-sans text-xs font-bold text-[#0B0D10] text-center" numberOfLines={1}>
                          {m.awayTeam.split(' ').pop()}
                        </Text>
                        {isMatchLive && m.awayScore !== undefined && (
                          <Text className="font-mono text-xs font-bold text-[#0B0D10]">{m.awayScore}</Text>
                        )}
                      </View>

                      <Text className="font-sans text-xs font-bold text-[#CBD5E1] px-1">
                        {isMatchLive ? '–' : 'vs'}
                      </Text>

                      <View className="items-center flex-1">
                        <View
                          style={{
                            width: 38,
                            height: 38,
                            borderRadius: 19,
                            backgroundColor: homeM.bgColor,
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                          className="mb-1 shadow-xs"
                        >
                          <Text
                            style={{
                              color: homeM.textColor,
                              fontSize: 12,
                              fontFamily: apixerFonts.mono,
                              fontWeight: '700',
                              textAlign: 'center',
                              letterSpacing: -0.2,
                            }}
                          >
                            {homeM.initials}
                          </Text>
                        </View>
                        <Text className="font-sans text-xs font-bold text-[#0B0D10] text-center" numberOfLines={1}>
                          {m.homeTeam.split(' ').pop()}
                        </Text>
                        {isMatchLive && m.homeScore !== undefined && (
                          <Text className="font-mono text-xs font-bold text-[#0B0D10]">{m.homeScore}</Text>
                        )}
                      </View>
                    </View>

                    {/* Bottom Edge Pill */}
                    <View className="mt-2 pt-2 border-t border-[#F1F5F9] flex-row items-center justify-between">
                      <Text className="font-sans text-xs text-[#4B5260] font-semibold" numberOfLines={1}>
                        {edgeMarketLabel}
                      </Text>
                      {edge > 0 ? (
                        <Text className="font-mono text-xs font-bold text-[#3A8E8C]">+{edge.toFixed(1)}%</Text>
                      ) : (
                        <Text className="font-sans text-xs font-semibold text-[#717886]">Review</Text>
                      )}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        )}

        {/* 4. Today's Picks Short List */}
        {secondaryPicks.length > 0 && (
          <View className="mb-6">
            <View className="flex-row items-center justify-between mb-3 px-1">
              <View>
                <Text className="font-display text-base font-bold text-[#0B0D10]">Today's Top Picks</Text>
                <Text className="font-sans text-xs text-[#4B5260]">Ranked by quantified edge score</Text>
              </View>
              <TouchableOpacity onPress={() => router.push('/app/(tabs)/edges')}>
                <Text className="font-sans text-xs font-bold text-[#3A8E8C]">See all →</Text>
              </TouchableOpacity>
            </View>

            <View className="gap-2.5">
              {secondaryPicks.map((p) => {
                const pickProb = winProb(p);
                const sporty = p.best_bookmaker === 'SportyBet' ? p.sportsbook_odds : p.sportsbook_odds;
                const score = p.edge_score;

                return (
                  <TouchableOpacity
                    key={p.id}
                    className="bg-white border border-[#ECEEF1] rounded-[20px] p-3.5 shadow-xs flex-row items-center justify-between"
                    onPress={() => navigateToFixture(p.fixture_id)}
                    activeOpacity={0.7}
                  >
                    <View className="flex-1 mr-3">
                      <View className="flex-row items-center gap-1.5 mb-1">
                        <Badge variant="outline" className="border-[#ECEEF1] bg-[#F5F6F8] px-1.5 py-0.2">
                          <Text className="font-sans text-xs font-bold text-[#4B5260]">{p.league_name || p.sport}</Text>
                        </Badge>
                        <Text className="font-sans text-xs text-[#717886]">{formatKickoffWAT(p.commence_time)}</Text>
                      </View>

                      <Text className="font-sans text-xs font-bold text-[#0B0D10] mb-0.5" numberOfLines={1}>
                        {p.match_title}
                      </Text>
                      <Text className="font-sans text-xs font-bold text-[#3A8E8C]">
                        {p.selection} {p.line ? p.line : ''} <Text className="font-sans text-xs font-normal text-[#4B5260]">({p.market_type})</Text>
                      </Text>
                    </View>

                    {/* Right side stats */}
                    <View className="items-end gap-1">
                      <View className="flex-row items-center gap-2">
                        <View className="items-end">
                          <Text className="font-sans text-xs text-[#4B5260] font-bold">ODDS</Text>
                          <Text className="font-mono text-xs font-bold text-[#0B0D10]">{sporty.toFixed(2)}</Text>
                        </View>
                        <View className="h-6 w-10 rounded-lg bg-teal-50 border border-teal-200 items-center justify-center">
                          <Text className="font-mono text-xs font-bold text-[#3A8E8C]">
                            {score > 0 ? Math.round(score) : `+${p.ev_percentage.toFixed(0)}%`}
                          </Text>
                        </View>
                      </View>
                      <Text className="font-mono text-xs font-semibold text-[#0284C7]">
                        Win {Math.round(pickProb * 100)}%
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {/* Install PWA Card (dismissible) */}
        <View className="mb-4">
          <InstallApp dismissible variant="card" />
        </View>

        {/* 5. Footer Line */}
        <View className="items-center py-4">
          <Text className="font-sans text-xs text-[#4B5260] text-center">
            Analysis, not betting advice. Edges can lose.
          </Text>
          <Text className="font-sans text-xs text-[#717886] text-center mt-1">
            EdgePoint+ Quantitative Research Engine • Lagos WAT
          </Text>
        </View>
      </View>
    </ScrollView>
  );
}
