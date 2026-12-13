import React from 'react';
import {
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  Activity,
  ArrowRight,
  BarChart3,
  CalendarDays,
  Grid,
  Radio,
  ShieldCheck,
  Sparkles,
} from 'lucide-react-native';
import { InstallApp } from '../components/InstallApp';
import { Text } from '../components/ui';

const FEATURES = [
  {
    icon: CalendarDays,
    title: 'Today board',
    copy: 'Every live and upcoming fixture on one clean board, filtered by league with model edge badges.',
  },
  {
    icon: Grid,
    title: 'Multi-book Odds Matrix',
    copy: 'Compare moneyline, spread, and totals side by side against no-vig fair prices.',
  },
  {
    icon: Radio,
    title: 'Live ticker',
    copy: 'Follow in-play scores and game clocks across active fixtures in a single horizontal strip.',
  },
  {
    icon: Sparkles,
    title: 'Sharp Action Alert',
    copy: 'Highlights the widest price discrepancy on the current slate so you can inspect the numbers fast.',
  },
  {
    icon: BarChart3,
    title: 'Track Record',
    copy: 'Timestamped pick log with W–L results, closing-line beat rate, and flat 1-unit return.',
  },
];

const SCREENSHOTS = [
  {
    src: '/landing/home.png',
    label: 'Home — Pick of the Day',
    caption: 'Best analysis pick, featured matches, and today’s slate.',
  },
  {
    src: '/landing/matches.png',
    label: 'Today Board & Live Ticker',
    caption: 'Live scores, Sharp Action Alert, and multi-book prices.',
  },
  {
    src: '/landing/record.png',
    label: 'Verified Track Record',
    caption: 'Timestamped picks graded from final scores.',
  },
];

