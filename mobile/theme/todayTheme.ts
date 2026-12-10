import { Platform, TextStyle } from 'react-native';

export const todayTheme = {
  colors: {
    background: '#F8FAFC',
    surface: '#FFFFFF',
    surfaceElevated: '#FFFFFF',
    surfaceInset: '#F1F5F9',
    surfaceMuted: '#F8FAFC',
    border: '#E2E8F0',
    borderSubtle: '#F1F5F9',
    borderStrong: '#CBD5E1',
    primary: '#059669',
    primarySoft: 'rgba(5, 150, 105, 0.10)',
    primaryBorder: 'rgba(5, 150, 105, 0.30)',
    onPrimary: '#FFFFFF',
    liveCyan: '#0284C7',
    liveCyanSoft: 'rgba(2, 132, 199, 0.10)',
    liveCyanBorder: 'rgba(2, 132, 199, 0.30)',
    sampleAmber: '#D97706',
    sampleAmberSoft: 'rgba(217, 119, 6, 0.10)',
    sampleAmberBorder: 'rgba(217, 119, 6, 0.30)',
    textPrimary: '#0F172A',
    textSecondary: '#475569',
    textTertiary: '#64748B',
    textMuted: '#64748B',
    textDisabled: '#94A3B8',
  },
  fonts: {
    // Android requires per-weight family names; these match expo-google-fonts imports
    hanken: {
      regular: 'HankenGrotesk_400Regular',
      medium: 'HankenGrotesk_500Medium',
      semiBold: 'HankenGrotesk_600SemiBold',
      bold: 'HankenGrotesk_700Bold',
    },
    space: {
      medium: 'SpaceGrotesk_500Medium',
      semiBold: 'SpaceGrotesk_600SemiBold',
      bold: 'SpaceGrotesk_700Bold',
    },
    mono: {
      regular: 'JetBrainsMono_400Regular',
      medium: 'JetBrainsMono_500Medium',
      semiBold: 'JetBrainsMono_600SemiBold',
      bold: 'JetBrainsMono_700Bold',
    },
  },
};
