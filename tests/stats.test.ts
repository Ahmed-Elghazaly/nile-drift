import { describe, expect, it } from 'vitest';

import { Fate, type RunResult } from '../src/core/model.ts';
import { frameAt, outcome, positionAt, spread } from '../src/core/stats.ts';

function fake(): RunResult {
  const frames = 5;
  const pos = (pts: [number, number][]): Float32Array => new Float32Array(pts.flat());
  return {
    settings: {
      lon: 30,
      lat: 32,
      start: 100,
      days: 1,
      bottles: 4,
      windFactor: { min: 0, max: 0 },
      stokes: 0,
      diffusivity: 0,
      seed: 1,
    },
    frames,
    frameHours: 6,
    positions: [
      pos([
        [30, 32],
        [30.1, 32],
        [30.2, 32],
        [30.3, 32],
        [30.4, 32],
      ]),
      pos([
        [30, 32],
        [30, 32.1],
        [30, 32.2],
        [30, 32.2],
        [30, 32.2],
      ]),
      pos([
        [30, 32],
        [29.9, 32],
        [29.8, 32],
        [29.7, 32],
        [29.7, 32],
      ]),
      pos([
        [30, 32],
        [30, 31.9],
        [30, 31.8],
        [30, 31.7],
        [30, 31.6],
      ]),
    ],
    fate: new Uint8Array([Fate.AtSea, Fate.Beached, Fate.Beached, Fate.LeftMap]),
    endTime: new Float64Array([Number.NaN, 100.4, 100.7, 100.9]),
    country: new Uint8Array([0, 12, 7, 0]),
    windFactor: new Float64Array(4),
    pathLength: new Float64Array(4),
  };
}

describe('run summaries', () => {
  it('counts fates and countries at the end and part way through', () => {
    const r = fake();
    const o = outcome(r);
    expect(o).toMatchObject({ total: 4, atSea: 1, beached: 2, left: 1 });
    expect(o.countries.map((c) => c.code)).toEqual([7, 12]);
    expect(o.firstLandfallDays).toBeCloseTo(0.4, 12);
    expect(o.medianLandfallDays).toBeCloseTo(0.55, 12);
    const half = outcome(r, 0.5);
    expect(half).toMatchObject({ atSea: 3, beached: 1, left: 0 });
    expect(outcome(r, 0.1).firstLandfallDays).toBeNull();
  });

  it('finds frames and the cloud of bottles still at sea', () => {
    const r = fake();
    expect(frameAt(r, 0.5)).toBe(2);
    expect(frameAt(r, 9)).toBe(4);
    expect(positionAt(r, 1, 2)[1]).toBeCloseTo(32.2, 5);
    const s0 = spread(r, 0);
    expect(s0?.r90km).toBe(0);
    const s4 = spread(r, 4);
    // only bottle 0 is still at sea at the end
    expect(s4?.centreLon).toBeCloseTo(30.4, 5);
    expect(s4?.fromReleaseKm).toBeGreaterThan(30);
    const none = { ...r, endTime: new Float64Array([100, 100, 100, 100]) };
    expect(spread(none, 4)).toBeNull();
  });
});
