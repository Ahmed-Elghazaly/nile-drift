import { describe, expect, it } from 'vitest';

import { decodeFieldYear, FieldSeries } from '../src/core/fields.ts';
import { dayIndex } from '../src/core/dates.ts';
import { bundledYears, manifest, sha256, stored, uniformYear, yearBytes } from './helpers.ts';

describe('packed field files', () => {
  it('match the checksums written when they were packed', () => {
    for (const y of manifest().years) expect(sha256(yearBytes(y.file)), y.file).toBe(y.content_sha256);
  });

  it('decode to whole calendar years on the documented grid', () => {
    const ys = bundledYears();
    expect(ys.map((y) => y.ndays)).toEqual([365, 365]);
    for (const y of ys) {
      expect([y.nx, y.ny, y.lon0, y.lat0, y.step]).toEqual([193, 69, -6, 30, 0.25]);
      expect(y.scales.map((s) => Number(s.toPrecision(6)))).toEqual([2e-4, 2e-4, 2e-4, 2e-4, 0.01, 0.01]);
    }
    expect(ys[0]?.day0).toBe(dayIndex('2017-01-01'));
    expect(ys[1]?.day0).toBe(dayIndex('2018-01-01'));
  });

  it('hold believable values: currents under 2.5 m/s, Stokes drift under 0.5 m/s, daily winds under 30 m/s', () => {
    for (const y of bundledYears()) {
      const max = y.q.map((q, v) => {
        let m = 0;
        for (const x of q) m = Math.max(m, Math.abs(x));
        return m * (y.scales[v] as number);
      });
      expect(max[0]).toBeLessThan(2.5);
      expect(max[1]).toBeLessThan(2.5);
      expect(max[2]).toBeLessThan(0.5);
      expect(max[3]).toBeLessThan(0.5);
      expect(max[4]).toBeLessThan(30);
      expect(max[5]).toBeLessThan(30);
      // and they are not empty
      expect(max[0]).toBeGreaterThan(0.3);
      expect(max[4]).toBeGreaterThan(8);
    }
  });

  it('show the known eastward coastal current off the Nile delta in a typical month', () => {
    // The Nile delta's shelf current runs east (Hamad et al. 2006; Millot & Taupier-Letage 2005).
    const f = new FieldSeries(bundledYears());
    const out = new Float64Array(6);
    let east = 0;
    let n = 0;
    for (let d = dayIndex('2017-01-01'); d < dayIndex('2019-01-01'); d += 5) {
      f.sample(31.0, 31.8, d + 0.5, out);
      east += out[0] as number;
      n++;
    }
    expect(east / n).toBeGreaterThan(0.03);
  });

  it('rejects files that are not packed fields', () => {
    expect(() => decodeFieldYear(new Uint8Array(100))).toThrow(/Not a packed field file/);
    const b = yearBytes(manifest().years[0]?.file ?? '');
    expect(() => decodeFieldYear(b.slice(0, 1000))).toThrow(/truncated/);
    const bad = b.slice(0, 64);
    bad[4] = 9;
    expect(() => decodeFieldYear(bad)).toThrow(/version/);
  });
});

describe('FieldSeries', () => {
  it('interpolates linearly in time between daily means at noon', () => {
    const a = uniformYear([0.1, 0, 0, 0, 0, 0], { ndays: 2 });
    a.q[0]?.fill(0, 193 * 69); // day 1 has zero current
    const f = new FieldSeries([a]);
    const out = new Float64Array(6);
    const u = stored(0.1, 0);
    f.sample(30, 33, 0.5, out);
    expect(out[0]).toBeCloseTo(u, 14);
    f.sample(30, 33, 1.0, out);
    expect(out[0]).toBeCloseTo(u / 2, 14);
    f.sample(30, 33, 1.5, out);
    expect(out[0]).toBeCloseTo(0, 12);
    // clamped outside the loaded days
    f.sample(30, 33, -3, out);
    expect(out[0]).toBeCloseTo(u, 14);
    expect(f.span).toEqual({ start: 0.5, end: 1.5 });
  });

  it('interpolates bilinearly in space', () => {
    const y = uniformYear([0, 0, 0, 0, 0, 0], { ndays: 2 });
    const q = y.q[0] as Int16Array;
    const nx = 193;
    for (let d = 0; d < 2; d++)
      for (let j = 0; j < 69; j++) for (let i = 0; i < nx; i++) q[d * nx * 69 + j * nx + i] = i * 10 + j;
    const f = new FieldSeries([y]);
    const out = new Float64Array(6);
    // value = scale * (10 i + j) is linear, so bilinear interpolation is exact
    const lon = -6 + 0.25 * 40.3;
    const lat = 30 + 0.25 * 12.6;
    f.sample(lon, lat, 1, out);
    expect(out[0]).toBeCloseTo((y.scales[0] as number) * (10 * 40.3 + 12.6), 9);
  });

  it('joins consecutive years and refuses gaps or different grids', () => {
    const a = uniformYear([0, 0, 0, 0, 0, 0], { ndays: 3, day0: 10 });
    const b = uniformYear([0, 0, 0, 0, 0, 0], { ndays: 3, day0: 13 });
    expect(new FieldSeries([b, a]).ndays).toBe(6);
    expect(() => new FieldSeries([a, uniformYear([0, 0, 0, 0, 0, 0], { ndays: 3, day0: 20 })])).toThrow(
      /consecutive/,
    );
    expect(
      () => new FieldSeries([a, uniformYear([0, 0, 0, 0, 0, 0], { ndays: 3, day0: 13, nx: 10 })]),
    ).toThrow(/grids/);
    expect(() => new FieldSeries([])).toThrow();
  });
});
