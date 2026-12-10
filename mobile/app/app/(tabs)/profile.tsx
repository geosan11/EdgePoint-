import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Platform, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  BarChart3,
  ChevronRight,
  CreditCard,
  Crown,
  Layers,
  Palette,
  PenSquare,
  ShieldCheck,
  User,
  Users,
  X,
  Zap,
} from 'lucide-react-native';
import { CreatePostModal } from '../../../components/CreatePostModal';
import { Badge, Button, Card, Text } from '../../../components/ui';
import { refreshProFromProfile, useAuth } from '../../../lib/auth';
import { BillingState, cancelSubscription, getBillingStatus } from '../../../lib/billing';
import { PAYMENTS_ENABLED } from '../../../lib/pricing';
import { isSupabaseConfigured } from '../../../lib/supabase';
import { useBetStore } from '../../../stores/useBetStore';
import { InstallApp } from '../../../components/InstallApp';
import { useCommunityStore } from '../../../stores/useCommunityStore';
import { ThemeContext, ThemeMode, useTheme } from '../../../stores/useThemeStore';
import { lightTokens } from '../../../theme/tokens';

function formatDate(iso: string | null | undefined): string {
  if (!iso) return 'N/A';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'N/A';
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function statusLabel(billing: BillingState | null, isPro: boolean): string {
  if (!billing) return isPro ? 'Active' : 'Free';
  if (billing.cancel_at_period_end) return 'Cancelled';
  switch (billing.status) {
    case 'trialing':
      return 'Free trial';
    case 'active':
      return 'Active';
    case 'past_due':
      return 'Payment issue';
    case 'canceled':
      return 'Cancelled';
    default:
      return isPro ? 'Active' : 'Free';
  }
}

export default function ProfileScreen() {
  const router = useRouter();
  const authUser = useAuth((s) => s.user);
  const authSignOut = useAuth((s) => s.signOut);
  const { isPro, openPaywall, slipLegs } = useBetStore();
  const { mode, setMode } = useTheme();
  const tokens = lightTokens;
  const { tipsters, subscribedTipsterIds, unsubscribeFromTipster } = useCommunityStore();

  const [createPostVisible, setCreatePostVisible] = useState(false);
  const [billing, setBilling] = useState<BillingState | null>(null);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [billingError, setBillingError] = useState('');

  const subscribedTipsters = tipsters.filter((t) => subscribedTipsterIds.includes(t.id));

  const loadBilling = useCallback(async () => {
    if (!authUser || !PAYMENTS_ENABLED) {
      setBilling(null);
      return;
    }
    try {
      const status = await getBillingStatus();
      setBilling(status);
      setBillingError('');
    } catch {
      // Silently keep null if billing endpoint is not configured in this environment
      setBilling(null);
    }
  }, [authUser]);

  useEffect(() => {
    loadBilling();
  }, [loadBilling]);

  const performCancel = async () => {
    setCancelLoading(true);
    setBillingError('');
    try {
      const updated = await cancelSubscription();
      setBilling(updated);
      await refreshProFromProfile(authUser);
    } catch (err) {
      setBillingError(err instanceof Error ? err.message : 'Unable to cancel subscription.');
    } finally {
      setCancelLoading(false);
    }
  };

  const handleCancelSubscription = () => {
    const endIso = billing?.trial_ends_at ?? billing?.current_period_end;
    const msg = `Your access will remain active until ${formatDate(endIso)}, and you will not be billed again.`;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm(`Cancel subscription?\n\n${msg}`)) {
        performCancel();
      }
      return;
    }
    Alert.alert('Cancel subscription', msg, [
      { text: 'Keep subscription', style: 'cancel' },
      { text: 'Cancel subscription', style: 'destructive', onPress: performCancel },
    ]);
  };

  const modeOptions: { label: string; value: ThemeMode }[] = [
    { label: 'Dark', value: 'dark' },
    { label: 'Light', value: 'light' },
    { label: 'System', value: 'system' },
  ];

  const effectiveStatus = statusLabel(billing, isPro);
  const endDateIso = billing?.trial_ends_at ?? billing?.current_period_end ?? null;
  const canCancel =
    Boolean(authUser) &&
    Boolean(billing) &&
    (billing?.status === 'trialing' || billing?.status === 'active') &&
    !billing?.cancel_at_period_end;

  return (
    <ThemeContext.Provider value={lightTokens}>
      <ScrollView
        style={[styles.screen, { backgroundColor: tokens.colors.background }]}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Account */}
        <View style={[styles.accountCard, { backgroundColor: tokens.colors.surface, borderColor: tokens.colors.border }]}>
          <View style={{ flex: 1 }}>
            <Text variant="label" tone="secondary">ACCOUNT</Text>
            <Text variant="body" style={{ fontWeight: '700', marginTop: 2 }} numberOfLines={1}>
              {authUser?.email ?? (isSupabaseConfigured ? 'Guest' : 'Accounts not configured')}
            </Text>
            <Text variant="bodySm" tone="tertiary">
              {authUser ? 'Watchlist syncs to your account.' : 'Sign in to sync your Watchlist and subscription.'}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.accountBtn, { borderColor: tokens.colors.primary }]}
            onPress={() => (authUser ? authSignOut() : router.push('/auth'))}
            activeOpacity={0.7}
          >
            <Text variant="badge" tone="brand">{authUser ? 'Sign out' : 'Sign in'}</Text>
          </TouchableOpacity>
        </View>

        <InstallApp dismissible variant="card" />

        {/* Hub & Quick Links */}
        <Card style={styles.card}>
          <Text variant="title" style={styles.cardHeaderTitle}>
            Hub & Quick Links
          </Text>
          <Text variant="bodySm" tone="secondary" style={styles.cardHeaderSub}>
            Your saved picks, past results and community notes
          </Text>

          <View style={styles.quickLinksContainer}>
            <TouchableOpacity
              style={[styles.quickLinkRow, { borderBottomColor: tokens.colors.border }]}
              onPress={() => router.push('/app/(tabs)/tracker')}
              activeOpacity={0.7}
            >
              <View style={[styles.quickLinkIcon, { backgroundColor: tokens.colors.primarySoft }]}>
                <Layers size={18} color={tokens.colors.primary} />
              </View>
              <View style={styles.quickLinkText}>
                <Text variant="headlineSm" style={styles.quickLinkTitle}>Watchlist & Pick Log</Text>
                <Text variant="bodySm" tone="secondary">Saved picks and closing line tracking</Text>
              </View>
              {slipLegs.length > 0 && (
                <Badge
                  label={`${slipLegs.length} ${slipLegs.length === 1 ? 'pick' : 'picks'}`}
                  tone="positive"
                  style={styles.badgeMargin}
                />
              )}
              <ChevronRight size={18} color={tokens.colors.textTertiary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.quickLinkRow, { borderBottomColor: tokens.colors.border }]}
              onPress={() => router.push('/app/(tabs)/record')}
              activeOpacity={0.7}
            >
              <View style={[styles.quickLinkIcon, { backgroundColor: tokens.colors.secondarySoft }]}>
                <BarChart3 size={18} color={tokens.colors.secondary} />
              </View>
              <View style={styles.quickLinkText}>
                <Text variant="headlineSm" style={styles.quickLinkTitle}>Track Record</Text>
                <Text variant="bodySm" tone="secondary">Historical CLV and model verification</Text>
              </View>
              <ChevronRight size={18} color={tokens.colors.textTertiary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.quickLinkRow, { borderBottomWidth: 0 }]}
              onPress={() => router.push('/app/(tabs)/insights')}
              activeOpacity={0.7}
            >
              <View style={[styles.quickLinkIcon, { backgroundColor: 'rgba(245, 158, 11, 0.12)' }]}>
                <Users size={18} color="#F59E0B" />
              </View>
              <View style={styles.quickLinkText}>
                <Text variant="headlineSm" style={styles.quickLinkTitle}>Community Intel</Text>
                <Text variant="bodySm" tone="secondary">Community notes and discussion</Text>
              </View>
              <ChevronRight size={18} color={tokens.colors.textTertiary} />
            </TouchableOpacity>
          </View>
        </Card>

        {/* Subscription Card */}
        <Card style={styles.card}>
          <View style={styles.userHeader}>
            <View
              style={[
                styles.avatar,
                { backgroundColor: tokens.colors.primarySoft, borderColor: tokens.colors.primary },
              ]}
            >
              <User size={24} color={tokens.colors.primary} />
            </View>
            <View style={styles.userInfo}>
              <Text variant="headlineSm">Subscription</Text>
              <Text variant="dataSm" tone="secondary" numberOfLines={1}>
                {authUser?.email ?? 'Guest'}
              </Text>
            </View>
            {isPro ? (
              <Badge
                label={effectiveStatus.toUpperCase()}
                tone="positive"
                filled
                icon={<Crown size={12} color={tokens.colors.onPrimary} />}
              />
            ) : (
              <Badge
                label={effectiveStatus.toUpperCase()}
                tone="warning"
                icon={<Crown size={12} color={tokens.colors.tertiary} />}
              />
            )}
          </View>

          {billing && billing.status !== 'free' ? (
            <View style={[styles.subDetailsBox, { backgroundColor: tokens.colors.surfaceInset, borderColor: tokens.colors.border }]}>
              <View style={styles.subDetailRow}>
                <Text variant="label" tone="secondary">PLAN</Text>
                <Text variant="dataSm" tone="primary">
                  {billing.plan === 'annual' ? 'Annual Pass' : billing.plan === 'weekly' ? 'Weekly Access' : 'EdgePoint+ Pro'}
                </Text>
              </View>
              <View style={styles.subDetailRow}>
                <Text variant="label" tone="secondary">STATUS</Text>
                <Text variant="dataSm" tone={billing.status === 'past_due' ? 'negative' : 'brand'}>
                  {effectiveStatus}
                </Text>
              </View>
              {endDateIso ? (
                <View style={styles.subDetailRow}>
                  <Text variant="label" tone="secondary">
                    {billing.cancel_at_period_end
                      ? 'ACCESS ENDS'
                      : billing.status === 'trialing'
                        ? 'TRIAL ENDS'
                        : 'RENEWS'}
                  </Text>
                  <Text variant="dataSm" tone="primary">{formatDate(endDateIso)}</Text>
                </View>
              ) : null}
              {billing.card_last4 ? (
                <View style={styles.subDetailRow}>
                  <Text variant="label" tone="secondary">CARD</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <CreditCard size={13} color={tokens.colors.textSecondary} />
                    <Text variant="dataSm" tone="primary">
                      {(billing.card_brand || 'Card').toUpperCase()} ending in {billing.card_last4}
                    </Text>
                  </View>
                </View>
              ) : null}
            </View>
          ) : null}

          {billing?.cancel_at_period_end && endDateIso ? (
            <Text variant="bodySm" tone="secondary">
              Cancelled. Access ends on {formatDate(endDateIso)}.
            </Text>
          ) : null}

          {billingError ? (
            <Text variant="bodySm" tone="negative">{billingError}</Text>
          ) : null}

          {!isPro ? (
            <Button
              label="Upgrade to EdgePoint+ Pro"
              variant="primary"
              fullWidth
              onPress={openPaywall}
              icon={<Zap size={16} color={tokens.colors.onPrimary} />}
            />
          ) : (
            <View style={{ gap: 10 }}>
              <View
                style={[
                  styles.proBanner,
                  { backgroundColor: tokens.colors.primarySoft, borderColor: tokens.colors.primary },
                ]}
              >
                <ShieldCheck size={16} color={tokens.colors.primary} />
                <Text variant="title" tone="brand" style={{ fontSize: 12 }}>
                  Pro analysis unlocked
                </Text>
              </View>
              {canCancel ? (
                <Button
                  label="Cancel subscription"
                  variant="ghost"
                  fullWidth
                  loading={cancelLoading}
                  onPress={handleCancelSubscription}
                />
              ) : null}
            </View>
          )}
        </Card>

        {/* Appearance */}
        <Card style={styles.card}>
          <View style={styles.sectionHeader}>
            <Palette size={18} color={tokens.colors.primary} />
            <Text variant="headlineSm">Appearance</Text>
          </View>
          <View style={styles.themeChoices}>
            {modeOptions.map((opt) => {
              const active = mode === opt.value;
              return (
                <TouchableOpacity
                  key={opt.value}
                  style={[
                    styles.themeTab,
                    {
                      backgroundColor: active ? tokens.colors.primarySoft : tokens.colors.surfaceInset,
                      borderColor: active ? tokens.colors.primary : tokens.colors.border,
                    },
                  ]}
                  onPress={() => setMode(opt.value)}
                  activeOpacity={0.7}
                >
                  <Text variant="title" tone={active ? 'brand' : 'secondary'} style={{ fontSize: 12 }}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </Card>

        {/* Subscribed Analysts Management */}
        <Card style={styles.card}>
          <View style={styles.sectionHeader}>
            <Users size={18} color={tokens.colors.primary} />
            <Text variant="headlineSm">Followed Analysts ({subscribedTipsters.length})</Text>
          </View>

          {subscribedTipsters.length === 0 ? (
            <View style={[styles.emptySubBox, { backgroundColor: tokens.colors.surfaceInset, borderColor: tokens.colors.border }]}>
              <Text variant="bodySm" tone="secondary" style={{ textAlign: 'center' }}>
                You have no active analyst subscriptions. Open Community Intel to follow analysts.
              </Text>
            </View>
          ) : (
            <View style={styles.subsList}>
              {subscribedTipsters.map((tipster) => (
                <View
                  key={tipster.id}
                  style={[
                    styles.subItem,
                    { backgroundColor: tokens.colors.surfaceInset, borderColor: tokens.colors.border },
                  ]}
                >
                  <View style={styles.subLeft}>
                    <View style={[styles.subAvatar, { backgroundColor: tokens.colors.surface, borderColor: tokens.colors.primary }]}>
                      <Text style={{ fontSize: 16 }}>{tipster.avatar}</Text>
                    </View>
                    <View style={{ gap: 2 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text variant="title">{tipster.displayName}</Text>
                        <Badge label="VIP ACTIVE" tone="positive" size="sm" />
                      </View>
                      <Text variant="label" tone="secondary">
                        @{tipster.username} · {tipster.winRate}% Hit Rate · +{tipster.roiPct}% Edge
                      </Text>
                    </View>
                  </View>

                  <TouchableOpacity
                    style={[styles.cancelSubBtn, { borderColor: tokens.colors.border }]}
                    onPress={() => {
                      Alert.alert(
                        'Unsubscribe',
                        `Cancel subscription to @${tipster.username}?`,
                        [
                          { text: 'Keep Active', style: 'cancel' },
                          {
                            text: 'Unsubscribe',
                            style: 'destructive',
                            onPress: () => unsubscribeFromTipster(tipster.id),
                          },
                        ]
                      );
                    }}
                    activeOpacity={0.7}
                  >
                    <X size={14} color={tokens.colors.negative} />
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          )}
        </Card>

        {/* Community */}
        <Card style={styles.card}>
          <View style={styles.sectionHeader}>
            <Crown size={18} color={tokens.colors.primary} />
            <Text variant="headlineSm">Community</Text>
          </View>

          <Button
            label="+ Publish Pick to Community Feed"
            variant="ghost"
            fullWidth
            icon={<PenSquare size={15} color={tokens.colors.primary} />}
            onPress={() => setCreatePostVisible(true)}
            style={{ marginTop: 4 }}
          />
        </Card>

        <CreatePostModal visible={createPostVisible} onClose={() => setCreatePostVisible(false)} />
      </ScrollView>
    </ThemeContext.Provider>
  );
}

const styles = StyleSheet.create({
  accountCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
  },
  accountBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    minHeight: 44,
    justifyContent: 'center',
  },
  screen: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 96,
    gap: 14,
  },
  card: {
    padding: 14,
    gap: 10,
  },
  userHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  userInfo: {
    flex: 1,
  },
  subDetailsBox: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    gap: 6,
  },
  subDetailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  proBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    gap: 8,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  themeChoices: {
    flexDirection: 'row',
    gap: 8,
  },
  themeTab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
  },
  emptySubBox: {
    padding: 16,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subsList: {
    gap: 8,
  },
  subItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  subLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  subAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelSubBtn: {
    padding: 6,
    borderRadius: 6,
    borderWidth: 1,
  },
  creatorMetrics: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 10,
  },
  cardHeaderTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 2,
  },
  cardHeaderSub: {
    fontSize: 12,
    marginBottom: 12,
  },
  quickLinksContainer: {
    gap: 0,
  },
  quickLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 12,
  },
  quickLinkIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickLinkText: {
    flex: 1,
  },
  quickLinkTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 2,
  },
  badgeMargin: {
    marginRight: 6,
  },
});
