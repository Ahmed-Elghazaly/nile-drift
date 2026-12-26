import { EPOCH_MS } from './constants.ts';

const DAY_MS = 86_400_000;

/** Whole days since 1993-01-01 for an ISO date (YYYY-MM-DD), read as UTC. */
export function dayIndex(iso: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) throw new Error(`Not a date: ${iso}`);
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(ms);
  if (d.getUTCMonth() !== Number(m[2]) - 1 || d.getUTCDate() !== Number(m[3]))
    throw new Error(`Not a date: ${iso}`);
  return Math.round((ms - EPOCH_MS) / DAY_MS);
}

/** ISO date (YYYY-MM-DD) of a day index. Fractional days are floored. */
export function isoDate(day: number): string {
  return new Date(EPOCH_MS + Math.floor(day) * DAY_MS).toISOString().slice(0, 10);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Short readable date such as "3 Mar 2017" for a day index. */
export function niceDate(day: number): string {
  const d = new Date(EPOCH_MS + Math.floor(day) * DAY_MS);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()] ?? ''} ${d.getUTCFullYear()}`;
}

/** Day index of 1 January of a year. */
export function yearStart(year: number): number {
  return Math.round((Date.UTC(year, 0, 1) - EPOCH_MS) / DAY_MS);
}

/** Calendar year that holds a day index. */
export function yearOf(day: number): number {
  return new Date(EPOCH_MS + Math.floor(day) * DAY_MS).getUTCFullYear();
}
