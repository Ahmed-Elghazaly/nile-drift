import { describe, expect, it } from 'vitest';

import {
  bottleWindFactor,
  cylinderFloat,
  GLASS_BOTTLE,
  logWindRatio,
  PLASTIC_BOTTLE,
  RHO_AIR,
  RHO_SEA,
  submergedAngle,
  windFactorRange,
} from '../src/core/windage.ts';

describe('bottle wind factor (Wagner et al. 2022, sliver limit)', () => {
  it('solves the floating circle: half sunk means the waterline through the centre', () => {
    expect(submergedAngle(0.5)).toBeCloseTo(Math.PI, 12);
    const s = cylinderFloat(0.1, 0.5);
    expect(s.draft).toBeCloseTo(0.05, 12);
    expect(s.freeboard).toBeCloseTo(0.05, 12);
    // segment area check for another fraction
    const th = submergedAngle(0.2);
    expect((th - Math.sin(th)) / (2 * Math.PI)).toBeCloseTo(0.2, 12);
    expect(() => submergedAngle(1.2)).toThrow();
  });

  it('uses a neutral log wind profile', () => {
    expect(logWindRatio(10, 2e-4)).toBe(1);
    expect(logWindRatio(1e-4, 2e-4)).toBe(0);
    expect(logWindRatio(0.02, 2e-4)).toBeCloseTo(Math.log(100) / Math.log(50_000), 12);
  });

  it('matches the formula worked by hand for a half-sunk bottle', () => {
    // half sunk: b/d = 1, so gamma = sqrt(rho_a/rho_w) * sqrt(Ca/Cw) * U(b/2)/U10
    const d = 0.08;
    const mass = 0.5 * RHO_SEA * 1e-3;
    const g = bottleWindFactor({ mass, volume: 1e-3, diameter: d }, { dragRatio: 1.4, z0: 2e-4 });
    const hand =
      Math.sqrt(RHO_AIR / RHO_SEA) * Math.sqrt(1.4) * (Math.log(0.02 / 2e-4) / Math.log(10 / 2e-4));
    expect(g).toBeCloseTo(hand, 12);
  });

  it('gives the plastic bottle far more wind than the glass one, both in a sane range', () => {
    expect(GLASS_BOTTLE.min).toBeGreaterThan(0.003);
    expect(GLASS_BOTTLE.max).toBeLessThan(0.04);
    expect(PLASTIC_BOTTLE.min).toBeGreaterThan(GLASS_BOTTLE.max);
    expect(PLASTIC_BOTTLE.max).toBeLessThan(0.2);
    const r = windFactorRange([0.5, 0.5], [1e-3, 1e-3], 0.08);
    expect(r.max).toBeGreaterThan(r.min);
  });
});
