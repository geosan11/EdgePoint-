import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Bell, UserRound } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBetStore } from '../stores/useBetStore';
import { useAuth } from '../lib/auth';
import { apixer, apixerFonts, apixerShadow } from '../theme/apixer';

/**
 * The app runs in the APIXER light theme on every in-app route.
 * Kept as a function so existing callers (root layout) keep working.
 */
export function isLightScreenRoute(_pathname?: string | null, _segments?: string[] | null): boolean {
  return true;
}

/** APIXER top bar: EDGEPOINT wordmark left, bell + avatar circles right. */
export function Header() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const slipLegs = useBetStore((s) => s.slipLegs);
  const user = useAuth((s: any) => s.user);
  const topInset = Math.max(insets.top, 8);
  const initial = typeof user?.email === 'string' && user.email.length > 0 ? user.email[0].toUpperCase() : null;

  return (
    <View style={[styles.container, { paddingTop: topInset, height: 64 + topInset }]}>
      <Text accessibilityRole="header" style={styles.wordmark} numberOfLines={1}>
        EDGEPOINT
      </Text>
      <View style={styles.right}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={slipLegs.length > 0 ? 'Watchlist, ' + slipLegs.length + ' saved' : 'Watchlist alerts'}
          style={[styles.circle, apixerShadow]}
          onPress={() => router.push('/app/(tabs)/tracker')}
          activeOpacity={0.8}
        >
          <Bell size={18} color={apixer.text} strokeWidth={2} />
          {slipLegs.length > 0 ? <View style={styles.dot} /> : null}
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Account, billing and more"
          style={[styles.circle, styles.avatar, apixerShadow]}
          onPress={() => router.push('/app/(tabs)/profile')}
          activeOpacity={0.8}
        >
          {initial ? <Text style={styles.avatarText}>{initial}</Text> : <UserRound size={18} color="#FFFFFF" strokeWidth={2} />}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    width: '100%',
    backgroundColor: apixer.canvas,
  },
  wordmark: {
    fontFamily: apixerFonts.heading,
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.6,
    color: apixer.text,
    flexShrink: 1,
  },
  right: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  circle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: apixer.hairline,
  },
  avatar: { backgroundColor: apixer.teal, borderColor: apixer.teal },
  avatarText: { fontFamily: apixerFonts.heading, fontSize: 15, fontWeight: '700', color: '#FFFFFF' },
  dot: {
    position: 'absolute',
    top: 9,
    right: 10,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#DC2626',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
});
