import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CalendarDays, LayoutDashboard, LineChart, MoreHorizontal } from '../../../components/icons/EdgeIcons';
import { apixer, apixerFonts } from '../../../theme/apixer';

/**
 * APIXER floating dark pill nav with exactly four tabs.
 *   Dashboard -> index
 *   Matches   -> matches
 *   Analysis  -> edges (Analysis + Odds Scanner segments)
 *   More      -> profile (Watchlist, Track Record, Community, Billing/Trial, Install App, Settings)
 * Every other screen stays routable with href: null.
 */
export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, 0) + Platform.select({ ios: 8, default: 14 })!;

  const icon = (Icon: React.ComponentType<any>) =>
    function TabIcon({ color, focused }: { color: string; focused: boolean }) {
      return (
        <View style={[styles.iconWrap, focused && styles.iconWrapActive]}>
          <Icon size={20} color={color} strokeWidth={focused ? 2 : 1.75} />
        </View>
      );
    };

  return (
    <Tabs
      initialRouteName="index"
      sceneContainerStyle={{ backgroundColor: apixer.canvas }}
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          position: 'absolute',
          bottom,
          left: 16,
          right: 16,
          maxWidth: 488,
          alignSelf: 'center',
          ...(Platform.OS === 'web' ? ({ marginHorizontal: 'auto', width: 'calc(100% - 32px)' } as any) : {}),
          height: 68,
          borderRadius: 32,
          backgroundColor: apixer.nav,
          borderTopWidth: 0,
          borderWidth: 0,
          paddingTop: 8,
          paddingBottom: 8,
          paddingHorizontal: 6,
          shadowColor: '#0F172A',
          shadowOffset: { width: 0, height: 10 },
          shadowOpacity: 0.22,
          shadowRadius: 24,
          elevation: 12,
        },
        tabBarActiveTintColor: '#FFFFFF',
        tabBarInactiveTintColor: apixer.navInactive,
        tabBarLabelStyle: {
          fontFamily: apixerFonts.bodyBold,
          fontWeight: '600',
          fontSize: 12,
          lineHeight: 16,
          letterSpacing: 0.2,
          marginTop: 2,
        },
        tabBarItemStyle: { borderRadius: 24 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Dashboard', tabBarIcon: icon(LayoutDashboard) }} />
      <Tabs.Screen name="matches" options={{ title: 'Matches', tabBarIcon: icon(CalendarDays) }} />
      <Tabs.Screen name="edges" options={{ title: 'Analysis', tabBarIcon: icon(LineChart) }} />
      <Tabs.Screen name="profile" options={{ title: 'More', tabBarIcon: icon(MoreHorizontal) }} />

      {/* Hidden but routable */}
      <Tabs.Screen name="scanner" options={{ href: null }} />
      <Tabs.Screen name="tracker" options={{ href: null }} />
      <Tabs.Screen name="record" options={{ href: null }} />
      <Tabs.Screen name="insights" options={{ href: null }} />
      <Tabs.Screen name="parlay" options={{ href: null }} />
      <Tabs.Screen name="radar" options={{ href: null }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  iconWrap: { paddingHorizontal: 12, paddingVertical: 2, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  iconWrapActive: { backgroundColor: 'rgba(255, 255, 255, 0.12)' },
});
