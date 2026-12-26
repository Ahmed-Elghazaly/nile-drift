/**
 * The TypeScript engine against the separately written NumPy reference model
 * (scripts/reference_model.py), on the bundled 2017-2018 data.
 */
import { describe, expect, it } from 'vitest';

import { simulate } from '../src/core/model.ts';
import { bundledSeries, fixture, land } from './helpers.ts';

interface Ref {
  samples: { lon: number; lat: number; t: number; v: number[] }[];
  land: { lon: number; lat: number; code: number }[];
  runs: {
    name: string;
    lon: number;
    lat: number;
    start: number;
    days: number;
    wind: number;
    stokes: number;
    track: [number, number][];
    state: number;
  }[];
}

const ref = fixture<Ref>('reference.json');
const f = bundledSeries();
const l = land();

describe('agreement with the NumPy reference model', () => {
  it('samples the fields identically (bilinear in space, linear in time)', () => {
    const out = new Float64Array(6);
    let worst = 0;
    for (const s of ref.samples) {
      f.sample(s.lon, s.lat, s.t, out);
      for (let v = 0; v < 6; v++) worst = Math.max(worst, Math.abs((out[v] as number) - (s.v[v] as number)));
    }
    expect(ref.samples.length).toBe(400);
    expect(worst).toBeLessThan(1e-12);
  });

  it('reads the land raster identically', () => {
    for (const p of ref.land) expect(l.at(p.lon, p.lat), `${p.lon},${p.lat}`).toBe(p.code);
  });

  for (const run of ref.runs) {
    it(`follows the same 60-day track: ${run.name}`, () => {
      const r = simulate(f, l, {
        lon: run.lon,
        lat: run.lat,
        start: run.start,
        days: run.days,
        bottles: 1,
        windFactor: { min: run.wind, max: run.wind },
        stokes: run.stokes,
        diffusivity: 0,
        seed: 1,
        recordEvery: 24,
      });
      const p = r.positions[0] as Float32Array;
      expect(r.frames).toBe(run.track.length);
      let worst = 0;
      run.track.forEach(([lon, lat], k) => {
        // positions are stored as float32 (about 1e-6 degrees, 0.1 m)
        worst = Math.max(
          worst,
          Math.abs((p[2 * k] as number) - lon),
          Math.abs((p[2 * k + 1] as number) - lat),
        );
      });
      expect(worst).toBeLessThan(5e-6);
      expect(r.fate[0]).toBe(run.state);
    });
  }
});

describe('agreement in full double precision', () => {
  it('stepping by hand ends within a micrometre-scale distance of the reference', async () => {
    const { step } = await import('../src/core/model.ts');
    const run = ref.runs.find((r) => r.name === 'off Crete');
    if (!run) throw new Error('missing case');
    let lon = run.lon;
    let lat = run.lat;
    const params = { windFactor: run.wind, stokes: run.stokes, diffusivity: 0 };
    for (let k = 0; k < run.days * 24; k++) {
      const r = step(f, l, lon, lat, run.start + k / 24, params, null);
      lon = r.lon;
      lat = r.lat;
    }
    const [elon, elat] = run.track[run.track.length - 1] as [number, number];
    // 1e-9 degrees is about 0.1 mm after 1440 steps through real, eddying currents.
    expect(Math.abs(lon - elon)).toBeLessThan(1e-9);
    expect(Math.abs(lat - elat)).toBeLessThan(1e-9);
  });
});
