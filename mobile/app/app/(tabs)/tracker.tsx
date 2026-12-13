import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Flame, Layers, Trash2, X } from 'lucide-react-native';
import { AnalysisSetCard, DroppedByRules } from '../../../components/AnalysisSetCard';
import { Button, Card, Text } from '../../../components/ui';
import { getAnalysisSlate } from '../../../lib/analysisSets';
import { AnalysisSlate } from '../../../lib/types';
import { useBetStore } from '../../../stores/useBetStore';
import { useTheme } from '../../../stores/useThemeStore';

type TrackerTab = 'slip' | 'anchor';

export default function TrackerScreen() {
  const {
    slipLegs,
    removeLegFromSlip,
    clearSlip,
    getSlipMetrics,
  } = useBetStore();
  const { tokens } = useTheme();

  const [activeTab, setActiveTab] = useState<TrackerTab>('slip');
  const [analysis, setAnalysis] = useState<AnalysisSlate | null>(null);

  useEffect(() => {
    getAnalysisSlate().then(setAnalysis).catch(() => setAnalysis(null));
  }, []);

  const metrics = getSlipMetrics();

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: tokens.colors.background }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Watchlist Sub-navigation */}
      <View style={[styles.subNavBar, { borderBottomColor: tokens.colors.border, backgroundColor: tokens.colors.surfaceInset }]}>
        <TouchableOpacity
          style={[
            styles.navTab,
            activeTab === 'slip' && { borderBottomColor: tokens.colors.primary, borderBottomWidth: 2 },
          ]}
          onPress={() => setActiveTab('slip')}
          activeOpacity={0.7}
        >
          <Text
            variant="label"
            tone={activeTab === 'slip' ? 'brand' : 'secondary'}
            style={{ fontWeight: activeTab === 'slip' ? '800' : '600', letterSpacing: 0.6 }}
          >
            WATCHLIST ({slipLegs.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.navTab,
            activeTab === 'anchor' && { borderBottomColor: tokens.colors.primary, borderBottomWidth: 2 },
          ]}
          onPress={() => setActiveTab('anchor')}
          activeOpacity={0.7}
        >
          <Text
            variant="label"
            tone={activeTab === 'anchor' ? 'brand' : 'secondary'}
            style={{ fontWeight: activeTab === 'anchor' ? '800' : '600', letterSpacing: 0.6 }}
          >
            ANALYSIS SETS
          </Text>
        </TouchableOpacity>
      </View>

      {/* 1. WATCHLIST VIEW */}
      {activeTab === 'slip' ? (
        slipLegs.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Layers size={36} color={tokens.colors.borderStrong} />
            <Text variant="title" tone="secondary" style={styles.emptyTitle}>
              Your Watchlist is Empty
            </Text>
            <Text variant="bodySm" tone="tertiary" style={styles.emptyDesc}>
              Tap the odds on any fixture or "+ Watchlist" on an edge to follow it here.
            </Text>
          </Card>
        ) : (
          <Card style={styles.slipCard}>
            {/* Watchlist Legs */}
            <View style={styles.legsList}>
              {slipLegs.map((leg, index) => (
                <View
                  key={leg.prediction_id || index}
                  style={[
                    styles.legItem,
                    { backgroundColor: tokens.colors.surfaceInset, borderColor: tokens.colors.border },
                  ]}
                >
                  <View style={styles.legDetails}>
                    <Text variant="label" tone="tertiary">
                      {leg.fixture.toUpperCase()}
                    </Text>
                    <Text variant="title" style={styles.propTitle}>
                      {leg.prop}
                    </Text>
                    <Text variant="label" tone="brand">
                      {leg.bookmaker.toUpperCase()} · {leg.ev}
                    </Text>
                  </View>

                  <View style={styles.legAction}>
                    <Text variant="dataLg" tone="brand">
                      {leg.odds.toFixed(2)}
                    </Text>
                    <TouchableOpacity
                      style={styles.removeBtn}
                      onPress={() => {
                        if (leg.prediction_id) {
                          removeLegFromSlip(leg.prediction_id);
                        } else {
                          clearSlip();
                        }
                      }}
                      activeOpacity={0.7}
                    >
                      <X size={16} color={tokens.colors.negative} />
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </View>

            {/* Analytical Summary */}
            <Card elevation="inset" style={styles.metricsSummary}>
              <View style={styles.metricRow}>
                <Text variant="label" tone="secondary">
                  COMBINED DECIMAL ODDS
                </Text>
                <Text variant="dataHero" tone="brand">
                  {metrics.totalOdds.toFixed(2)}
                </Text>
              </View>
              <View style={styles.metricRow}>
                <Text variant="label" tone="secondary">
                  MODEL WIN PROBABILITY
                </Text>
                <Text variant="dataMd">{(metrics.jointProb * 100).toFixed(1)}%</Text>
              </View>
              <View style={styles.metricRow}>
                <Text variant="label" tone="secondary">
                  COMBINED MODEL SURPLUS
                </Text>
                <Text variant="dataMd" tone="brand">
                  +{metrics.jointEv.toFixed(1)}%
                </Text>
              </View>
            </Card>

            {/* Clear Watchlist */}
            <View style={styles.actionRow}>
              <Button
                label="Clear Watchlist"
                variant="danger"
                fullWidth
                onPress={clearSlip}
                icon={<Trash2 size={16} color={tokens.colors.negative} />}
              />
            </View>
          </Card>
        )
      ) : null}

      {/* 2. DAILY ANCHOR VIEW */}
      {activeTab === 'anchor' ? (
        <View style={styles.anchorSection}>
          <View style={styles.anchorHeader}>
            <Flame size={16} color={tokens.colors.primary} />
            <Text variant="headlineSm">Today's analysis sets</Text>
          </View>
          {analysis?.core ? <AnalysisSetCard set={analysis.core} /> : (
            <Text variant="bodySm" tone="secondary" style={{ marginHorizontal: 16, marginBottom: 12 }}>
              No Core Analysis Set today: not enough picks passed the rules.
            </Text>
          )}
          {analysis?.high_variance ? <AnalysisSetCard set={analysis.high_variance} /> : null}
          {analysis ? <DroppedByRules dropped={analysis.dropped} /> : null}
        </View>
      ) : null}

      {/* Footer Disclaimer */}
      <View style={{ paddingVertical: 20, alignItems: 'center' }}>
        <Text variant="bodySm" tone="tertiary" style={{ textAlign: 'center' }}>
          Analysis and odds comparison only. No staking on EdgePoint.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    paddingVertical: 12,
    paddingBottom: 96,
  },
  subNavBar: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    marginBottom: 12,
  },
  navTab: {
    paddingVertical: 10,
    marginRight: 20,
  },
  emptyCard: {
    marginHorizontal: 16,
    padding: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    marginTop: 12,
    marginBottom: 6,
  },
  emptyDesc: {
    textAlign: 'center',
    maxWidth: 280,
  },
  slipCard: {
    marginHorizontal: 16,
    padding: 14,
  },
  legsList: {
    gap: 10,
    marginBottom: 14,
  },
  legItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
  },
  legDetails: {
    flex: 1,
    paddingRight: 8,
    gap: 2,
  },
  propTitle: {
    marginTop: 1,
  },
  legAction: {
    alignItems: 'flex-end',
    gap: 6,
  },
  removeBtn: {
    padding: 4,
  },
  metricsSummary: {
    padding: 12,
    gap: 8,
    marginBottom: 12,
  },
  metricRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  anchorSection: {
    paddingHorizontal: 16,
  },
  anchorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
});
