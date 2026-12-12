import React from 'react';
import { StyleSheet, View } from 'react-native';
import { AlertTriangle, Ban, Layers, Lock, Sparkles, Zap } from 'lucide-react-native';
import { BADGE_LABELS, ESTIMATED_PRICE_NOTE } from '../lib/analysisSets';
import { AnalysisLeg, AnalysisSet, DroppedPick } from '../lib/types';
import { useBetStore } from '../stores/useBetStore';
import { useTheme } from '../stores/useThemeStore';
import { Badge, Button, Card, MetricTile, Text } from './ui';

export function PriceSourceBadge({ source }: { source: AnalysisLeg['price_source'] }) {
  return source === 'direct' ? (
    <Badge label="Quote" tone="positive" size="sm" />
  ) : (
    <Badge label="Est." tone="warning" size="sm" />
  );
}

function LegRow({ leg, index }: { leg: AnalysisLeg; index: number }) {
  const { tokens } = useTheme();
  return (
    <View style={[styles.legItem, { backgroundColor: tokens.colors.surfaceInset, borderColor: tokens.colors.border }]}>
      <View style={styles.legTop}>
        <Text variant="dataSm" tone="brand">{index + 1}</Text>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodySm" tone="secondary">{leg.match_title}</Text>
          <Text variant="title">{leg.pick}</Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 4 }}>
          <View style={styles.priceRow}>
            <Text variant="dataMd" tone="brand">{leg.local_reference_price.toFixed(2)}</Text>
            <PriceSourceBadge source={leg.price_source} />
          </View>
          <Text variant="dataSm" tone="tertiary">
            {leg.local_reference_book} · best {leg.comparison_price.toFixed(2)} {leg.comparison_book}
          </Text>
        </View>
      </View>
      {leg.price_source === 'estimated_haircut' ? (
        <Text variant="bodySm" tone="tertiary">{leg.price_note}</Text>
      ) : null}
      {leg.warnings.length ? (
        <View style={styles.warnings}>
          {leg.warnings.map((w) => (
            <View key={w.code} style={styles.warningRow}>
              <AlertTriangle size={12} color={tokens.colors.tertiary} style={{ marginTop: 2 }} />
              <Text variant="bodySm" tone="secondary" style={{ flex: 1 }}>{w.message}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function AnalysisSetCard({ set }: { set: AnalysisSet }) {
  const { isPro, openPaywall } = useBetStore();
  const { tokens } = useTheme();
  const isHighVariance = set.kind === 'high_variance';
  const isLocked = !isPro;

  const addToWatchlist = () => {
    if (isLocked) {
      openPaywall();
      return;
    }
    useBetStore.setState({
      slipLegs: set.legs.map((leg) => ({
        prediction_id: leg.prediction_id ?? leg.pick_key,
        fixture: leg.match_title,
        prop: leg.pick,
        selection: leg.pick,
        odds: leg.comparison_price,
        ev: leg.model_edge_pct.toFixed(2) + '%',
        bookmaker: leg.comparison_book,
        edge_score: leg.rule_adjusted_score,
      })),
    });
  };

  return (
    <Card style={styles.card}>
      <View style={styles.topBanner}>
        <View style={styles.titleWrap}>
          {isHighVariance ? <Zap size={16} color={tokens.colors.tertiary} /> : <Sparkles size={16} color={tokens.colors.primary} />}
          <Text variant="title" numberOfLines={1} style={{ flex: 1 }}>{set.title}</Text>
        </View>
        <Badge label={set.leg_count + ' legs'} tone={isHighVariance ? 'warning' : 'info'} size="sm" />
      </View>

      {set.badges.length ? (
        <View style={styles.badgeRow}>
          {set.badges.map((b) => (
            <Badge key={b} label={BADGE_LABELS[b] ?? b} tone={b === 'high_variance' ? 'warning' : 'neutral'} size="sm" />
          ))}
        </View>
      ) : null}

      <Card elevation="inset" style={styles.statsBar}>
        <MetricTile label="LOCAL REF ODDS" value={set.combined_local_reference_odds.toFixed(2)} tone="primary" />
        <MetricTile label="BEST COMPARISON" value={set.combined_comparison_odds.toFixed(2)} />
        <MetricTile label="MODEL PROB" value={(set.model_probability * 100).toFixed(1) + '%'} />
      </Card>

      <View style={styles.legsList}>
        {set.legs.map((leg, i) => <LegRow key={leg.pick_key} leg={leg} index={i} />)}
      </View>

      {set.estimated_price_legs > 0 ? (
        <Text variant="bodySm" tone="tertiary" style={{ marginBottom: 8 }}>{ESTIMATED_PRICE_NOTE}</Text>
      ) : null}
      {set.warnings.map((w) => (
        <Text key={w.code} variant="bodySm" tone="secondary" style={{ marginBottom: 6 }}>{w.message}</Text>
      ))}
      {set.notes ? <Text variant="bodySm" tone="secondary" style={{ marginBottom: 12 }}>{set.notes}</Text> : null}

      <Button
        label={isLocked ? 'Unlock analysis sets' : 'Add all to Watchlist'}
        variant="primary"
        fullWidth
        onPress={addToWatchlist}
        icon={isLocked ? <Lock size={16} color={tokens.colors.onPrimary} /> : <Layers size={16} color={tokens.colors.onPrimary} />}
      />
    </Card>
  );
}

export function DroppedByRules({ dropped }: { dropped: DroppedPick[] }) {
  const { tokens } = useTheme();
  if (!dropped.length) return null;
  return (
    <Card style={styles.card}>
      <View style={styles.titleWrap}>
        <Ban size={16} color={tokens.colors.negative} />
        <Text variant="title">Dropped by rules ({dropped.length})</Text>
      </View>
      <Text variant="bodySm" tone="tertiary" style={{ marginVertical: 8 }}>
        These had a model edge but broke a standing rule, so they are left out of both sets.
      </Text>
      <View style={{ gap: 8 }}>
        {dropped.map((d) => (
          <View key={d.pick_key} style={[styles.legItem, { backgroundColor: tokens.colors.surfaceInset, borderColor: tokens.colors.border }]}>
            <Text variant="bodySm" tone="secondary">{d.match_title}</Text>
            <Text variant="title">{d.pick}</Text>
            {d.reasons.map((r) => (
              <Text key={r.code} variant="bodySm" tone="negative">{r.message}</Text>
            ))}
          </View>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 16, marginBottom: 16, padding: 14 },
  topBanner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  titleWrap: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, marginRight: 8 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  statsBar: { flexDirection: 'row', justifyContent: 'space-between', padding: 10, marginBottom: 12 },
  legsList: { gap: 8, marginBottom: 12 },
  legItem: { borderRadius: 8, padding: 10, borderWidth: 1, gap: 6 },
  legTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  warnings: { gap: 4 },
  warningRow: { flexDirection: 'row', gap: 6 },
});
