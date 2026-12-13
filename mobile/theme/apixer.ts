import { Platform, ViewStyle } from 'react-native';

/**
 * APIXER-style light analytics palette (selected by Sanni, Dec 2026).
 * Off-white canvas, crisp white cards, muted teal accent, pastel icon badges,
 * delta pills and a dark charcoal floating nav.
 */
export const apixer = {
  canvas: '#F5F6F8',
  card: '#FFFFFF',
  hairline: 'rgba(15, 23, 42, 0.04)',
  text: '#111315',
  textSecondary: '#6B7280',
  textMuted: '#9CA3AF',
  teal: '#3A8E8C',
  tealSoft: 'rgba(58, 142, 140, 0.12)',
  track: '#F1F3F5',
  nav: '#141517',
  navInactive: '#9CA3AF',
  pastel: {
    purple: { fg: '#8B7CF6', bg: 'rgba(139, 124, 246, 0.14)' },
    tealBlue: { fg: '#4B9CB8', bg: 'rgba(75, 156, 184, 0.14)' },
    lime: { fg: '#84B84A', bg: 'rgba(132, 184, 74, 0.16)' },
    amber: { fg: '#D4A74A', bg: 'rgba(212, 167, 74, 0.16)' },
  },
  delta: {
    up: { bg: '#E8F8F0', fg: '#15803D' },
    down: { bg: '#FEECEC', fg: '#DC2626' },
    neutral: { bg: '#F1F5F9', fg: '#475569' },
    sample: { bg: '#FEF6E7', fg: '#B45309' },
  },
  radius: { card: 20, pill: 999 },
} as const;

export type PastelTone = keyof typeof apixer.pastel;
export type DeltaTone = keyof typeof apixer.delta;

/** 0 4px 12px rgba(15, 23, 42, 0.04) on every platform. */
export const apixerShadow: ViewStyle = Platform.select<ViewStyle>({
  web: { boxShadow: '0 4px 12px rgba(15, 23, 42, 0.04)' } as ViewStyle,
  default: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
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
export const apixerFonts = { heading: SPACE as string, body: HANKEN as string, bodyBold: HANKEN_BOLD as string };
