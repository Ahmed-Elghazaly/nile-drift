import climatology from '../../docs/climatology.json';
import { EPOCH_MS } from '../core/constants.ts';

interface Month {
  n: number;
  beached: number;
  within7: number;
  median_days: number | null;
  countries: Record<string, number>;
}

interface Climatology {
  settings: { n_starts: number; bottles_per_start: number };
  mouths: Record<string, { by_month: Record<string, Month> }>;
}

const C = climatology as unknown as Climatology;
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/**
 * One line on what usually happens to glass bottles thrown from this mouth in this
 * month, from the 1993-2021 study in docs/CLIMATOLOGY.md.
 */
export function seasonNote(mouth: string, startDay: number): string | null {
  const month = new Date(EPOCH_MS + Math.floor(startDay) * 86_400_000).getUTCMonth() + 1;
  const m = C.mouths[mouth]?.by_month[String(month)];
  if (!m) return null;
  const top = Object.entries(m.countries).sort((a, b) => b[1] - a[1])[0];
  const years = Math.round(m.n / C.settings.bottles_per_start);
  const pct = (x: number): string => `${Math.round(x * 100)}%`;
  return (
    `In a typical ${MONTHS[month - 1] ?? ''} (${years} years, 1993 to 2021), ${pct(m.within7)} of glass bottles thrown here ` +
    `washed up within a week` +
    (top ? `, and ${pct(top[1])} ended up in ${top[0]} within 90 days.` : '.')
  );
}
