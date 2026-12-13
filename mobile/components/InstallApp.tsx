import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Download, Share, Smartphone, X } from 'lucide-react-native';
import { Text } from './ui';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface InstallAppProps {
  dismissible?: boolean;
  variant?: 'card' | 'button';
}

const DISMISS_KEY = 'edgepoint-install-dismissed';

export function InstallApp({ dismissible = false, variant = 'card' }: InstallAppProps) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIosSafari, setIsIosSafari] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;

    const standalone =
      window.matchMedia?.('(display-mode: standalone)')?.matches ||
      (window.navigator as any).standalone === true;
    setIsStandalone(Boolean(standalone));

    const ua = window.navigator.userAgent || '';
    const ios = /iPad|iPhone|iPod/.test(ua) && !(window as any).MSStream;
    const safari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua);
    setIsIosSafari(ios && safari);

    if (dismissible) {
      AsyncStorage.getItem(DISMISS_KEY).then((val) => {
        if (val === '1') setDismissed(true);
      });
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, [dismissible]);

  if (Platform.OS !== 'web' || isStandalone || installed) {
    return null;
  }

  if (dismissible && dismissed) {
    return null;
  }

  const handleDismiss = async () => {
    setDismissed(true);
    await AsyncStorage.setItem(DISMISS_KEY, '1').catch(() => undefined);
  };

  const handleInstallPress = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setInstalled(true);
      }
      setDeferredPrompt(null);
      return;
    }
    setShowInstructions((prev) => !prev);
  };

  const instructionsText = isIosSafari
    ? 'Tap Share in Safari, then choose "Add to Home Screen".'
    : 'Open Chrome menu (⋮) and tap "Install app" or "Add to Home screen".';

  if (variant === 'button') {
    return (
      <View style={styles.buttonWrap}>
        <TouchableOpacity
          style={styles.secondaryCta}
          onPress={handleInstallPress}
          activeOpacity={0.8}
        >
          <Download size={16} color="#3A8E8C" />
          <Text variant="title" style={styles.secondaryCtaText}>
            Install EdgePoint on your phone
          </Text>
        </TouchableOpacity>
        {showInstructions && !deferredPrompt ? (
          <View style={styles.inlineSteps}>
            {isIosSafari ? <Share size={14} color="#3A8E8C" /> : <Smartphone size={14} color="#3A8E8C" />}
            <Text variant="bodySm" tone="secondary" style={{ flex: 1 }}>
              {instructionsText}
            </Text>
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        <View style={styles.iconBox}>
          <Smartphone size={18} color="#3A8E8C" />
        </View>
        <View style={styles.cardCopy}>
          <Text variant="title" style={styles.cardTitle}>
            Install EdgePoint on your phone
          </Text>
          <Text variant="bodySm" tone="secondary" style={{ marginTop: 2 }}>
            {deferredPrompt
              ? 'Add EdgePoint to your home screen for full-screen, app-like access.'
              : instructionsText}
          </Text>
        </View>
        {dismissible ? (
          <TouchableOpacity
            onPress={handleDismiss}
            style={styles.closeBtn}
            accessibilityLabel="Dismiss install prompt"
            activeOpacity={0.7}
          >
            <X size={16} color="#6B7280" />
          </TouchableOpacity>
        ) : null}
      </View>

      {deferredPrompt ? (
        <TouchableOpacity style={styles.installBtn} onPress={handleInstallPress} activeOpacity={0.8}>
          <Download size={15} color="#FFFFFF" />
          <Text variant="title" style={styles.installBtnText}>
            Install App
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  buttonWrap: {
    gap: 8,
  },
  secondaryCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#3A8E8C',
    backgroundColor: '#FFFFFF',
  },
  secondaryCtaText: {
    color: '#3A8E8C',
    fontSize: 15,
    fontWeight: '700',
  },
  inlineSteps: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#ECEEF1',
    borderRadius: 14,
    padding: 14,
    gap: 12,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(58, 142, 140, 0.10)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardCopy: {
    flex: 1,
  },
  cardTitle: {
    color: '#111315',
    fontSize: 14,
    fontWeight: '700',
  },
  closeBtn: {
    padding: 4,
  },
  installBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#3A8E8C',
    paddingVertical: 10,
    borderRadius: 10,
  },
  installBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
