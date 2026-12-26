import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

import { describe, expect, it } from 'vitest';

import { dayIndex, isoDate, niceDate, yearOf, yearStart } from '../src/core/dates.ts';
import { haversine } from '../src/core/geo.ts';
import { Random } from '../src/core/random.ts';
import { fromBase64, gunzip } from '../src/data/load.ts';
import { decodeOutlines } from '../src/render/outlines.ts';
import { speedColour } from '../src/render/palette.ts';
import { clampView, fitBox, kx, pan, toLonLat, toScreen, zoomAt } from '../src/render/view.ts';

describe('dates', () => {
  it('counts days from 1993-01-01 in UTC', () => {
    expect(dayIndex('1993-01-01')).toBe(0);
    expect(dayIndex('1993-12-31')).toBe(364);
    expect(dayIndex('2017-01-01')).toBe(8766);
    expect(isoDate(8766)).toBe('2017-01-01');
    expect(isoDate(8766.99)).toBe('2017-01-01');
    expect(niceDate(dayIndex('2017-03-01'))).toBe('1 Mar 2017');
    expect(yearStart(2018)).toBe(dayIndex('2018-01-01'));
    expect(yearOf(dayIndex('2018-12-31'))).toBe(2018);
    expect(() => dayIndex('2017-02-30')).toThrow();
    expect(() => dayIndex('soon')).toThrow();
  });
});

describe('random numbers', () => {
  it('match the xoshiro128** reference sequence for this seeding', () => {
    // Checked against a separate big-integer Python version of the reference C code.
    const r = new Random(12345);
    expect([r.uint32(), r.uint32(), r.uint32(), r.uint32()]).toEqual([
      518667457, 440444462, 4232892992, 3757857622,
    ]);
  });

  it('give uniform and normal numbers with the right moments', () => {
    const r = new Random(3);
    let s = 0;
    let s2 = 0;
    let u = 0;
    const n = 200_000;
    for (let i = 0; i < n; i++) {
      const x = r.normal();
      s += x;
      s2 += x * x;
      u += r.next();
    }
    expect(Math.abs(s / n)).toBeLessThan(0.01);
    expect(Math.abs(s2 / n - 1)).toBeLessThan(0.01);
    expect(Math.abs(u / n - 0.5)).toBeLessThan(0.005);
  });
});

describe('geometry', () => {
  it('measures great-circle distances', () => {
    // One degree of latitude on a 6371 km sphere
    expect(haversine(30, 31, 30, 32)).toBeCloseTo(111_194.9, 0);
    // Alexandria to Haifa, about 528 km (spherical Earth)
    expect(haversine(29.92, 31.2, 34.99, 32.82) / 1000).toBeGreaterThan(510);
    expect(haversine(29.92, 31.2, 34.99, 32.82) / 1000).toBeLessThan(540);
  });

  it('maps lon/lat to the screen and back, zooms about a point and pans', () => {
    const v = fitBox({ lon0: 24, lon1: 36, lat0: 30, lat1: 38 }, 800, 600);
    const [x, y] = toScreen(v, 30.5, 33.2);
    const [lon, lat] = toLonLat(v, x, y);
    expect(lon).toBeCloseTo(30.5, 10);
    expect(lat).toBeCloseTo(33.2, 10);
    const z = zoomAt(v, 100, 200, 2);
    const [lon2, lat2] = toLonLat(z, 100, 200);
    const [lon1, lat1] = toLonLat(v, 100, 200);
    expect(lon2).toBeCloseTo(lon1, 6);
    expect(lat2).toBeCloseTo(lat1, 6);
    expect(z.scale).toBeCloseTo(v.scale * 2, 10);
    const p = pan(v, 50, 0);
    expect(p.lon).toBeLessThan(v.lon);
    expect(clampView({ ...v, lon: 100 }, { lon0: 0, lon1: 40, lat0: 30, lat1: 40 }).lon).toBe(40);
    expect(kx(v)).toBeCloseTo(Math.cos((34 * Math.PI) / 180), 12);
  });

  it('decodes the bundled country outlines', () => {
    const o = decodeOutlines(
      JSON.parse(readFileSync(new URL('../public/data/outlines.json', import.meta.url), 'utf8')),
    );
    const egypt = o.find((c) => c.name === 'Egypt');
    expect(egypt).toBeDefined();
    const ring = egypt?.rings[0] as Float32Array;
    for (let i = 0; i < ring.length; i += 2) {
      expect(ring[i]).toBeGreaterThanOrEqual(24.6);
      expect(ring[i + 1]).toBeGreaterThanOrEqual(29.99);
    }
  });

  it('colours faster currents lighter', () => {
    expect(speedColour(0)).toEqual([11, 42, 67]);
    expect(speedColour(2)).toEqual([30, 104, 140]);
    expect(speedColour(0.25)[2]).toBeGreaterThan(67);
  });
});

describe('data loading helpers', () => {
  it('unwraps base64 and gzip', async () => {
    const raw = new Uint8Array([1, 2, 3, 250, 0, 7]);
    expect([...fromBase64(Buffer.from(raw).toString('base64'))]).toEqual([...raw]);
    expect([...(await gunzip(new Uint8Array(gzipSync(raw))))]).toEqual([...raw]);
  });
});
