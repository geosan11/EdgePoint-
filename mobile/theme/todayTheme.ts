import { Platform, TextStyle } from 'react-native';

export const todayTheme = {
  colors: {
    background: '#F5F6F8',
    surface: '#FFFFFF',
    surfaceElevated: '#FFFFFF',
    surfaceInset: '#F0F2F5',
    surfaceMuted: '#F5F6F8',
    border: '#E5E7EB',
    borderSubtle: '#F1F3F5',
    borderStrong: '#CBD5E1',
    primary: '#3A8E8C',
    primarySoft: 'rgba(58, 142, 140, 0.10)',
    primaryBorder: 'rgba(58, 142, 140, 0.30)',
    onPrimary: '#FFFFFF',
    liveCyan: '#0284C7',
    liveCyanSoft: 'rgba(2, 132, 199, 0.10)',
    liveCyanBorder: 'rgba(2, 132, 199, 0.30)',
    sampleAmber: '#D97706',
    sampleAmberSoft: 'rgba(217, 119, 6, 0.10)',
    sampleAmberBorder: 'rgba(217, 119, 6, 0.30)',
    textPrimary: '#0B0D10',
    textSecondary: '#4B5260',
    textTertiary: '#717886',
    textMuted: '#717886',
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
    // Every number (odds, edges, %, KPIs, kickoff times) is set in JetBrains Mono with tabular-nums.
    mono: {
      regular: 'JetBrainsMono_400Regular',
      medium: 'JetBrainsMono_500Medium',
      semiBold: 'JetBrainsMono_600SemiBold',
      bold: 'JetBrainsMono_700Bold',
    },
  },
};
