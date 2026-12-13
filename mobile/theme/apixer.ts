import { Platform, ViewStyle } from 'react-native';

/**
 * APIXER-style light analytics palette (selected by Sanni, Dec 2026).
 * Off-white canvas, crisp white cards, muted teal accent (data only), monochrome
 * icon containers, delta pills and a dark charcoal floating nav.
 * Ink hierarchy: #0B0D10 primary, #4B5260 secondary, #717886 muted.
 */
export const apixer = {
  canvas: '#F5F6F8',
  card: '#FFFFFF',
  hairline: '#E5E7EB',
  text: '#0B0D10',
  textSecondary: '#4B5260',
  textMuted: '#717886',
  teal: '#3A8E8C',
  tealSoft: 'rgba(58, 142, 140, 0.12)',
  track: '#F0F2F5',
  ink: '#0B0D10',
  iconWell: '#F0F2F5',
  iconWellBorder: '#E5E7EB',
  nav: '#141517',
  navInactive: '#8A909C',
  // Icon containers are monochrome everywhere (no rainbow pastel circles). The tone keys are
  // kept so existing call sites compile; every tone resolves to ink on a neutral well.
  pastel: {
    purple: { fg: '#0B0D10', bg: '#F0F2F5' },
    tealBlue: { fg: '#0B0D10', bg: '#F0F2F5' },
    lime: { fg: '#0B0D10', bg: '#F0F2F5' },
    amber: { fg: '#0B0D10', bg: '#F0F2F5' },
  },
  delta: {
    up: { bg: '#E8F8F0', fg: '#15803D' },
    down: { bg: '#FEECEC', fg: '#DC2626' },
    neutral: { bg: '#F0F2F5', fg: '#4B5260' },
    sample: { bg: '#FEF6E7', fg: '#B45309' },
  },
  radius: { card: 18, pill: 999 },
} as const;

export type PastelTone = keyof typeof apixer.pastel;
export type DeltaTone = keyof typeof apixer.delta;

/** Two-layer depth: a 1px contact shadow plus a soft 8px lift. */
export const apixerShadow: ViewStyle = Platform.select<ViewStyle>({
  web: { boxShadow: '0 1px 2px rgba(11, 13, 16, 0.05), 0 8px 24px -12px rgba(11, 13, 16, 0.10)' } as ViewStyle,
  default: {
    shadowColor: '#0B0D10',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 2,
  },
}) as ViewStyle;

export const apixerCard: ViewStyle = {
  backgroundColor: apixer.card,
  borderRadius: apixer.radius.card,
  borderWidth: 1,
  borderColor: apixer.hairline,
  ...apixerShadow,
};

const SPACE = Platform.select({
  web: "'Space Grotesk', SpaceGrotesk_700Bold, -apple-system, BlinkMacSystemFont, sans-serif",
  default: 'SpaceGrotesk_700Bold',
});
const HANKEN = Platform.select({
  web: "'Hanken Grotesk', HankenGrotesk_600SemiBold, -apple-system, BlinkMacSystemFont, sans-serif",
  default: 'HankenGrotesk_600SemiBold',
});
const HANKEN_BOLD = Platform.select({
  web: "'Hanken Grotesk', HankenGrotesk_700Bold, -apple-system, BlinkMacSystemFont, sans-serif",
  default: 'HankenGrotesk_700Bold',
});
const HANKEN_REGULAR = Platform.select({
  web: "'Hanken Grotesk', HankenGrotesk_400Regular, -apple-system, BlinkMacSystemFont, sans-serif",
  default: 'HankenGrotesk_400Regular',
});
const MONO = Platform.select({
  web: "'JetBrains Mono', JetBrainsMono_600SemiBold, monospace",
  default: 'JetBrainsMono_600SemiBold',
});
const MONO_MEDIUM = Platform.select({
  web: "'JetBrains Mono', JetBrainsMono_500Medium, monospace",
  default: 'JetBrainsMono_500Medium',
});

/**
 * heading  - Space Grotesk 700 (wordmark, titles, tight tracking)
 * body     - Hanken Grotesk 600 (UI), bodyBold 700, bodyRegular 400 (copy)
 * mono     - JetBrains Mono 600 for every number (KPIs, odds, edges, kickoff times), monoMedium 500
 */
export const apixerFonts = {
  heading: SPACE as string,
  body: HANKEN as string,
  bodyBold: HANKEN_BOLD as string,
  bodyRegular: HANKEN_REGULAR as string,
  mono: MONO as string,
  monoMedium: MONO_MEDIUM as string,
};

/** All-caps micro label: +0.07em tracking. */
export const microLabel = {
  fontFamily: HANKEN_BOLD as string,
  fontSize: 12,
  lineHeight: 16,
  fontWeight: '700' as const,
  letterSpacing: 0.84,
  textTransform: 'uppercase' as const,
};
