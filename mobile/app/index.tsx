import React from 'react';
import {
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextStyle,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  ArrowRight,
  BarChart3,
  Basketball,
  Clock,
  Football,
  Tennis,
  AmericanFootball,
  LayoutDashboard,
  OddsMatrix,
  Layers3,
  LineChart,
  Radio,
  ShieldCheck,
  Sparkles,
  type EdgeIconComponent,
} from '../components/icons/EdgeIcons';
import { InstallApp } from '../components/InstallApp';
import { apixerFonts } from '../theme/apixer';

/* Reference-locked landing tokens: ink hierarchy, hairlines, one data accent. */
const INK = '#0B0D10';
const INK_2 = '#4B5260';
const INK_3 = '#717886';
const LINE = '#E5E7EB';
const WELL = '#F0F2F5';
const CANVAS = '#F5F6F8';
const ACCENT = '#3A8E8C'; // data accent only: live dot + chart, never chrome

const F = apixerFonts;
const tab: TextStyle = { fontVariant: ['tabular-nums'] };
const micro: TextStyle = { fontFamily: F.monoMedium, fontSize: 12, lineHeight: 16, letterSpacing: 0.84, textTransform: 'uppercase', color: INK_3, ...tab };

const FEATURES: { icon: EdgeIconComponent; title: string; copy: string }[] = [
  {
    icon: LayoutDashboard,
    title: 'Dashboard',
    copy: 'Matches tracked, value signals and the top edge estimate for the time range you choose.',
  },
  {
    icon: OddsMatrix,
    title: 'Multi-book Odds Matrix',
    copy: 'Moneyline, spread and totals across books, side by side against a no-vig fair price.',
  },
  {
    icon: Radio,
    title: 'Live ticker',
    copy: 'In-play scores and game clocks across active fixtures in one horizontal strip.',
  },
  {
    icon: Sparkles,
    title: 'Sharp Action Alert',
    copy: 'Flags the widest price gap on the current slate so you can inspect the numbers fast.',
  },
  {
    icon: Layers3,
    title: 'Analysis Sets',
    copy: 'Core and High-Variance sets from the rules engine, with hard vetoes and price badges.',
  },
  {
    icon: BarChart3,
    title: 'Track Record',
    copy: 'A timestamped pick log graded from final scores, with W–L results and closing-line beat rate.',
  },
];

type BallSpec = { src: string; size: number; rot: string; pos: Record<string, number> };
/* Four transparent studio renders tucked around the hero phone. Decorative only. */
const BALLS_DESKTOP: BallSpec[] = [
  { src: '/balls/ball-basketball.png', size: 92, rot: '-14deg', pos: { top: 40, left: -80 } },
  { src: '/balls/ball-soccer.png', size: 76, rot: '12deg', pos: { bottom: 70, left: -68 } },
  { src: '/balls/ball-americanfootball.png', size: 96, rot: '-8deg', pos: { top: 96, right: -88 } },
  { src: '/balls/ball-tennis.png', size: 58, rot: '20deg', pos: { bottom: 40, right: -48 } },
];
const BALLS_MOBILE: BallSpec[] = [
  { src: '/balls/ball-basketball.png', size: 58, rot: '-14deg', pos: { top: 28, left: -22 } },
  { src: '/balls/ball-soccer.png', size: 48, rot: '12deg', pos: { bottom: 58, left: -22 } },
  { src: '/balls/ball-americanfootball.png', size: 62, rot: '-8deg', pos: { top: 70, right: -26 } },
  { src: '/balls/ball-tennis.png', size: 40, rot: '20deg', pos: { bottom: 28, right: -16 } },
];

