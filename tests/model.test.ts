import { describe, expect, it } from 'vitest';

import { DEG, R_EARTH } from '../src/core/constants.ts';
import { FieldSeries } from '../src/core/fields.ts';
import { LandRaster } from '../src/core/land.ts';
import { Fate, simulate, step, velocity } from '../src/core/model.ts';
import { stored, uniformYear } from './helpers.ts';

/** A land raster that is all sea, or land north of a latitude. */
function raster(landNorthOf: number | null): LandRaster {
  const nx = 48 * 12;
  const ny = 17 * 12;
  const res = 12;
  const rows: number[][] = [];
  for (let r = 0; r < ny; r++) {
    const lat = 30 + (r + 0.5) / res;
    rows.push(landNorthOf !== null && lat > landNorthOf ? [5, nx] : [0, nx]);
  }
  const head = new ArrayBuffer(32);
  const v = new DataView(head);
  'LND1'.split('').forEach((c, i) => {
    v.setUint8(i, c.charCodeAt(0));
  });
  v.setUint32(4, nx, true);
  v.setUint32(8, ny, true);
  v.setUint32(12, res, true);
  v.setFloat64(16, -6, true);
  v.setFloat64(24, 30, true);
  const starts = new Uint32Array(rows.map((_, i) => i));
  const n = new Uint32Array([rows.length]);
  const runs = new Uint8Array(3 * rows.length);
  rows.forEach(([val, len], i) => {
    runs[3 * i] = val as number;
    runs[3 * i + 1] = (len as number) & 255;
    runs[3 * i + 2] = (len as number) >> 8;
  });
  const all = new Uint8Array(32 + starts.byteLength + 4 + runs.length);
  all.set(new Uint8Array(head), 0);
  all.set(new Uint8Array(starts.buffer), 32);
  all.set(new Uint8Array(n.buffer), 32 + starts.byteLength);
  all.set(runs, 36 + starts.byteLength);
  return new LandRaster(all);
}

const still = { windFactor: 0, stokes: 0, diffusivity: 0 };

