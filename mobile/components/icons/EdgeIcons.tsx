import React from 'react';
import { StyleProp, ViewStyle } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

/**
 * EdgePoint monochrome icon system.
 *
 * One bespoke stroke language for the whole product (app + landing page):
 *  - 24 x 24 grid, live area 3..21
 *  - 1.75px stroke (2px for emphasis / active states only)
 *  - square caps + mitred joins: sharp, architectural terminals
 *  - no fills, no colour of their own: icons inherit ink (#0B0D10 on light, #FFFFFF on dark)
 *  - dots are drawn as 1px squares so they read as pixels, not soft circles
 *
 * Exported names mirror the old lucide names so call sites stay readable,
 * but every glyph below is drawn for EdgePoint. No third-party icon set is used.
 */

export interface EdgeIconProps {
  size?: number;
  color?: string;
  /** Only two weights exist: 1.75 (default) and 2 (emphasis, when >= 2 is passed). */
  strokeWidth?: number;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

type Shape = string | { c: [number, number, number] };

export const EDGE_ICON_INK = '#0B0D10';
export const EDGE_ICON_STROKE = 1.75;

/** A 1px square "pixel" dot centred on x,y. Stroked, it renders as a crisp ~2.75px square. */
const dot = (x: number, y: number) => 'M' + (x - 0.5) + ' ' + (y - 0.5) + 'h1v1h-1z';
const ring = (r = 9, cx = 12, cy = 12): Shape => ({ c: [cx, cy, r] });

function make(name: string, shapes: Shape[]) {
  function EdgeIcon({ size = 20, color = EDGE_ICON_INK, strokeWidth, style, accessibilityLabel }: EdgeIconProps) {
    const sw = strokeWidth !== undefined && strokeWidth >= 2 ? 2 : EDGE_ICON_STROKE;
    return (
      <Svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth={sw}
        strokeLinecap="square"
        strokeLinejoin="miter"
        style={style as any}
        accessibilityLabel={accessibilityLabel}
      >
        {shapes.map((s, i) =>
          typeof s === 'string' ? (
            <Path key={i} d={s} />
          ) : (
            <Circle key={i} cx={s.c[0]} cy={s.c[1]} r={s.c[2]} />
          ),
        )}
      </Svg>
    );
  }
  EdgeIcon.displayName = 'EdgeIcon.' + name;
  return EdgeIcon;
}

export type EdgeIconComponent = ReturnType<typeof make>;

/* ---------------- Sports ---------------- */
export const Basketball = make('Basketball', [
  ring(),
  'M3 12h18',
  'M12 3v18',
  'M5.6 5.6c2.4 3.6 2.4 9.2 0 12.8',
  'M18.4 5.6c-2.4 3.6-2.4 9.2 0 12.8',
]);
export const Football = make('Football', [
  ring(),
  'M12 8.5l3.3 2.4-1.3 3.9h-4l-1.3-3.9z',
  'M12 8.5V3.5',
  'M15.3 10.9l4.6-1.5',
  'M14 14.8l2.8 3.9',
  'M10 14.8l-2.8 3.9',
  'M8.7 10.9l-4.6-1.5',
]);
export const Hockey = make('Hockey', ['M8 3l5.2 12.5H20V19h-8.8L5 4.2', 'M3 17h5v3H3z']);
export const AmericanFootball = make('AmericanFootball', [
  'M4.5 19.5c-1.5-6 3-13.5 15-15 1.5 6-3 13.5-15 15z',
  'M9 15l6-6',
  'M10 12l2 2',
  'M12 10l2 2',
]);
export const Tennis = make('Tennis', [
  'M10 3.5l5 1.5 2 4.5-2 4.5-5 1.5-4-3.5v-5z',
  'M9.5 9l3.5 3.5',
  'M13 8l-4 4',
  'M13.5 14.2L18 19.5',
  'M16.8 18.4l2.2-1.9',
]);
export const AllSlates = make('AllSlates', ['M4 8h16v12H4z', 'M6.5 5h11', 'M9 2.5h6', 'M4 14h16']);

/* ---------------- Navigation ---------------- */
export const LayoutDashboard = make('Dashboard', ['M4 4h7v9H4z', 'M13 4h7v5h-7z', 'M13 11h7v9h-7z', 'M4 15h7v5H4z']);
export const CalendarDays = make('CalendarDays', [
  'M4 5.5h16V20H4z',
  'M4 9.5h16',
  'M8 3v4',
  'M16 3v4',
  dot(8, 13.5),
  dot(12, 13.5),
  dot(16, 13.5),
  dot(8, 16.75),
  dot(12, 16.75),
]);
export const Calendar = make('Calendar', ['M4 5.5h16V20H4z', 'M4 9.5h16', 'M8 3v4', 'M16 3v4']);
export const LineChart = make('Analysis', ['M3.5 3.5v17h17', 'M7.5 15l3.5-4.5 3.5 3L20 6.5']);
export const MoreHorizontal = make('More', ['M4 11h2v2H4z', 'M11 11h2v2h-2z', 'M18 11h2v2h-2z']);
/** Odds Matrix: books x markets table with a header column. */
export const OddsMatrix = make('OddsMatrix', ['M3.5 5h17v14h-17z', 'M3.5 9.5h17', 'M3.5 14.25h17', 'M9 5v14']);
export const Grid = make('Grid', ['M4 4h7v7H4z', 'M13 4h7v7h-7z', 'M4 13h7v7H4z', 'M13 13h7v7h-7z']);

/* ---------------- KPI / data ---------------- */
export const Activity = make('Activity', ['M3 12h4l2.5-6.5 5 13L17 12h4']);
export const Target = make('Target', [ring(9), ring(5), dot(12, 12)]);
export const Layers = make('Layers', ['M12 3.5 21 8.5l-9 5-9-5z', 'M3 13l9 5 9-5']);
export const Layers3 = make('Layers3', ['M12 2.5 21 7.5l-9 5-9-5z', 'M3 12l9 5 9-5', 'M3 16.5l9 5 9-5']);
export const BarChart3 = make('BarChart3', ['M3.5 20.5h17', 'M7 16.5v-5', 'M12 16.5v-10', 'M17 16.5v-7']);
export const BarChart2 = make('BarChart2', ['M6 20V12', 'M12 20V4.5', 'M18 20v-10']);
export const TrendingUp = make('TrendingUp', ['M3 17l6-6 4 4 8-8', 'M15 7h6v6']);
export const TrendingDown = make('TrendingDown', ['M3 7l6 6 4-4 8 8', 'M15 17h6v-6']);
export const ScanSearch = make('ScanSearch', [
  'M3 8V3h5',
  'M16 3h5v5',
  'M21 16v5h-5',
  'M8 21H3v-5',
  ring(3.5, 11.5, 11.5),
  'M14.5 14.5l2.5 2.5',
]);
export const Calculator = make('Calculator', [
  'M5 2.5h14v19H5z',
  'M8 6h8v3.5H8z',
  dot(8.75, 13.25),
  dot(12, 13.25),
  dot(15.25, 13.25),
  dot(8.75, 17.25),
  dot(12, 17.25),
  dot(15.25, 17.25),
]);

/* ---------------- Signals & badges ---------------- */
/** Pace */
export const Zap = make('Bolt', ['M13.5 3 5.5 13.5h6l-1 7.5 8-10.5h-6l1-7.5z']);
export const Bolt = Zap;
/** Edge spark: a four-point star with a pixel offset. */
export const Sparkles = make('Spark', [
  'M11 4l1.6 6.4L19 12l-6.4 1.6L11 20l-1.6-6.4L3 12l6.4-1.6z',
  'M19 3v4',
  'M17 5h4',
]);
export const Spark = Sparkles;
/** Defense */
export const ShieldCheck = make('ShieldCheck', [
  'M12 3l7.5 2.5V12c0 4.4-3.1 7.6-7.5 9-4.4-1.4-7.5-4.6-7.5-9V5.5z',
  'M8.75 12l2.25 2.25 4.25-4.25',
]);
export const Shield = make('Shield', ['M12 3l7.5 2.5V12c0 4.4-3.1 7.6-7.5 9-4.4-1.4-7.5-4.6-7.5-9V5.5z']);
export const Flame = make('Flame', ['M12 3l5.5 8v4.5a5.5 5.5 0 0 1-11 0V11l3-3.5 2 3.5z']);
export const Radio = make('Live', [
  ring(1.75),
  'M8.5 8.5a5 5 0 0 0 0 7',
  'M15.5 8.5a5 5 0 0 1 0 7',
  'M5.5 5.5a9.2 9.2 0 0 0 0 13',
  'M18.5 5.5a9.2 9.2 0 0 1 0 13',
]);
export const Crown = make('Crown', ['M3.5 7.5 8 12l4-7 4 7 4.5-4.5L19 18H5z', 'M5 21h14']);
export const Bookmark = make('Watchlist', ['M6 3h12v18l-6-4.5L6 21z']);
export const Watchlist = Bookmark;
export const Bell = make('Bell', ['M5 17.5h14l-1.5-2V10a5.5 5.5 0 0 0-11 0v5.5z', 'M10 20.5h4']);
export const Lock = make('Lock', ['M5 11h14v10H5z', 'M8 11V7.5a4 4 0 0 1 8 0V11', 'M12 15v2']);
export const Filter = make('Filter', ['M3.5 5h17l-6.5 8v6l-4 2v-8z']);
export const Clock = make('Clock', [ring(), 'M12 7v5l3.5 2']);
export const Ban = make('Ban', [ring(), 'M5.6 5.6l12.8 12.8']);

/* ---------------- Status ---------------- */
export const Check = make('Check', ['M4.5 12.5l4.5 4.5L19.5 6.5']);
export const CheckCircle2 = make('CheckCircle', [ring(), 'M8 12.25l2.75 2.75L16.25 9.5']);
export const X = make('X', ['M6 6l12 12', 'M18 6L6 18']);
export const XCircle = make('XCircle', [ring(), 'M9 9l6 6', 'M15 9l-6 6']);
export const AlertCircle = make('AlertCircle', [ring(), 'M12 7.5v5.5', dot(12, 16.5)]);
export const AlertTriangle = make('AlertTriangle', ['M12 3.5 21 19.5H3z', 'M12 10v4.5', dot(12, 17)]);
export const Info = make('Info', [ring(), 'M12 11v5.5', dot(12, 7.75)]);
export const HelpCircle = make('HelpCircle', [
  ring(),
  'M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7',
  dot(12, 17),
]);

/* ---------------- Direction ---------------- */
export const ChevronRight = make('ChevronRight', ['M9.5 5.5 16 12l-6.5 6.5']);
export const ChevronDown = make('ChevronDown', ['M5.5 9.5 12 16l6.5-6.5']);
export const ChevronUp = make('ChevronUp', ['M5.5 14.5 12 8l6.5 6.5']);
export const ArrowLeft = make('ArrowLeft', ['M19 12H5', 'M11 6l-6 6 6 6']);
export const ArrowRight = make('ArrowRight', ['M5 12h14', 'M13 6l6 6-6 6']);
export const ArrowUpRight = make('ArrowUpRight', ['M7 17 17 7', 'M8 7h9v9']);
export const ArrowDownRight = make('ArrowDownRight', ['M7 7l10 10', 'M17 8v9H8']);
export const RefreshCw = make('Refresh', [
  'M20 11a8 8 0 0 0-14.3-4.5L4 8.5',
  'M4 4v4.5h4.5',
  'M4 13a8 8 0 0 0 14.3 4.5L20 15.5',
  'M20 20v-4.5h-4.5',
]);

/* ---------------- Actions & objects ---------------- */
export const Plus = make('Plus', ['M12 5v14', 'M5 12h14']);
export const Download = make('Download', ['M12 3.5V15', 'M7 10.5l5 5 5-5', 'M4.5 20.5h15']);
export const Share = make('Share', ['M12 3v12', 'M7.5 7.5 12 3l4.5 4.5', 'M5 12v9h14v-9']);
export const Share2 = make('Share2', [
  ring(2.5, 18, 5),
  ring(2.5, 6, 12),
  ring(2.5, 18, 19),
  'M8.2 10.8l7.6-4.6',
  'M8.2 13.2l7.6 4.6',
]);
export const Send = make('Send', ['M21 3 10.5 13.5', 'M21 3l-6.5 18-4-7.5L3 9.5z']);
export const Trash2 = make('Trash', [
  'M4 6.5h16',
  'M9 6.5v-3h6v3',
  'M6 6.5l1 14h10l1-14',
  'M10 10.5v6',
  'M14 10.5v6',
]);
export const PenSquare = make('Compose', ['M11 4H4v16h16v-7', 'M18 3l3 3-9 9H9v-3z']);
export const MessageSquare = make('Message', ['M4 4h16v12H9l-5 4z']);
export const CreditCard = make('CreditCard', ['M3 5.5h18v13H3z', 'M3 10h18', 'M7 15h4']);
export const Smartphone = make('Smartphone', ['M7 2.5h10v19H7z', 'M11 18.5h2']);
export const Mail = make('Mail', ['M3 5h18v14H3z', 'M3 5l9 7.5L21 5']);
export const MapPin = make('MapPin', ['M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z', ring(2.5, 12, 9.5)]);
export const Palette = make('Palette', [
  'M12 3a9 9 0 0 0 0 18c1 0 1.7-.8 1.7-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.8-1.7 1.7-1.7h2.1a4.5 4.5 0 0 0 4.5-4.5C21 6.6 17 3 12 3z',
  dot(7.5, 12),
  dot(9.5, 7.5),
  dot(14.5, 7.5),
]);
export const User = make('User', [ring(4, 12, 8), 'M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8']);
export const UserRound = User;
export const Profile = User;
export const Users = make('Users', [
  ring(3.25, 9, 8),
  'M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6',
  'M15.5 4.8a3.25 3.25 0 0 1 0 6.4',
  'M17.5 14.3c2 .8 3.5 2.9 3.5 5.7',
]);

/* ---------------- Helpers ---------------- */
export type SportKey = 'basketball' | 'football' | 'soccer' | 'hockey' | 'americanfootball' | 'all';

export function sportIcon(sport?: string | null): EdgeIconComponent {
  const s = (sport || '').toLowerCase();
  if (s.includes('basket') || s === 'nba' || s === 'ncaab' || s === 'cba') return Basketball;
  if (s.includes('hockey') || s === 'nhl') return Hockey;
  if (s.includes('american') || s === 'nfl' || s === 'ncaaf') return AmericanFootball;
  if (s.includes('soccer') || s.includes('football') || s === 'epl') return Football;
  return AllSlates;
}

export function SportIcon({ sport, ...rest }: EdgeIconProps & { sport?: string | null }) {
  const Icon = sportIcon(sport);
  return <Icon {...rest} />;
}
