import { readFileSync } from 'node:fs';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Engine } from '../src/app/engine.ts';
import { BOTTLES, FITTED_FLIGHT, PLACES, percent, windRange } from '../src/app/presets.ts';
import { seasonNote } from '../src/app/season.ts';
import { dayIndex } from '../src/core/dates.ts';
import { Fate } from '../src/core/model.ts';
import { fetchData } from '../src/data/load.ts';

const BASE = new URL('http://test.local/data/');
const DATA = new URL('../public/data/', import.meta.url);

/** A fetch that serves public/data from disk, as the dev server would. */
function serveData(): void {
  vi.stubGlobal('fetch', (input: URL | string) => {
    const url = new URL(String(input));
    const rel = url.pathname.replace('/data/', '');
    try {
      const body = readFileSync(new URL(rel, DATA));
      return Promise.resolve(new Response(body, { headers: { 'content-length': String(body.byteLength) } }));
    } catch {
      return Promise.resolve(new Response('missing', { status: 404 }));
    }
  });
}

beforeEach(serveData);
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('data loading', () => {
  it('fetches, reports progress and unpacks gzip by its magic bytes', async () => {
    const seen: number[] = [];
    const year = await fetchData(BASE, 'fields/2017.ndf', (r) => seen.push(r));
    expect(String.fromCharCode(...year.subarray(0, 4))).toBe('NDF1');
    expect(seen.length).toBeGreaterThan(0);
    const land = await fetchData(BASE, 'land.bin');
    expect(String.fromCharCode(...land.subarray(0, 4))).toBe('LND1');
    await expect(fetchData(BASE, 'nothing.json')).rejects.toThrow(/404/);
  });
});

describe('engine', () => {
  it('loads the data, runs a trip and draws a current snapshot', async () => {
    const e = new Engine(BASE);
    const { manifest } = await e.init();
    expect(manifest.years.map((y) => y.year)).toEqual([2017, 2018]);
    const place = PLACES[1] ?? PLACES[0];
    if (!place) throw new Error('no place');
    const glass = BOTTLES[0];
    if (!glass) throw new Error('no bottle');
    const loads: string[] = [];
    const r = await e.run(
      {
        lon: place.lon,
        lat: place.lat,
        start: dayIndex('2017-01-01'),
        days: 30,
        bottles: 40,
        windFactor: glass.windFactor,
        stokes: glass.stokes,
        diffusivity: 0,
        flight: FITTED_FLIGHT,
        seed: 3,
      },
      { loading: (what) => loads.push(what) },
    );
    expect(r.frames).toBe(121);
    expect([...r.fate].every((f) => f === Fate.AtSea || f === Fate.Beached || f === Fate.LeftMap)).toBe(true);
    const c = await e.currentSnapshot(dayIndex('2017-06-01'));
    expect(c.nx * c.ny).toBe(c.u.length);
    expect(Math.max(...c.u.map(Math.abs))).toBeGreaterThan(0.2);
    expect(e.landAt(31.24, 30.05)).toBeGreaterThan(0);
    expect(e.nearestSea(28, 33.5)).toEqual({ lon: 28, lat: 33.5 });
    await expect(e.series(dayIndex('2005-01-01'), dayIndex('2005-02-01'))).rejects.toThrow(/No data/);
  });

  it('refuses to work before init', () => {
    const e = new Engine(BASE);
    expect(() => e.landAt(0, 0)).toThrow(/not ready/);
  });
});

describe('presets and notes', () => {
  it('describes the bottle kinds', () => {
    expect(BOTTLES.map((b) => b.id)).toEqual(['glass', 'plastic', 'drifter', 'water']);
    expect(BOTTLES.filter((b) => b.measured).map((b) => b.id)).toEqual(['drifter']);
    expect(windRange(BOTTLES[3] as (typeof BOTTLES)[number])).toBe('no wind');
    expect(windRange(BOTTLES[2] as (typeof BOTTLES)[number])).toBe('0.5% of the wind');
    expect(windRange(BOTTLES[0] as (typeof BOTTLES)[number])).toMatch(/^0\.6% to 2\.5% of the wind$/);
    expect(percent(0.1234, 0)).toBe('12%');
    expect(FITTED_FLIGHT).toEqual({ sigma: 0.13, tDays: 2 });
  });

  it('gives the 29-year line for a mouth and month', () => {
    const n = seasonNote('damietta', dayIndex('2017-01-15'));
    expect(n).toMatch(
      /^In a typical January \(29 years, 1993 to 2021\), 48% of glass bottles thrown here washed up within a week, and 57% ended up in Egypt within 90 days\.$/,
    );
    expect(seasonNote('nowhere', 100)).toBeNull();
  });
});
