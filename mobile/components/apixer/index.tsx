import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextStyle, TouchableOpacity, View, ViewStyle } from 'react-native';
import { ArrowDownRight, ArrowUpRight, ChevronDown, Check } from 'lucide-react-native';
import { apixer, apixerCard, apixerFonts, apixerShadow, DeltaTone, PastelTone } from '../../theme/apixer';

const tabular: TextStyle = { fontVariant: ['tabular-nums'] };

/* ------------------------------------------------------------------ */
/* Card                                                                */
/* ------------------------------------------------------------------ */
export function ApixerCard({ style, children }: { style?: ViewStyle | ViewStyle[]; children: React.ReactNode }) {
  return <View style={[apixerCard, { padding: 16 }, style as any]}>{children}</View>;
}

/* ------------------------------------------------------------------ */
/* Delta pill                                                          */
/* ------------------------------------------------------------------ */
export function DeltaPill({ tone = 'neutral', label, arrow }: { tone?: DeltaTone; label: string; arrow?: 'up' | 'down' }) {
  const c = apixer.delta[tone];
  return (
    <View style={[styles.pill, { backgroundColor: c.bg }]}>
      {arrow === 'up' ? <ArrowUpRight size={12} color={c.fg} strokeWidth={2.4} /> : null}
      {arrow === 'down' ? <ArrowDownRight size={12} color={c.fg} strokeWidth={2.4} /> : null}
      <Text style={[styles.pillText, { color: c.fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Pastel icon badge                                                   */
/* ------------------------------------------------------------------ */
export function IconBadge({ tone, icon: Icon, size = 32 }: { tone: PastelTone; icon: React.ComponentType<any>; size?: number }) {
  const c = apixer.pastel[tone];
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2.6, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
      <Icon size={Math.round(size * 0.5)} color={c.fg} strokeWidth={2.2} />
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* KPI card + 2x2 grid                                                 */
/* ------------------------------------------------------------------ */
export interface KpiItem {
  key: string;
  label: string;
  value: string;
  icon: React.ComponentType<any>;
  tone: PastelTone;
  delta: { tone: DeltaTone; label: string; arrow?: 'up' | 'down' };
  caption?: string;
}

export function KpiCard({ item }: { item: KpiItem }) {
  return (
    <View style={[apixerCard, styles.kpi]}>
      <View style={styles.kpiTop}>
        <IconBadge tone={item.tone} icon={item.icon} />
        <View style={{ flexShrink: 1, marginLeft: 6 }}>
          <DeltaPill {...item.delta} />
        </View>
      </View>
      <Text style={styles.kpiLabel} numberOfLines={2}>
        {item.label}
      </Text>
      <Text style={[styles.kpiValue, tabular]} numberOfLines={1} adjustsFontSizeToFit>
        {item.value}
      </Text>
      {item.caption ? (
        <Text style={styles.kpiCaption} numberOfLines={1}>
          {item.caption}
        </Text>
      ) : null}
    </View>
  );
}

export function KpiGrid({ items }: { items: KpiItem[] }) {
  const rows: KpiItem[][] = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  return (
    <View style={{ gap: 12 }}>
      {rows.map((row, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 12 }}>
          {row.map((it) => (
            <View key={it.key} style={{ flex: 1, minWidth: 0 }}>
              <KpiCard item={it} />
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Section header with pill selector                                   */
/* ------------------------------------------------------------------ */
export function SectionHeader<T extends string>({
  title,
  subtitle,
  options,
  value,
  onChange,
}: {
  title: string;
  subtitle?: string;
  options?: { value: T; label: string }[];
  value?: T;
  onChange?: (v: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const current = options?.find((o) => o.value === value);
  return (
    <View style={[styles.sectionRow, { zIndex: 20 }]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {subtitle ? <Text style={styles.sectionSub}>{subtitle}</Text> : null}
      </View>
      {options && current ? (
        <View style={{ position: 'relative' }}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={'Time range: ' + current.label}
            style={[styles.selector, apixerShadow]}
            onPress={() => setOpen((o) => !o)}
            activeOpacity={0.8}
          >
            <Text style={styles.selectorText}>{current.label}</Text>
            <ChevronDown size={14} color={apixer.text} strokeWidth={2.4} />
          </TouchableOpacity>
          {open ? (
            <View style={[styles.menu, apixerCard]}>
              {options.map((o) => (
                <TouchableOpacity
                  key={o.value}
                  style={styles.menuItem}
                  onPress={() => {
                    setOpen(false);
                    onChange?.(o.value);
                  }}
                >
                  <Text style={[styles.menuText, o.value === value && { color: apixer.teal }]}>{o.label}</Text>
                  {o.value === value ? <Check size={14} color={apixer.teal} /> : null}
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Segmented toggle                                                    */
/* ------------------------------------------------------------------ */
export function SegmentedToggle<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View style={styles.segment}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.value)}
            style={[styles.segmentItem, active && [styles.segmentActive, apixerShadow]]}
          >
            <Text style={[styles.segmentText, active && { color: apixer.text }]} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Rounded teal pill bar chart                                         */
/* ------------------------------------------------------------------ */
export interface BarDatum {
  key: string;
  label: string;
  title: string;
  value: number;
  detail?: string;
}

const PLOT_H = 148;

function niceMax(v: number): number {
  if (v <= 4) return 4;
  const step = Math.pow(10, Math.floor(Math.log10(v)));
  const n = Math.ceil(v / step);
  const m = n <= 2 ? 2 : n <= 4 ? 4 : n <= 5 ? 5 : 10;
  return m * step;
}

export function PillBarChart({
  title,
  badge,
  data,
  unit,
  emptyText,
}: {
  title: string;
  badge?: { tone: DeltaTone; label: string; arrow?: 'up' | 'down' };
  data: BarDatum[];
  unit: (v: number) => string;
  emptyText?: string;
}) {
  const max = useMemo(() => niceMax(Math.max(0, ...data.map((d) => d.value))), [data]);
  const peak = useMemo(() => {
    let best = -1;
    let idx = -1;
    data.forEach((d, i) => {
      if (d.value > best) {
        best = d.value;
        idx = i;
      }
    });
    return best > 0 ? idx : -1;
  }, [data]);
  const [selected, setSelected] = useState<number>(peak);
  useEffect(() => setSelected(peak), [peak]);
  const total = data.reduce((s, d) => s + d.value, 0);
  const ticks = [max, max / 2, 0];

  return (
    <View style={[apixerCard, { padding: 16 }]}>
      <View style={styles.chartHeader}>
        <Text style={[styles.sectionTitle, { fontSize: 16, flex: 1 }]} numberOfLines={2}>
          {title}
        </Text>
        {badge ? <DeltaPill {...badge} /> : null}
      </View>

      <View style={{ flexDirection: 'row', marginTop: 44 }}>
        <View style={{ height: PLOT_H, justifyContent: 'space-between', marginRight: 8 }}>
          {ticks.map((t) => (
            <Text key={t} style={[styles.axis, tabular, { textAlign: 'right', minWidth: 18 }]}>
              {Number.isInteger(t) ? t : t.toFixed(1)}
            </Text>
          ))}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ height: PLOT_H, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
            {data.map((d, i) => {
              const h = d.value > 0 ? Math.max(14, (d.value / max) * PLOT_H) : 0;
              const isSel = i === selected;
              return (
                <Pressable
                  key={d.key}
                  accessibilityRole="button"
                  accessibilityLabel={d.title + ': ' + unit(d.value)}
                  onPress={() => setSelected(isSel ? -1 : i)}
                  style={{ flex: 1, alignItems: 'center', height: PLOT_H, justifyContent: 'flex-end', zIndex: isSel ? 5 : 1 }}
                >
                  <View style={styles.track}>
                    {h > 0 ? (
                      <View style={[styles.bar, { height: h, opacity: selected === -1 || isSel ? 1 : 0.55 }]}>
                        {isSel ? <View style={styles.dot} /> : null}
                      </View>
                    ) : null}
                  </View>
                  {isSel ? (
                    <View
                      pointerEvents="none"
                      style={[
                        styles.tooltip,
                        apixerCard,
                        { bottom: Math.max(h, 8) + 12 },
                        i < data.length / 4
                          ? { left: -4, marginLeft: 0 }
                          : i >= (data.length * 3) / 4
                            ? { left: undefined, right: -4, marginLeft: 0 }
                            : null,
                      ]}
                    >
                      <Text style={styles.tooltipTitle} numberOfLines={1}>
                        {d.title}
                      </Text>
                      <Text style={[styles.tooltipValue, tabular]} numberOfLines={1}>
                        {unit(d.value)}
                      </Text>
                      {d.detail ? (
                        <Text style={styles.tooltipDetail} numberOfLines={1}>
                          {d.detail}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
          <View style={styles.baseline} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
            {data.map((d) => (
              <Text key={d.key} style={[styles.axis, { flex: 1, textAlign: 'center' }]} numberOfLines={1}>
                {d.label}
              </Text>
            ))}
          </View>
        </View>
      </View>
      {total === 0 && emptyText ? <Text style={[styles.sectionSub, { marginTop: 10 }]}>{emptyText}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    alignSelf: 'flex-start',
  },
  pillText: { fontFamily: apixerFonts.bodyBold, fontSize: 12, fontWeight: '700', lineHeight: 16 },
  kpi: { padding: 14, minHeight: 132 },
  kpiTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 14 },
  kpiLabel: { fontFamily: apixerFonts.body, fontSize: 12, lineHeight: 16, color: apixer.textSecondary, fontWeight: '600' },
  kpiValue: { fontFamily: apixerFonts.heading, fontSize: 24, lineHeight: 30, color: apixer.text, fontWeight: '700', letterSpacing: -0.6, marginTop: 4 },
  kpiCaption: { fontFamily: apixerFonts.body, fontSize: 12, lineHeight: 16, color: apixer.textMuted, marginTop: 2 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12 },
  sectionTitle: { fontFamily: apixerFonts.heading, fontSize: 18, lineHeight: 24, color: apixer.text, fontWeight: '700', letterSpacing: -0.4 },
  sectionSub: { fontFamily: apixerFonts.body, fontSize: 12, lineHeight: 16, color: apixer.textSecondary },
  selector: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    paddingHorizontal: 14,
    height: 36,
    borderWidth: 1,
    borderColor: apixer.hairline,
  },
  selectorText: { fontFamily: apixerFonts.bodyBold, fontSize: 13, color: apixer.text, fontWeight: '700' },
  menu: { position: 'absolute', top: 42, right: 0, minWidth: 150, paddingVertical: 6, borderRadius: 16, zIndex: 50 },
  menuItem: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 9 },
  menuText: { fontFamily: apixerFonts.body, fontSize: 13, color: apixer.text, fontWeight: '600' },
  segment: { flexDirection: 'row', backgroundColor: '#ECEEF1', borderRadius: 999, padding: 4, gap: 4 },
  segmentItem: { flex: 1, alignItems: 'center', justifyContent: 'center', height: 36, borderRadius: 999, paddingHorizontal: 8 },
  segmentActive: { backgroundColor: '#FFFFFF' },
  segmentText: { fontFamily: apixerFonts.bodyBold, fontSize: 13, color: apixer.textSecondary, fontWeight: '700' },
  chartHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  axis: { fontFamily: apixerFonts.body, fontSize: 12, lineHeight: 16, color: apixer.textMuted },
  track: {
    width: 22,
    height: PLOT_H,
    borderRadius: 999,
    backgroundColor: apixer.track,
    justifyContent: 'flex-end',
    overflow: 'visible',
  },
  bar: { width: 22, borderRadius: 999, backgroundColor: apixer.teal, alignItems: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#FFFFFF', borderWidth: 2, borderColor: apixer.teal, marginTop: 5 },
  baseline: { borderBottomWidth: 1, borderStyle: 'dashed', borderColor: '#D9DDE3', marginTop: 2 },
  tooltip: { position: 'absolute', width: 156, left: '50%', marginLeft: -78, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 14 },
  tooltipTitle: { fontFamily: apixerFonts.body, fontSize: 12, lineHeight: 16, color: apixer.textSecondary, fontWeight: '600' },
  tooltipValue: { fontFamily: apixerFonts.heading, fontSize: 16, lineHeight: 20, color: apixer.text, fontWeight: '700' },
  tooltipDetail: { fontFamily: apixerFonts.body, fontSize: 12, lineHeight: 16, color: apixer.textMuted },
});
