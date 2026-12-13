import React, { useEffect, useState } from 'react';
import { FlatList, RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Sparkles, SportIcon, TrendingUp } from '../../../components/icons/EdgeIcons';
import { EdgeCard } from '../../../components/EdgeCard';
import { OddsScannerPanel } from '../../../components/OddsScannerPanel';
import { SegmentedToggle } from '../../../components/apixer';
import { apixer } from '../../../theme/apixer';
import { Text } from '../../../components/ui';
import { getPredictions } from '../../../lib/supabase';
import { MarketType, Prediction, Sport } from '../../../lib/types';
import { useBetStore } from '../../../stores/useBetStore';
import { useTheme } from '../../../stores/useThemeStore';

function AnalysisFeed() {
  const { selectedSport, setSport, selectedMarket, setMarket } = useBetStore();
  const { tokens } = useTheme();
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    try {
      setError(null);
      const data = await getPredictions(selectedSport);
      setPredictions(data);
    } catch (err) {
      console.error('Analysis load error:', err);
      setPredictions([]);
      setError('Could not load analysis. Pull to retry.');
    }
  };

  useEffect(() => {
    loadData();
  }, [selectedSport]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const filteredPredictions = predictions.filter((p) => {
    if (selectedMarket === 'all') return true;
    return p.market_type === selectedMarket;
  });

  const sportsOptions: { label: string; value: Sport | 'all' }[] = [
    { label: 'All Slates', value: 'all' },
    { label: 'Basketball', value: 'basketball' },
    { label: 'Football', value: 'football' },
  ];

  const marketOptions: { label: string; value: MarketType | 'all' }[] =
    selectedSport === 'football'
      ? [
          { label: 'All Markets', value: 'all' },
          { label: 'Match Result', value: 'moneyline' },
          { label: 'Handicap', value: 'spread' },
          { label: 'Match Totals', value: 'match_total' },
          { label: 'BTTS', value: 'btts' },
        ]
      : selectedSport === 'basketball'
        ? [
            { label: 'All Markets', value: 'all' },
            { label: 'Spread', value: 'spread' },
            { label: 'Totals', value: 'match_total' },
            { label: 'Moneyline', value: 'moneyline' },
            { label: 'Points (PTS)', value: 'player_points' },
            { label: 'Assists (AST)', value: 'player_assists' },
            { label: 'Rebounds (REB)', value: 'player_rebounds' },
            { label: 'PRA Combo', value: 'pra_combo' },
          ]
        : [
            { label: 'All Markets', value: 'all' },
            { label: 'Spread', value: 'spread' },
            { label: 'Totals', value: 'match_total' },
            { label: 'Moneyline', value: 'moneyline' },
            { label: 'Points', value: 'player_points' },
            { label: 'BTTS', value: 'btts' },
            { label: 'PRA Combo', value: 'pra_combo' },
            { label: 'Shots on Target', value: 'shots_on_target' },
          ];

  return (
    <View style={[styles.screen, { backgroundColor: tokens.colors.background }]}>
      {/* Top Filter Bar: Sport Selector */}
      <View style={[styles.sportBar, { borderBottomColor: tokens.colors.border, backgroundColor: tokens.colors.surfaceInset }]}>
        {sportsOptions.map((opt) => {
          const active = selectedSport === opt.value;
          return (
            <TouchableOpacity
              key={opt.value}
              style={[
                styles.sportTab,
                {
                  backgroundColor: active ? tokens.colors.surface : 'transparent',
                  borderColor: active ? tokens.colors.textPrimary : 'transparent',
                },
              ]}
              onPress={() => setSport(opt.value)}
              activeOpacity={0.7}
            >
              <SportIcon sport={opt.value} size={15} color={active ? tokens.colors.textPrimary : tokens.colors.textSecondary} />
              <Text
                variant="label"
                tone={active ? 'primary' : 'secondary'}
                style={{ fontWeight: active ? '700' : '600', letterSpacing: 0.84 }}
              >
                {opt.label.toUpperCase()}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Sub-Filter: Market Types */}
      <View style={[styles.marketBar, { borderBottomColor: tokens.colors.border }]}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.marketScroll}
        >
          {marketOptions.map((m) => {
            const active = selectedMarket === m.value;
            return (
              <TouchableOpacity
                key={m.value}
                style={[
                  styles.marketChip,
                  {
                    backgroundColor: active ? tokens.colors.primarySoft : tokens.colors.surface,
                    borderColor: active ? tokens.colors.primary : tokens.colors.border,
                  },
                ]}
                onPress={() => setMarket(m.value)}
                activeOpacity={0.7}
              >
                <Text
                  variant="label"
                  tone={active ? 'brand' : 'secondary'}
                  style={{ fontWeight: active ? '800' : '600' }}
                >
                  {m.label.toUpperCase()}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Live Discrepancy Terminal Banner */}
      <View
        style={[
          styles.alertBanner,
          { backgroundColor: tokens.colors.surfaceInset, borderColor: tokens.colors.border },
        ]}
      >
        <View style={styles.alertLeft}>
          <Sparkles size={13} color="#0B0D10" />
          <Text variant="label" tone="brand" style={{ letterSpacing: 0.6 }}>
            {filteredPredictions.length} +EV EDGES
          </Text>
        </View>
        <Text variant="label" tone="tertiary">
          BENCHMARK: PINNACLE NO-VIG
        </Text>
      </View>

      {/* Predictions Feed */}
      <FlatList
        data={filteredPredictions}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <EdgeCard prediction={item} />}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Sparkles size={32} color="#0B0D10" />
            <Text variant="title" tone="secondary" style={{ marginTop: 10, marginBottom: 4 }}>
              {error ? 'Analysis unavailable' : 'No Picks in Selected Market'}
            </Text>
            <Text variant="bodySm" tone="tertiary" style={{ textAlign: 'center', marginBottom: 12 }}>
              {error ?? 'No game is priced above its no-vig fair line right now for these filters. Edges refresh with every odds ingest.'}
            </Text>
            <TouchableOpacity
              style={[styles.emptyResetBtn, { backgroundColor: tokens.colors.primarySoft, borderColor: tokens.colors.primary }]}
              onPress={() => {
                setSport('all');
                setMarket('all');
              }}
              activeOpacity={0.7}
            >
              <Text variant="badge" tone="brand">
                Reset All Filters
              </Text>
            </TouchableOpacity>
          </View>
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={tokens.colors.primary}
            colors={[tokens.colors.primary]}
          />
        }
        contentContainerStyle={styles.listContainer}
        showsVerticalScrollIndicator={false}
        ListFooterComponent={
          <View style={{ paddingVertical: 20, alignItems: 'center' }}>
            <Text variant="bodySm" tone="tertiary" style={{ textAlign: 'center' }}>
              Analysis, not betting advice. Edges can lose.
            </Text>
          </View>
        }
      />
    </View>
  );
}

type AnalysisSegment = 'analysis' | 'scanner';

const SEGMENTS: { value: AnalysisSegment; label: string }[] = [
  { value: 'analysis', label: 'Analysis' },
  { value: 'scanner', label: 'Odds Scanner' },
  // Analysis Sets (PR #9, components/AnalysisSetCard) can join here as a third segment.
];

export default function AnalysisScreen() {
  const [segment, setSegment] = useState<AnalysisSegment>('analysis');
  return (
    <View style={{ flex: 1, backgroundColor: apixer.canvas }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 10, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
        <SegmentedToggle options={SEGMENTS} value={segment} onChange={setSegment} />
      </View>
      {segment === 'analysis' ? <AnalysisFeed /> : <OddsScannerPanel showTitle={false} />}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  sportBar: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
    borderBottomWidth: 1,
  },
  sportTab: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 999,
    alignItems: 'center',
    borderWidth: 1,
  },
  tabText: {
    fontSize: 12,
  },
  marketBar: {
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  marketScroll: {
    paddingHorizontal: 16,
    gap: 8,
  },
  marketChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  alertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginVertical: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6,
    borderWidth: 1,
  },
  alertLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  alertText: {
    fontSize: 12,
  },
  listContainer: {
    paddingTop: 4,
    paddingBottom: 128,
  },
  emptyContainer: {
    padding: 32,
    marginHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyResetBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
});
