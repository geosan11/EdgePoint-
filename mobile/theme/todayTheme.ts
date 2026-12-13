import { Platform, TextStyle } from 'react-native';

export const todayTheme = {
  colors: {
    background: '#F5F6F8',
    surface: '#FFFFFF',
    surfaceElevated: '#FFFFFF',
    surfaceInset: '#F1F3F5',
    surfaceMuted: '#F5F6F8',
    border: '#ECEEF1',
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
    textPrimary: '#111315',
    textSecondary: '#4B5563',
    textTertiary: '#6B7280',
    textMuted: '#6B7280',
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
    // APIXER: numbers and labels use Space Grotesk / Hanken instead of a terminal mono face.
    mono: {
      regular: 'HankenGrotesk_500Medium',
      medium: 'HankenGrotesk_600SemiBold',
      semiBold: 'SpaceGrotesk_600SemiBold',
      bold: 'SpaceGrotesk_700Bold',
    },
  },
};