const PLAYERS: { src: string; icon: EdgeIconComponent; sport: string; tags: string; alt: string }[] = [
  { src: '/players/player-basketball.jpg', icon: Basketball, sport: 'Basketball', tags: 'NBA · NCAAB · CBA', alt: 'Basketball player dribbling in a plain navy kit' },
  { src: '/players/player-soccer.jpg', icon: Football, sport: 'Football', tags: 'EPL · UCL · LA LIGA', alt: 'Football player striking the ball in a plain white kit' },
  { src: '/players/player-americanfootball.jpg', icon: AmericanFootball, sport: 'American football', tags: 'NFL · NCAAF', alt: 'Quarterback about to throw in a plain green kit' },
  { src: '/players/player-tennis.jpg', icon: Tennis, sport: 'Tennis', tags: 'ATP · WTA', alt: 'Tennis player hitting a forehand in plain white' },
];

const SPECS: { icon: EdgeIconComponent; label: string }[] = [
  { icon: OddsMatrix, label: 'ML · Spread · Totals' },
  { icon: Sparkles, label: 'No-vig fair price' },
  { icon: Clock, label: 'Timestamped log' },
];

const SCREENSHOTS = [
  { src: '/landing/dashboard.png', label: 'Dashboard', caption: 'KPI grid and edge signals by kickoff for the range you pick.' },
  { src: '/landing/matches.png', label: 'Matches', caption: 'Every fixture on one board, filtered by league and time.' },
  { src: '/landing/analysis.png', label: 'Analysis', caption: 'Analysis Sets and the Odds Scanner, one tap apart.' },
];

