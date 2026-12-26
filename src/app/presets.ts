import accuracy from '../../docs/accuracy.json';
import { GLASS_BOTTLE, PLASTIC_BOTTLE } from '../core/windage.ts';

export interface Place {
  id: string;
  label: string;
  lon: number;
  lat: number;
  note: string;
}

/**
 * Release points about 11 km out from the two Nile mouths, as if thrown from a boat
 * (both checked to be at sea in tests/land.test.ts). Closer in, onshore winter winds
 * put most bottles straight back on the delta's beaches.
 */
export const PLACES: Place[] = [
  {
    id: 'rosetta',
    label: 'Rosetta mouth',
    lon: 30.366,
    lat: 31.6,
    note: 'about 11 km off the western Nile mouth',
  },
  {
    id: 'damietta',
    label: 'Damietta mouth',
    lon: 31.845,
    lat: 31.63,
    note: 'about 11 km off the eastern Nile mouth',
  },
];

export interface BottleKind {
  id: string;
  label: string;
  windFactor: { min: number; max: number };
  stokes: number;
  /** One line shown under the choice. */
  note: string;
  measured: boolean;
}

interface AccuracyFile {
  chosen: { wind: number; stokes: number; flight_sigma_m_per_s: number; flight_T_days: number };
}

const fitted = (accuracy as unknown as AccuracyFile).chosen;

/** Random-flight spread matched to real buoys (docs/ACCURACY.md). */
export const FITTED_FLIGHT = { sigma: fitted.flight_sigma_m_per_s, tDays: fitted.flight_T_days };

export const BOTTLES: BottleKind[] = [
  {
    id: 'glass',
    label: 'Glass bottle',
    windFactor: GLASS_BOTTLE,
    stokes: 1,
    note: 'Corked wine bottle, lying low in the water. Wind effect worked out from its shape (not measured).',
    measured: false,
  },
  {
    id: 'plastic',
    label: 'Plastic bottle',
    windFactor: PLASTIC_BOTTLE,
    stokes: 1,
    note: 'Empty 1.5 litre bottle that floats high, so the wind pushes it harder (worked out, not measured).',
    measured: false,
  },
  {
    id: 'drifter',
    label: 'Drifter buoy',
    windFactor: { min: fitted.wind, max: fitted.wind },
    stokes: fitted.stokes,
    note: 'Moves like a real buoy that has lost its sea anchor: the setting checked against real tracks.',
    measured: true,
  },
  {
    id: 'water',
    label: 'Water only',
    windFactor: { min: 0, max: 0 },
    stokes: 0,
    note: 'Follows the ocean current alone, with no wind or waves.',
    measured: false,
  },
];

export function percent(x: number, digits = 1): string {
  return `${(x * 100).toFixed(digits)}%`;
}

export function windRange(b: BottleKind): string {
  const { min, max } = b.windFactor;
  if (max === 0) return 'no wind';
  if (Math.abs(max - min) < 1e-6) return `${percent(min)} of the wind`;
  return `${percent(min)} to ${percent(max)} of the wind`;
}