export default function LandingPage() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 900;
  const isTablet = width >= 640;

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={styles.pageContent}
      showsVerticalScrollIndicator={false}
    >
      {/* Top Navbar */}
      <View style={styles.navWrap}>
        <View style={[styles.container, styles.navBar]}>
          <View style={styles.brandRow}>
            <View style={styles.brandMark}>
              <Activity size={16} color="#FFFFFF" />
            </View>
            <Text variant="headline" style={styles.brandText}>
              EDGEPOINT<Text variant="headline" style={styles.brandPlus}>+</Text>
            </Text>
          </View>

          <View style={styles.navActions}>
            {isTablet ? (
              <TouchableOpacity
                onPress={() => router.push('/app/(tabs)/record')}
                activeOpacity={0.7}
                style={styles.navLinkBtn}
              >
                <Text variant="title" style={styles.navLinkText}>
                  Track Record
                </Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              onPress={() => router.push('/app')}
              activeOpacity={0.85}
              style={styles.navCta}
            >
              <Text variant="title" style={styles.navCtaText}>
                Open today's board
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* Hero Section */}
      <View style={styles.heroSection}>
        <View style={[styles.container, isDesktop ? styles.heroGrid : styles.heroStack]}>
          <View style={[styles.heroCopyCol, isDesktop && { maxWidth: 560 }]}>
            <View style={styles.eyebrowPill}>
              <View style={styles.eyebrowDot} />
              <Text variant="label" style={styles.eyebrowText}>
                SPORTS ANALYSIS & ODDS COMPARISON
              </Text>
            </View>

            <Text
              variant="display"
              style={[
                styles.heroTitle,
                isDesktop ? { fontSize: 44, lineHeight: 50 } : { fontSize: 32, lineHeight: 38 },
              ]}
            >
              Every book, one board. See where the odds differ.
            </Text>

            <Text variant="body" style={styles.heroSubline}>
              Odds comparison and analysis, built for clarity. Stop checking books one by one. Compare them side by side.
            </Text>

            <View style={[styles.ctaGroup, isTablet && styles.ctaGroupRow]}>
              <TouchableOpacity
                style={styles.primaryCta}
                onPress={() => router.push('/app')}
                activeOpacity={0.85}
              >
                <Text variant="title" style={styles.primaryCtaText}>
                  Open today's board
                </Text>
                <ArrowRight size={17} color="#FFFFFF" />
              </TouchableOpacity>

              <InstallApp variant="button" />
            </View>

            <View style={styles.trustNoteRow}>
              <ShieldCheck size={15} color="#3A8E8C" />
              <Text variant="bodySm" tone="secondary" style={{ flex: 1 }}>
                Analysis and odds comparison only — no staking on EdgePoint.
              </Text>
            </View>
          </View>

          {/* Hero Phone Frame */}
          <View style={styles.heroPhoneCol}>
            <View style={styles.phoneFrame}>
              <View style={styles.phoneNotch} />
              {Platform.OS === 'web' ? (
                <Image
                  source={{ uri: '/landing/home.png' }}
                  style={styles.phoneScreenImg}
                  resizeMode="cover"
                  accessibilityLabel="EdgePoint Home Screen"
                />
              ) : (
                <View style={styles.phonePlaceholder} />
              )}
            </View>
          </View>
        </View>
      </View>

      {/* Feature Grid Section */}
      <View style={styles.section}>
        <View style={styles.container}>
          <View style={styles.sectionIntro}>
            <Text variant="label" style={styles.sectionKicker}>
              WHAT IS IN THE BOARD
            </Text>
            <Text variant="headline" style={styles.sectionTitle}>
              See the full odds picture before you decide.
            </Text>
            <Text variant="body" tone="secondary" style={styles.sectionSub}>
              Every module in EdgePoint is built to surface price differences and model probabilities without clutter.
            </Text>
          </View>

          <View style={[styles.featureGrid, isTablet && styles.featureGridWide]}>
            {FEATURES.map((item) => {
              const Icon = item.icon;
              return (
                <View
                  key={item.title}
                  style={[
                    styles.featureCard,
                    isDesktop
                      ? { width: '31.5%' }
                      : isTablet
                        ? { width: '48.5%' }
                        : { width: '100%' },
                  ]}
                >
                  <View style={styles.featureIconWrap}>
                    <Icon size={18} color="#3A8E8C" />
                  </View>
                  <Text variant="headlineSm" style={styles.featureTitle}>
                    {item.title}
                  </Text>
                  <Text variant="bodySm" tone="secondary" style={styles.featureCopy}>
                    {item.copy}
                  </Text>
                </View>
              );
            })}
          </View>

          <View style={styles.midCtaRow}>
            <TouchableOpacity
              style={styles.outlineCta}
              onPress={() => router.push('/app/(tabs)/matches')}
              activeOpacity={0.8}
            >
              <Text variant="title" style={styles.outlineCtaText}>
                Compare odds now
              </Text>
              <ArrowRight size={15} color="#3A8E8C" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.ghostCta}
              onPress={() => router.push('/app/(tabs)/record')}
              activeOpacity={0.8}
            >
              <Text variant="title" style={styles.ghostCtaText}>
                See the track record
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* Real App Screenshots Gallery */}
      <View style={styles.gallerySection}>
        <View style={styles.container}>
          <View style={styles.sectionIntro}>
            <Text variant="label" style={styles.sectionKicker}>
              INSIDE THE APP
            </Text>
            <Text variant="headline" style={styles.sectionTitle}>
              Built for mobile speed, readable on desktop.
            </Text>
          </View>

          <View style={[styles.shotsRow, isDesktop && styles.shotsRowWide]}>
            {SCREENSHOTS.map((shot) => (
              <View
                key={shot.src}
                style={[styles.shotCol, isDesktop ? { width: '31%' } : { width: '100%' }]}
              >
                <View style={styles.phoneFrameSmall}>
                  <View style={styles.phoneNotchSmall} />
                  {Platform.OS === 'web' ? (
                    <Image
                      source={{ uri: shot.src }}
                      style={styles.phoneScreenImgSmall}
                      resizeMode="cover"
                      accessibilityLabel={shot.label}
                    />
                  ) : (
                    <View style={styles.phonePlaceholder} />
                  )}
                </View>
                <Text variant="title" style={styles.shotLabel}>
                  {shot.label}
                </Text>
                <Text variant="bodySm" tone="secondary" style={styles.shotCaption}>
                  {shot.caption}
                </Text>
              </View>
            ))}
          </View>
        </View>
      </View>

      {/* Install PWA Section */}
      <View style={styles.section}>
        <View style={[styles.container, { maxWidth: 680 }]}>
          <InstallApp variant="card" />
        </View>
      </View>

      {/* Compliance Footer */}
      <View style={styles.footer}>
        <View style={styles.container}>
          <View style={styles.footerInner}>
            <Text variant="title" style={styles.footerBrand}>
              EDGEPOINT<Text variant="title" style={{ color: '#3A8E8C' }}>+</Text>
            </Text>
            <Text variant="bodySm" tone="secondary" style={styles.footerCopy}>
              EdgePoint is an analysis and odds-comparison tool. No staking on EdgePoint. 18+. Please gamble responsibly.
            </Text>
          </View>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: '#F5F6F8',
  },
  pageContent: {
    flexGrow: 1,
  },
  container: {
    width: '100%',
    maxWidth: 1120,
    alignSelf: 'center',
    paddingHorizontal: 20,
  },
  navWrap: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#ECEEF1',
  },
  navBar: {
    height: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandMark: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: '#3A8E8C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandText: {
    color: '#111315',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  brandPlus: {
    color: '#3A8E8C',
    fontWeight: '900',
  },
  navActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  navLinkBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  navLinkText: {
    color: '#475569',
    fontSize: 14,
  },
  navCta: {
    backgroundColor: '#3A8E8C',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
  },
  navCtaText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  heroSection: {
    paddingVertical: 40,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#ECEEF1',
  },
  heroGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 40,
  },
  heroStack: {
    flexDirection: 'column',
    gap: 32,
  },
  heroCopyCol: {
    flex: 1,
    gap: 16,
  },
  eyebrowPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 9999,
    backgroundColor: 'rgba(58, 142, 140, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(58, 142, 140, 0.25)',
  },
  eyebrowDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#3A8E8C',
  },
  eyebrowText: {
    color: '#3A8E8C',
    fontSize: 12,
    letterSpacing: 0.7,
  },
  heroTitle: {
    color: '#111315',
    letterSpacing: -0.9,
  },
  heroSubline: {
    color: '#475569',
    fontSize: 16,
    lineHeight: 24,
  },
  ctaGroup: {
    gap: 12,
    marginTop: 6,
  },
  ctaGroupRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
  },
  primaryCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#3A8E8C',
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderRadius: 12,
  },
  primaryCtaText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  trustNoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  heroPhoneCol: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  phoneFrame: {
    width: 270,
    height: 550,
    borderRadius: 34,
    backgroundColor: '#111315',
    padding: 10,
    borderWidth: 2,
    borderColor: '#334155',
    shadowColor: '#111315',
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.16,
    shadowRadius: 32,
    elevation: 10,
  },
  phoneNotch: {
    width: 84,
    height: 16,
    borderRadius: 10,
    backgroundColor: '#111315',
    alignSelf: 'center',
    marginBottom: 6,
  },
  phoneScreenImg: {
    flex: 1,
    width: '100%',
    borderRadius: 24,
    backgroundColor: '#F5F6F8',
  },
  phonePlaceholder: {
    flex: 1,
    borderRadius: 24,
    backgroundColor: '#F5F6F8',
  },
  section: {
    paddingVertical: 44,
  },
  sectionIntro: {
    marginBottom: 28,
    maxWidth: 640,
    gap: 6,
  },
  sectionKicker: {
    color: '#3A8E8C',
    fontSize: 12,
    letterSpacing: 0.8,
  },
  sectionTitle: {
    color: '#111315',
    fontSize: 26,
    lineHeight: 32,
  },
  sectionSub: {
    fontSize: 15,
    lineHeight: 22,
  },
  featureGrid: {
    flexDirection: 'column',
    gap: 14,
  },
  featureGridWide: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
    gap: 16,
  },
  featureCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#ECEEF1',
    borderRadius: 16,
    padding: 18,
    gap: 8,
  },
  featureIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: 'rgba(58, 142, 140, 0.10)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  featureTitle: {
    color: '#111315',
    fontSize: 16,
  },
  featureCopy: {
    lineHeight: 19,
  },
  midCtaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 24,
  },
  outlineCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: '#3A8E8C',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 10,
  },
  outlineCtaText: {
    color: '#3A8E8C',
    fontSize: 14,
    fontWeight: '700',
  },
  ghostCta: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: '#ECEEF1',
  },
  ghostCtaText: {
    color: '#111315',
    fontSize: 14,
    fontWeight: '600',
  },
  gallerySection: {
    paddingVertical: 44,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#ECEEF1',
  },
  shotsRow: {
    flexDirection: 'column',
    gap: 28,
  },
  shotsRowWide: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 20,
  },
  shotCol: {
    alignItems: 'center',
    gap: 8,
  },
  phoneFrameSmall: {
    width: 240,
    height: 490,
    borderRadius: 30,
    backgroundColor: '#111315',
    padding: 9,
    borderWidth: 2,
    borderColor: '#334155',
    marginBottom: 6,
  },
  phoneNotchSmall: {
    width: 72,
    height: 14,
    borderRadius: 8,
    backgroundColor: '#111315',
    alignSelf: 'center',
    marginBottom: 5,
  },
  phoneScreenImgSmall: {
    flex: 1,
    width: '100%',
    borderRadius: 22,
    backgroundColor: '#F5F6F8',
  },
  shotLabel: {
    color: '#111315',
    textAlign: 'center',
    fontSize: 15,
  },
  shotCaption: {
    textAlign: 'center',
    maxWidth: 260,
  },
  footer: {
    borderTopWidth: 1,
    borderTopColor: '#ECEEF1',
    backgroundColor: '#FFFFFF',
    paddingVertical: 28,
  },
  footerInner: {
    alignItems: 'center',
    gap: 8,
  },
  footerBrand: {
    color: '#111315',
    fontSize: 15,
    fontWeight: '800',
  },
  footerCopy: {
    textAlign: 'center',
    maxWidth: 560,
    lineHeight: 18,
  },
});