export default function LandingPage() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 960;
  const isTablet = width >= 640;
  const cols = isDesktop ? 3 : isTablet ? 2 : 1;
  const balls = isTablet ? BALLS_DESKTOP : BALLS_MOBILE;

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.pageContent} showsVerticalScrollIndicator={false}>
      {/* Nav */}
      <View style={styles.navWrap}>
        <View style={[styles.container, styles.navBar]}>
          <View style={styles.brandRow}>
            <View style={styles.brandMark}>
              <LineChart size={16} color="#FFFFFF" />
            </View>
            <Text style={styles.wordmark} accessibilityRole="header">
              EDGEPOINT
            </Text>
          </View>
          <View style={styles.navActions}>
            {isTablet ? (
              <TouchableOpacity onPress={() => router.push('/app/(tabs)/record')} activeOpacity={0.7} style={styles.navLinkBtn}>
                <Text style={styles.navLinkText}>Track Record</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity onPress={() => router.push('/app')} activeOpacity={0.85} style={styles.navCta}>
              <Text style={styles.navCtaText}>Open board</Text>
              <ArrowRight size={14} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* Hero */}
      <View style={styles.heroSection}>
        <View style={[styles.container, isDesktop ? styles.heroGrid : styles.heroStack]}>
          <View style={[styles.heroCopyCol, isDesktop && { maxWidth: 580 }]}>
            <View style={styles.eyebrow}>
              <View style={styles.liveDot} />
              <Text style={[micro, { color: INK_2 }]}>Odds comparison · Sports analysis</Text>
            </View>

            <Text
              style={[
                styles.heroTitle,
                isDesktop
                  ? { fontSize: 56, lineHeight: 58, letterSpacing: -2 }
                  : { fontSize: 36, lineHeight: 40, letterSpacing: -1.2 },
              ]}
            >
              Every book, one board. See where the odds differ.
            </Text>

            <Text style={[styles.heroSubline, isDesktop && { fontSize: 18, lineHeight: 28 }]}>
              Stop checking books one by one. EdgePoint puts prices side by side and shows exactly where they split.
            </Text>

            <View style={[styles.ctaGroup, isTablet && styles.ctaGroupRow]}>
              <TouchableOpacity style={styles.primaryCta} onPress={() => router.push('/app')} activeOpacity={0.85}>
                <Text style={styles.primaryCtaText}>Open today's board</Text>
                <ArrowRight size={16} color="#FFFFFF" />
              </TouchableOpacity>
              <InstallApp variant="button" />
            </View>

            <View style={[styles.specStrip, !isTablet && { flexDirection: 'column', alignItems: 'flex-start' }]}>
              {SPECS.map((s, i) => {
                const Icon = s.icon;
                return (
                  <View key={s.label} style={[styles.specItem, isTablet && i > 0 && styles.specDivider]}>
                    <Icon size={14} color={INK} />
                    <Text style={[micro, { color: INK }]}>{s.label}</Text>
                  </View>
                );
              })}
            </View>

            <View style={styles.trustNoteRow}>
              <ShieldCheck size={16} color="#0B0D10" />
              <Text style={styles.trustText}>Analysis and odds comparison only. No staking.</Text>
            </View>
          </View>

          <View style={styles.heroPhoneCol}>
            {Platform.OS === 'web'
              ? balls.map((b) =>
                  React.createElement('img', {
                    key: b.src,
                    src: b.src,
                    alt: '',
                    'aria-hidden': true,
                    draggable: false,
                    style: {
                      position: 'absolute',
                      width: b.size,
                      height: 'auto',
                      zIndex: 3,
                      pointerEvents: 'none',
                      userSelect: 'none',
                      transform: 'rotate(' + b.rot + ')',
                      filter: 'drop-shadow(0 10px 12px rgba(11,13,16,0.20))',
                      ...b.pos,
                    },
                  }),
                )
              : null}
            <View style={styles.phoneFrame}>
              <View style={styles.phoneNotch} />
              {Platform.OS === 'web' ? (
                <Image
                  source={{ uri: '/landing/dashboard.png' }}
                  style={styles.phoneScreenImg}
                  resizeMode="cover"
                  accessibilityLabel="EdgePoint Dashboard screen"
                />
              ) : (
                <View style={styles.phonePlaceholder} />
              )}
            </View>
          </View>
        </View>
      </View>

      {/* Modules */}
      <View style={styles.section}>
        <View style={styles.container}>
          <View style={[styles.sectionIntro, isDesktop && { maxWidth: 900 }]}>
            <Text style={micro}>01 / Modules</Text>
            <Text style={[styles.sectionTitle, isDesktop && { fontSize: 36, lineHeight: 40, letterSpacing: -1.2 }]}>
              See the full odds picture before you decide.
            </Text>
            <Text style={styles.sectionSub}>
              Every module surfaces price differences and model probabilities without clutter.
            </Text>
          </View>

          <View style={styles.moduleTable}>
            {FEATURES.map((item, idx) => {
              const Icon = item.icon;
              return (
                <View
                  key={item.title}
                  style={[
                    styles.moduleCell,
                    { width: cols === 1 ? '100%' : cols === 2 ? '50%' : '33.3333%' },
                    idx >= cols && { borderTopWidth: 1 },
                    idx % cols !== 0 && { borderLeftWidth: 1 },
                  ]}
                >
                  <View style={styles.moduleHead}>
                    <View style={styles.iconWell}>
                      <Icon size={18} color={INK} />
                    </View>
                    <Text style={[micro, { color: INK_3 }]}>{String(idx + 1).padStart(2, '0')}</Text>
                  </View>
                  <Text style={styles.moduleTitle}>{item.title}</Text>
                  <Text style={styles.moduleCopy}>{item.copy}</Text>
                </View>
              );
            })}
          </View>

          <View style={styles.coverageRow}>
            <View style={styles.midCtaRow}>
              <TouchableOpacity style={styles.outlineCta} onPress={() => router.push('/app/(tabs)/matches')} activeOpacity={0.8}>
                <Text style={styles.outlineCtaText}>Compare odds now</Text>
                <ArrowRight size={14} color="#0B0D10" />
              </TouchableOpacity>
              <TouchableOpacity style={styles.ghostCta} onPress={() => router.push('/app/(tabs)/record')} activeOpacity={0.8}>
                <Text style={styles.ghostCtaText}>See the track record</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>

      {/* Multi-sport coverage */}
      <View style={styles.playersSection}>
        <View style={styles.container}>
          <View style={[styles.sectionIntro, isDesktop && { maxWidth: 900 }]}>
            <Text style={micro}>02 / Coverage</Text>
            <Text style={[styles.sectionTitle, isDesktop && { fontSize: 36, lineHeight: 40, letterSpacing: -1.2 }]}>
              Built for every slate.
            </Text>
            <Text style={styles.sectionSub}>One board across the leagues you follow, with the same odds comparison on every game.</Text>
          </View>
          <View style={[styles.playersGrid, { gap: isDesktop ? 20 : 12 }]}>
            {PLAYERS.map((pl) => {
              const Icon = pl.icon;
              return (
                <View key={pl.sport} style={[styles.playerCard, { width: isDesktop ? '23.5%' : '48%' }]}>
                  <View style={styles.playerPhotoWrap}>
                    {Platform.OS === 'web' ? (
                      <Image source={{ uri: pl.src }} style={styles.playerPhoto} resizeMode="cover" accessibilityLabel={pl.alt} />
                    ) : null}
                  </View>
                  <View style={[styles.playerMeta, !isDesktop && { padding: 12 }]}>
                    <View style={[styles.playerTitleRow, !isDesktop && { flexDirection: 'column', alignItems: 'flex-start', gap: 6 }]}>
                      <Icon size={16} color={INK} />
                      <Text style={[styles.playerTitle, !isDesktop && { fontSize: 15, lineHeight: 20 }]} numberOfLines={1}>{pl.sport}</Text>
                    </View>
                    <Text style={[styles.playerTags, !isDesktop && { fontSize: 12, letterSpacing: 0 }]} numberOfLines={1}>{pl.tags}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      </View>

      {/* Inside the app */}
      <View style={styles.gallerySection}>
        <View style={styles.container}>
          <View style={[styles.sectionIntro, isDesktop && { maxWidth: 900 }]}>
            <Text style={micro}>03 / Inside the app</Text>
            <Text style={[styles.sectionTitle, isDesktop && { fontSize: 36, lineHeight: 40, letterSpacing: -1.2 }]}>
              Built for mobile speed, readable on desktop.
            </Text>
          </View>

          <View style={[styles.shotsRow, isDesktop && styles.shotsRowWide]}>
            {SCREENSHOTS.map((shot, i) => (
              <View key={shot.src} style={[styles.shotCol, isDesktop ? { width: '31%' } : { width: '100%' }]}>
                <View style={styles.phoneFrameSmall}>
                  <View style={styles.phoneNotchSmall} />
                  {Platform.OS === 'web' ? (
                    <Image source={{ uri: shot.src }} style={styles.phoneScreenImgSmall} resizeMode="cover" accessibilityLabel={'EdgePoint ' + shot.label + ' screen'} />
                  ) : (
                    <View style={styles.phonePlaceholder} />
                  )}
                </View>
                <View style={styles.shotLabelRow}>
                  <Text style={[micro, { color: INK_3 }]}>{String(i + 1).padStart(2, '0')}</Text>
                  <Text style={styles.shotLabel}>{shot.label}</Text>
                </View>
                <Text style={styles.shotCaption}>{shot.caption}</Text>
              </View>
            ))}
          </View>
        </View>
      </View>

      {/* Install */}
      <View style={styles.section}>
        <View style={[styles.container, { maxWidth: 680 }]}>
          <InstallApp variant="card" />
        </View>
      </View>

      {/* Footer */}
      <View style={styles.footer}>
        <View style={[styles.container, styles.footerInner, isTablet && styles.footerRow]}>
          <View style={styles.brandRow}>
            <View style={[styles.brandMark, { width: 24, height: 24, borderRadius: 6 }]}>
              <LineChart size={13} color="#FFFFFF" />
            </View>
            <Text style={[styles.wordmark, { fontSize: 15 }]}>EDGEPOINT</Text>
          </View>
          <Text style={[styles.footerCopy, isTablet && { textAlign: 'right' }]}>
            Analysis and odds comparison only. No staking. 18+.
          </Text>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: CANVAS },
  pageContent: { flexGrow: 1 },
  container: { width: '100%', maxWidth: 1120, alignSelf: 'center', paddingHorizontal: 20 },

  navWrap: { backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: LINE },
  navBar: { height: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandMark: { width: 28, height: 28, borderRadius: 7, backgroundColor: INK, alignItems: 'center', justifyContent: 'center' },
  wordmark: { fontFamily: F.heading, fontWeight: '700', fontSize: 17, letterSpacing: 1.6, color: INK },
  navActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  navLinkBtn: { paddingHorizontal: 10, paddingVertical: 8 },
  navLinkText: { fontFamily: F.body, fontWeight: '600', fontSize: 14, color: INK_2 },
  navCta: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: INK, paddingHorizontal: 14, height: 36, borderRadius: 999 },
  navCtaText: { fontFamily: F.bodyBold, fontWeight: '700', fontSize: 13, color: '#FFFFFF' },

  heroSection: { paddingTop: 48, paddingBottom: 56, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: LINE },
  heroGrid: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 48 },
  heroStack: { flexDirection: 'column', gap: 40 },
  heroCopyCol: { flex: 1, gap: 20 },
  eyebrow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 8, paddingHorizontal: 12, height: 28, borderRadius: 999, backgroundColor: WELL, borderWidth: 1, borderColor: LINE },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: ACCENT },
  heroTitle: { fontFamily: F.heading, fontWeight: '700', color: INK, maxWidth: 560 },
  heroSubline: { fontFamily: F.bodyRegular, fontWeight: '400', fontSize: 16, lineHeight: 24, color: INK_2, maxWidth: 480 },
  ctaGroup: { gap: 12, marginTop: 4 },
  ctaGroupRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start' },
  primaryCta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: INK, paddingHorizontal: 22, height: 48, borderRadius: 999 },
  primaryCtaText: { fontFamily: F.bodyBold, fontWeight: '700', fontSize: 15, color: '#FFFFFF' },
  specStrip: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, paddingTop: 16, borderTopWidth: 1, borderTopColor: LINE },
  specItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  specDivider: { borderLeftWidth: 1, borderLeftColor: LINE, paddingLeft: 10 },
  trustNoteRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  trustText: { flex: 1, fontFamily: F.bodyRegular, fontWeight: '400', fontSize: 13, lineHeight: 18, color: INK_2 },

  heroPhoneCol: { alignItems: 'center', justifyContent: 'center', position: 'relative' },
  phoneFrame: {
    width: 280,
    height: 572,
    borderRadius: 40,
    backgroundColor: INK,
    padding: 10,
    borderWidth: 1,
    borderColor: '#2A2E35',
    shadowColor: INK,
    shadowOffset: { width: 0, height: 24 },
    shadowOpacity: 0.18,
    shadowRadius: 40,
    elevation: 10,
  },
  phoneNotch: { width: 84, height: 16, borderRadius: 10, backgroundColor: '#000000', alignSelf: 'center', marginBottom: 6 },
  phoneScreenImg: { flex: 1, width: '100%', borderRadius: 30, backgroundColor: CANVAS },
  phonePlaceholder: { flex: 1, borderRadius: 24, backgroundColor: CANVAS },

  section: { paddingVertical: 56 },
  sectionIntro: { marginBottom: 28, maxWidth: 640, gap: 10 },
  sectionTitle: { fontFamily: F.heading, fontWeight: '700', fontSize: 28, lineHeight: 32, letterSpacing: -0.9, color: INK },
  sectionSub: { fontFamily: F.bodyRegular, fontWeight: '400', fontSize: 16, lineHeight: 24, color: INK_2 },

  moduleTable: { flexDirection: 'row', flexWrap: 'wrap', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: LINE, borderRadius: 18, overflow: 'hidden' },
  moduleCell: { padding: 20, gap: 8, borderColor: LINE },
  moduleHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  iconWell: { width: 36, height: 36, borderRadius: 10, backgroundColor: WELL, borderWidth: 1, borderColor: LINE, alignItems: 'center', justifyContent: 'center' },
  moduleTitle: { fontFamily: F.heading, fontWeight: '700', fontSize: 16, lineHeight: 22, letterSpacing: -0.3, color: INK },
  moduleCopy: { fontFamily: F.bodyRegular, fontWeight: '400', fontSize: 14, lineHeight: 20, color: INK_2 },

  playersSection: { paddingTop: 8, paddingBottom: 56 },
  playersGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  playerCard: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: LINE, borderRadius: 18, overflow: 'hidden', marginBottom: 0 },
  playerPhotoWrap: { width: '100%', aspectRatio: 0.75, backgroundColor: '#ECEEF2' },
  playerPhoto: { width: '100%', height: '100%' },
  playerMeta: { padding: 14, gap: 6, borderTopWidth: 1, borderTopColor: LINE },
  playerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  playerTitle: { fontFamily: F.heading, fontWeight: '700', fontSize: 16, lineHeight: 22, letterSpacing: -0.3, color: INK, flexShrink: 1 },
  playerTags: { fontFamily: F.monoMedium, fontSize: 12, lineHeight: 16, letterSpacing: 0.3, color: INK_3, ...tab },
  coverageRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16, marginTop: 24 },
  coverageList: { flexDirection: 'row', alignItems: 'center', gap: 14, flexWrap: 'wrap' },
  coverageItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  coverageText: { fontFamily: F.body, fontWeight: '600', fontSize: 14, color: INK },
  midCtaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  outlineCta: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: INK, backgroundColor: '#FFFFFF', paddingHorizontal: 18, height: 42, borderRadius: 999 },
  outlineCtaText: { fontFamily: F.bodyBold, fontWeight: '700', fontSize: 14, color: INK },
  ghostCta: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, height: 42, borderRadius: 999, backgroundColor: WELL, borderWidth: 1, borderColor: LINE },
  ghostCtaText: { fontFamily: F.body, fontWeight: '600', fontSize: 14, color: INK },

  gallerySection: { paddingVertical: 56, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderBottomWidth: 1, borderColor: LINE },
  shotsRow: { flexDirection: 'column', gap: 36 },
  shotsRowWide: { flexDirection: 'row', justifyContent: 'space-between', gap: 20 },
  shotCol: { alignItems: 'center', gap: 8 },
  phoneFrameSmall: { width: 240, height: 490, borderRadius: 34, backgroundColor: INK, padding: 9, borderWidth: 1, borderColor: '#2A2E35', marginBottom: 8 },
  phoneNotchSmall: { width: 72, height: 14, borderRadius: 8, backgroundColor: '#000000', alignSelf: 'center', marginBottom: 5 },
  phoneScreenImgSmall: { flex: 1, width: '100%', borderRadius: 26, backgroundColor: CANVAS },
  shotLabelRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  shotLabel: { fontFamily: F.heading, fontWeight: '700', fontSize: 16, letterSpacing: -0.3, color: INK },
  shotCaption: { fontFamily: F.bodyRegular, fontWeight: '400', fontSize: 14, lineHeight: 20, color: INK_2, textAlign: 'center', maxWidth: 260 },

  footer: { borderTopWidth: 1, borderTopColor: LINE, backgroundColor: '#FFFFFF', paddingVertical: 28 },
  footerInner: { alignItems: 'center', gap: 10 },
  footerRow: { flexDirection: 'row', justifyContent: 'space-between' },
  footerCopy: { fontFamily: F.bodyRegular, fontWeight: '400', fontSize: 13, lineHeight: 18, color: INK_3, textAlign: 'center', maxWidth: 520 },
});
