import '../global.css';
import React, { useCallback, useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Stack, usePathname, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Header, isLightScreenRoute } from '../components/Header';
import { PaywallModal } from '../components/PaywallModal';
import { useAuth } from '../lib/auth';
import { checkProEntitlement, initRevenueCat } from '../lib/revenuecat';
import { useBetStore } from '../stores/useBetStore';
import { useTheme } from '../stores/useThemeStore';
import { darkTokens, lightTokens } from '../theme/tokens';
import { useAppFonts } from '../theme/fonts';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const setPro = useBetStore((state) => state.setPro);
  const { tokens, scheme } = useTheme();
  const fontsLoaded = useAppFonts();
  const pathname = usePathname();
  const segments = useSegments();

  const isLanding = pathname === '/' || pathname === '';
  const isLight = isLightScreenRoute(pathname, segments) || scheme === 'light';
  const activeBg = isLight ? lightTokens.colors.background : tokens.colors.background;

  useEffect(() => {
    useAuth.getState().init().catch((e) => console.warn('auth init failed', e));
  }, []);

  useEffect(() => {
    (async () => {
      await initRevenueCat();
      const isPro = await checkProEntitlement();
      if (isPro) setPro(true);
    })();
  }, [setPro]);

  const onLayoutRootView = useCallback(async () => {
    if (fontsLoaded) {
      await SplashScreen.hideAsync();
    }
  }, [fontsLoaded]);

  if (!fontsLoaded) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <View
        style={[
          styles.outerShell,
          { backgroundColor: Platform.OS === 'web' && !isLanding ? '#F1F5F9' : activeBg },
        ]}
        onLayout={onLayoutRootView}
      >
        <View
          style={[
            styles.container,
            { backgroundColor: activeBg },
            Platform.OS === 'web' && !isLanding && styles.webAppColumn,
          ]}
        >
          <StatusBar style={isLight ? 'dark' : 'light'} backgroundColor={activeBg} />
          {!isLanding ? <Header /> : null}
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: activeBg },
            }}
          >
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Screen name="app" options={{ headerShown: false }} />
            <Stack.Screen name="auth" options={{ headerShown: false, presentation: 'modal' }} />
            <Stack.Screen name="billing/return" options={{ headerShown: false }} />
          </Stack>
          <PaywallModal />
        </View>
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  outerShell: {
    flex: 1,
    alignItems: Platform.OS === 'web' ? 'center' : 'stretch',
  },
  container: {
    flex: 1,
    width: '100%',
  },
  webAppColumn: {
    maxWidth: 520,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: '#E2E8F0',
  },
});
