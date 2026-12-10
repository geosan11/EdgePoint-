import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AlertCircle, CheckCircle2 } from 'lucide-react-native';
import { Button, Card, Text } from '../../components/ui';
import { refreshProFromProfile, useAuth } from '../../lib/auth';
import { BillingState, verifyCheckout } from '../../lib/billing';
import { useTheme } from '../../stores/useThemeStore';

function formatEndDate(iso: string | null): string {
  if (!iso) return 'the end of your trial';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'the end of your trial';
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export default function BillingReturnScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ reference?: string; trxref?: string }>();
  const { tokens } = useTheme();
  const user = useAuth((s) => s.user);
  const initialized = useAuth((s) => s.initialized);

  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [billing, setBilling] = useState<BillingState | null>(null);
  const [errorMessage, setErrorMessage] = useState('');

  const referenceParam = params.reference || params.trxref;
  const reference = Array.isArray(referenceParam) ? referenceParam[0] : referenceParam;

  useEffect(() => {
    if (!initialized) return;

    if (!reference) {
      setStatus('error');
      setErrorMessage('Missing payment reference. Please return and try again.');
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const result = await verifyCheckout(reference);
        await refreshProFromProfile(user);
        if (!cancelled) {
          setBilling(result);
          setStatus('success');
        }
      } catch (err) {
        if (!cancelled) {
          setStatus('error');
          setErrorMessage(
            err instanceof Error
              ? err.message
              : 'Could not verify your card check. Please contact support if this persists.'
          );
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [initialized, reference, user]);

  const endDate = formatEndDate(billing?.trial_ends_at ?? billing?.current_period_end ?? null);

  return (
    <View style={[styles.screen, { backgroundColor: tokens.colors.background }]}>
      <Card style={styles.card}>
        {status === 'loading' ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={tokens.colors.primary} />
            <Text variant="headlineSm" style={styles.title}>
              Confirming your card check...
            </Text>
            <Text variant="bodySm" tone="secondary" style={styles.body}>
              Hold on a moment while we activate your access.
            </Text>
          </View>
        ) : status === 'success' ? (
          <View style={styles.center}>
            <CheckCircle2 size={42} color={tokens.colors.primary} />
            <Text variant="headline" style={styles.title}>
              {billing?.status === 'trialing' ? 'Free trial active' : 'EdgePoint+ Pro active'}
            </Text>
            <Text variant="body" tone="secondary" style={styles.body}>
              {billing?.status === 'trialing'
                ? `Your 14-day free trial is active until ${endDate}. You won't be charged before then, and you can cancel any time in More > Subscription.`
                : `Your subscription is active until ${endDate}. You can manage or cancel any time in More > Subscription.`}
            </Text>
            <Button
              label="Back to Home"
              variant="primary"
              fullWidth
              onPress={() => router.replace('/app')}
              style={styles.button}
            />
          </View>
        ) : (
          <View style={styles.center}>
            <AlertCircle size={42} color={tokens.colors.negative} />
            <Text variant="headlineSm" style={styles.title}>
              Verification failed
            </Text>
            <Text variant="bodySm" tone="secondary" style={styles.body}>
              {errorMessage}
            </Text>
            <Button
              label="Back to Home"
              variant="primary"
              fullWidth
              onPress={() => router.replace('/app')}
              style={styles.button}
            />
          </View>
        )}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    padding: 24,
  },
  center: {
    alignItems: 'center',
    gap: 12,
  },
  title: {
    textAlign: 'center',
    marginTop: 4,
  },
  body: {
    textAlign: 'center',
    lineHeight: 20,
  },
  button: {
    marginTop: 8,
  },
});
