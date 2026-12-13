import { Platform, TextStyle } from 'react-native';

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceInset: string;
  border: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  primary: string;
  primarySoft: string;
  onPrimary: string;
  secondary: string;
  secondarySoft: string;
  onSecondary: string;
  tertiary: string;
  tertiarySoft: string;
  onTertiary: string;
  warning: string;
  warningSoft: string;
  negative: string;
  negativeSoft: string;
  onNegative: string;
  overlay: string;
}

export type TypographyVariant =
  | 'display'
  | 'headline'
  | 'headlineSm'
  | 'title'
  | 'body'
  | 'bodySm'
  | 'label'
  | 'dataHero'
  | 'dataLg'
  | 'dataMd'
  | 'dataSm'
  | 'badge';

export type Typography = Record<TypographyVariant, TextStyle>;

export interface Spacing {
  xxs: number;
  xs: number;
  sm: number;
  md: number;
  base: number;
  lg: number;
  xl: number;
  xxl: number;
}

export interface Radius {
  sm: number;
  md: number;
  lg: number;
  xl: number;
  xxl: number;
  full: number;
}

export interface ThemeTokens {
  mode: 'light' | 'dark';
  colors: ThemeColors;
  typography: Typography;
  spacing: Spacing;
  radius: Radius;
}

const BODY_REGULAR = Platform.select({
  web: "'Hanken Grotesk', HankenGrotesk_400Regular, -apple-system, BlinkMacSystemFont, sans-serif",
  default: 'HankenGrotesk_400Regular',
});

const BODY_SEMIBOLD = Platform.select({
  web: "'Hanken Grotesk', HankenGrotesk_600SemiBold, -apple-system, BlinkMacSystemFont, sans-serif",
  default: 'HankenGrotesk_600SemiBold',
});

const BODY_BOLD = Platform.select({
  web: "'Hanken Grotesk', HankenGrotesk_700Bold, -apple-system, BlinkMacSystemFont, sans-serif",
  default: 'HankenGrotesk_700Bold',
});

const HEADING_SEMIBOLD = Platform.select({
  web: "'Space Grotesk', SpaceGrotesk_600SemiBold, -apple-system, BlinkMacSystemFont, sans-serif",
  default: 'SpaceGrotesk_600SemiBold',
});

const HEADING_BOLD = Platform.select({
  web: "'Space Grotesk', SpaceGrotesk_700Bold, -apple-system, BlinkMacSystemFont, sans-serif",
  default: 'SpaceGrotesk_700Bold',
});

// Hanken Grotesk body + Space Grotesk headings/numbers
const typography: Typography = {
  display: { fontFamily: HEADING_BOLD, fontWeight: '700', fontSize: 26, lineHeight: 32, letterSpacing: -0.6 },
  headline: { fontFamily: HEADING_BOLD, fontWeight: '700', fontSize: 20, lineHeight: 26, letterSpacing: -0.4 },
  headlineSm: { fontFamily: HEADING_BOLD, fontWeight: '700', fontSize: 16, lineHeight: 22, letterSpacing: -0.2 },
  title: { fontFamily: HEADING_SEMIBOLD, fontWeight: '600', fontSize: 14, lineHeight: 20, letterSpacing: -0.1 },
  body: { fontFamily: BODY_REGULAR, fontWeight: '400', fontSize: 14, lineHeight: 20 },
  bodySm: { fontFamily: BODY_REGULAR, fontWeight: '400', fontSize: 12, lineHeight: 17 },
  label: { fontFamily: BODY_BOLD, fontWeight: '700', fontSize: 12, lineHeight: 14, letterSpacing: 0.5 },
  dataHero: { fontFamily: HEADING_BOLD, fontWeight: '700', fontSize: 24, lineHeight: 28, letterSpacing: -0.5 },
  dataLg: { fontFamily: HEADING_BOLD, fontWeight: '700', fontSize: 19, lineHeight: 24, letterSpacing: -0.3 },
  dataMd: { fontFamily: HEADING_BOLD, fontWeight: '700', fontSize: 15, lineHeight: 20, letterSpacing: -0.1 },
  dataSm: { fontFamily: HEADING_SEMIBOLD, fontWeight: '600', fontSize: 12, lineHeight: 16 },
  badge: { fontFamily: BODY_BOLD, fontWeight: '700', fontSize: 12, lineHeight: 13, letterSpacing: 0.4 },
};

const spacing: Spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  base: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
};

const radius: Radius = {
  sm: 4,
  md: 6,
  lg: 8,
  xl: 10,
  xxl: 20,
  full: 9999,
};

// True-Black Obsidian Terminal Theme
export const darkTokens: ThemeTokens = {
  mode: 'dark',
  typography,
  spacing,
  radius,
  colors: {
    background: '#07080A',
    surface: '#0F1116',
    surfaceElevated: '#151820',
    surfaceInset: '#0A0B0E',
    border: '#1E222B',
    borderStrong: '#2E3442',
    textPrimary: '#FFFFFF',
    textSecondary: '#949CAE',
    textTertiary: '#5A6272',
    primary: '#00E599', // Electric Emerald / Neon Mint
    primarySoft: 'rgba(0, 229, 153, 0.12)',
    onPrimary: '#000000',
    secondary: '#38BDF8',
    secondarySoft: 'rgba(56, 189, 248, 0.12)',
    onSecondary: '#000000',
    tertiary: '#F59E0B',
    tertiarySoft: 'rgba(245, 158, 11, 0.12)',
    onTertiary: '#000000',
    warning: '#F59E0B',
    warningSoft: 'rgba(245, 158, 11, 0.12)',
    negative: '#EF4444',
    negativeSoft: 'rgba(239, 68, 68, 0.12)',
    onNegative: '#FFFFFF',
    overlay: 'rgba(0, 0, 0, 0.88)',
  },
};

// Clean Institutional White Mode
export const lightTokens: ThemeTokens = {
  mode: 'light',
  typography,
  spacing,
  radius,
  colors: {
    background: '#F5F6F8',
    surface: '#FFFFFF',
    surfaceElevated: '#FFFFFF',
    surfaceInset: '#F1F3F5',
    border: '#ECEEF1',
    borderStrong: '#D9DDE3',
    textPrimary: '#111315',
    textSecondary: '#4B5563',
    textTertiary: '#6B7280',
    primary: '#3A8E8C',
    primarySoft: 'rgba(58, 142, 140, 0.12)',
    onPrimary: '#FFFFFF',
    secondary: '#4B9CB8',
    secondarySoft: 'rgba(75, 156, 184, 0.14)',
    onSecondary: '#FFFFFF',
    tertiary: '#D97706',
    tertiarySoft: 'rgba(217, 119, 6, 0.12)',
    onTertiary: '#FFFFFF',
    warning: '#D97706',
    warningSoft: 'rgba(217, 119, 6, 0.12)',
    negative: '#DC2626',
    negativeSoft: 'rgba(220, 38, 38, 0.12)',
    onNegative: '#FFFFFF',
    overlay: 'rgba(15, 23, 42, 0.6)',
  },
};
