import { describe, expect, it } from 'vitest';

import countries from '../src/data/countries.json';
import { PLACES } from '../src/app/presets.ts';
import { haversine } from '../src/core/geo.ts';
import { land } from './helpers.ts';

const l = land();
const name = (code: number): string => (countries as { name: string }[])[code - 1]?.name ?? 'sea';

describe('land raster (Natural Earth 10m countries, 1/120 degree)', () => {
  it('knows land from sea at well-known places', () => {
    expect(name(l.at(31.24, 30.05))).toBe('Egypt'); // Cairo
    expect(name(l.at(32.9, 34.9))).toBe('Cyprus'); // Troodos mountains
    expect(name(l.at(35.5, 33.89))).toBe('Lebanon'); // Beirut
    expect(name(l.at(24.0, 35.25))).toBe('Greece'); // Crete
    expect(name(l.at(14.43, 35.9))).toBe('Malta');
    expect(l.at(28, 33.5)).toBe(0); // open Levantine Sea
    expect(l.at(18, 39)).toBe(0); // Ionian Sea
    expect(l.at(-30, 33)).toBe(0); // off the raster counts as sea
  });

  it('has both release points at sea, about 11 km from the coast', () => {
    for (const p of PLACES) {
      expect(l.at(p.lon, p.lat), p.label).toBe(0);
      let nearest = Infinity;
      for (let dy = -40; dy <= 40; dy++)
        for (let dx = -40; dx <= 40; dx++) {
          const a = p.lon + dx / 120;
          const b = p.lat + dy / 120;
          if (l.at(a, b) !== 0) nearest = Math.min(nearest, haversine(p.lon, p.lat, a, b));
        }
      expect(nearest / 1000, p.label).toBeGreaterThan(9);
      expect(nearest / 1000, p.label).toBeLessThan(13);
    }
  });

  it('finds the nearest sea from a beach', () => {
    const s = l.nearestSea(31.0, 31.45);
    expect(s).not.toBeNull();
    expect(l.at(s?.lon ?? 0, s?.lat ?? 0)).toBe(0);
    expect(haversine(31.0, 31.45, s?.lon ?? 0, s?.lat ?? 0)).toBeLessThan(20_000);
    expect(l.nearestSea(28, 33.5)).toEqual({ lon: 28, lat: 33.5 });
    expect(l.nearestSea(31.24, 30.05, 5)).toBeNull(); // Cairo is far more than 5 cells from the sea
  });

  it('rejects other files', () => {
    expect(() => new (l.constructor as new (b: Uint8Array) => unknown)(new Uint8Array(64))).toThrow(
      /land raster/,
    );
  });
});