describe('the drift model', () => {
  it('adds current, Stokes drift and wind with their factors', () => {
    const f = new FieldSeries([uniformYear([0.1, -0.05, 0.02, 0.01, 8, -4])]);
    const [u, v] = velocity(f, 20, 35, 10, { windFactor: 0.03, stokes: 0.5, diffusivity: 0 });
    expect(u).toBeCloseTo(stored(0.1, 0) + 0.5 * stored(0.02, 2) + 0.03 * stored(8, 4), 12);
    expect(v).toBeCloseTo(stored(-0.05, 1) + 0.5 * stored(0.01, 3) + 0.03 * stored(-4, 5), 12);
  });

  it('moves the exact distance in a steady, uniform current', () => {
    const f = new FieldSeries([uniformYear([0, 0.2, 0, 0, 0, 0])]);
    const sea = raster(null);
    let lat = 33;
    for (let k = 0; k < 24; k++) lat = step(f, sea, 20, lat, 5 + k / 24, still, null).lat;
    // 0.2 m/s north for a day: 17.28 km (with the stored, quantised 0.2)
    expect(((lat - 33) / DEG) * R_EARTH).toBeCloseTo(stored(0.2, 1) * 86400, 6);
  });

  it('follows the meridians correctly when moving east (degrees of longitude shrink with latitude)', () => {
    const f = new FieldSeries([uniformYear([0.3, 0, 0, 0, 0, 0])]);
    const sea = raster(null);
    let lon = 10;
    for (let k = 0; k < 48; k++) lon = step(f, sea, lon, 40, 5 + k / 24, still, null).lon;
    const metres = ((lon - 10) / DEG) * R_EARTH * Math.cos(40 / DEG);
    expect(metres).toBeCloseTo(stored(0.3, 0) * 2 * 86400, 4);
  });

  it('beaches a bottle on the first land it reaches, to within one bisection', () => {
    const f = new FieldSeries([uniformYear([0, 0.5, 0, 0, 0, 0])]);
    const coast = raster(35); // land from the row whose centre is north of 35 N
    const r = simulate(f, coast, {
      lon: 20,
      lat: 34.5,
      start: 5,
      days: 3,
      bottles: 1,
      windFactor: { min: 0, max: 0 },
      stokes: 0,
      diffusivity: 0,
      seed: 1,
    });
    expect(r.fate[0]).toBe(Fate.Beached);
    expect(r.country[0]).toBe(5);
    const p = r.positions[0] as Float32Array;
    const last = p[p.length - 1] as number;
    // the first land row starts at 35 N (row boundary 35 + 0/12)
    expect(last).toBeGreaterThanOrEqual(35);
    expect(last - 35).toBeLessThan(((0.5 * 3600) / R_EARTH) * DEG * 2 ** -11);
    // it reached the coast after 0.5 degrees at 0.5 m/s: about 30.9 hours
    const hours = ((r.endTime[0] as number) - 5) * 24;
    expect(hours).toBeCloseTo(((0.5 / DEG) * R_EARTH) / 0.5 / 3600, 1);
  });

  it('marks bottles that leave the map', () => {
    const f = new FieldSeries([uniformYear([-0.5, 0, 0, 0, 0, 0])]);
    const r = simulate(f, raster(null), {
      lon: -5.5,
      lat: 36,
      start: 5,
      days: 5,
      bottles: 2,
      windFactor: { min: 0, max: 0 },
      stokes: 0,
      diffusivity: 0,
      seed: 1,
    });
    expect([...r.fate]).toEqual([Fate.LeftMap, Fate.LeftMap]);
  });

  it('spreads bottles by the random walk at the expected rate (variance 2 K t per direction)', () => {
    const f = new FieldSeries([uniformYear([0, 0, 0, 0, 0, 0])]);
    const K = 500;
    const r = simulate(f, raster(null), {
      lon: 20,
      lat: 35,
      start: 5,
      days: 10,
      bottles: 2001,
      windFactor: { min: 0, max: 0 },
      stokes: 0,
      diffusivity: K,
      seed: 7,
    });
    let sx = 0;
    let sy = 0;
    const last = r.frames - 1;
    for (let b = 1; b < 2001; b++) {
      const p = r.positions[b] as Float32Array;
      sx += ((((p[2 * last] as number) - 20) / DEG) * R_EARTH * Math.cos(35 / DEG)) ** 2;
      sy += ((((p[2 * last + 1] as number) - 35) / DEG) * R_EARTH) ** 2;
    }
    const expected = 2 * K * 10 * 86400;
    expect(sx / 2000 / expected).toBeGreaterThan(0.9);
    expect(sx / 2000 / expected).toBeLessThan(1.1);
    expect(sy / 2000 / expected).toBeGreaterThan(0.9);
    expect(sy / 2000 / expected).toBeLessThan(1.1);
    // bottle 0 is the best guess and does not wander
    expect(r.positions[0]?.[2 * last]).toBeCloseTo(20, 6);
  });

  it('gives every bottle a wind factor in range, the middle one to the best guess, and repeats exactly with the same seed', () => {
    const f = new FieldSeries([uniformYear([0.05, 0.02, 0.01, 0, 6, 2])]);
    const s = {
      lon: 20,
      lat: 35,
      start: 5,
      days: 4,
      bottles: 50,
      windFactor: { min: 0.01, max: 0.03 },
      stokes: 1,
      diffusivity: 100,
      seed: 99,
    };
    const a = simulate(f, raster(null), s);
    const b = simulate(f, raster(null), s);
    expect(a.windFactor[0]).toBeCloseTo(0.02, 12);
    for (const w of a.windFactor) {
      expect(w).toBeGreaterThanOrEqual(0.01);
      expect(w).toBeLessThanOrEqual(0.03);
    }
    expect([...(a.positions[17] as Float32Array)]).toEqual([...(b.positions[17] as Float32Array)]);
    expect(a.pathLength[0]).toBeGreaterThan(0);
  });

  it('counts a release on land as washed up at once', () => {
    const f = new FieldSeries([uniformYear([0, 0, 0, 0, 0, 0])]);
    const r = simulate(f, raster(31), {
      lon: 20,
      lat: 32,
      start: 5,
      days: 1,
      bottles: 3,
      windFactor: { min: 0, max: 0 },
      stokes: 0,
      diffusivity: 0,
      seed: 1,
    });
    expect([...r.fate]).toEqual([Fate.Beached, Fate.Beached, Fate.Beached]);
    expect([...r.endTime]).toEqual([5, 5, 5]);
  });

  it('reports progress', () => {
    const f = new FieldSeries([uniformYear([0, 0, 0, 0, 0, 0])]);
    const seen: number[] = [];
    simulate(
      f,
      raster(null),
      {
        lon: 20,
        lat: 35,
        start: 5,
        days: 30,
        bottles: 1,
        windFactor: { min: 0, max: 0 },
        stokes: 0,
        diffusivity: 0,
        seed: 1,
      },
      (x) => seen.push(x),
    );
    expect(seen[0]).toBe(0);
    expect(seen[seen.length - 1]).toBe(1);
  });
});

describe('random flight', () => {
  it('spreads bottles as an Ornstein-Uhlenbeck velocity predicts', () => {
    const f = new FieldSeries([uniformYear([0, 0, 0, 0, 0, 0])]);
    const sigma = 0.1;
    const tDays = 2;
    const days = 6;
    const r = simulate(f, raster(null), {
      lon: 20,
      lat: 35,
      start: 5,
      days,
      bottles: 3001,
      windFactor: { min: 0, max: 0 },
      stokes: 0,
      diffusivity: 0,
      flight: { sigma, tDays },
      seed: 11,
    });
    const last = r.frames - 1;
    let sy = 0;
    for (let b = 1; b < 3001; b++) {
      const p = r.positions[b] as Float32Array;
      sy += ((((p[2 * last + 1] as number) - 35) / DEG) * R_EARTH) ** 2;
    }
    const T = tDays * 86400;
    const t = days * 86400;
    // stationary OU velocity: Var X(t) = 2 sigma^2 T^2 (t/T - 1 + exp(-t/T))
    const expected = 2 * sigma ** 2 * T ** 2 * (t / T - 1 + Math.exp(-t / T));
    expect(sy / 3000 / expected).toBeGreaterThan(0.92);
    expect(sy / 3000 / expected).toBeLessThan(1.08);
    expect(r.positions[0]?.[2 * last + 1]).toBeCloseTo(35, 6);
  });
});
