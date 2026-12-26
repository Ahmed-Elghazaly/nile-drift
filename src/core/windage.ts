/**
 * How much of the wind a floating bottle picks up (its wind factor), estimated from
 * its shape and weight. The relation is the "sliver" limit (form drag on the part
 * above and below the waterline) of Wagner, Eisenman, Ceroli & Constantinou (2022),
 * "How winds and ocean currents influence the drift of floating objects",
 * J. Phys. Oceanogr. 52, 907-916, doi:10.1175/JPO-D-20-0275.1, Eq. 9:
 *
 *   gamma = sqrt(rho_air / rho_water) * sqrt((Ca / Cw) * (b / d))
 *
 * where b is the height above the water and d the depth below it. The 10 m wind is
 * stronger than the wind a few centimetres above the sea that actually pushes a
 * bottle, so we scale by the log-profile ratio U(b/2) / U(10 m) (our assumption,
 * documented in docs/WINDAGE.md). None of this has been checked against real
 * bottles; the only measured wind factor here is the one fitted to real undrogued
 * drifters (docs/ACCURACY.md).
 */

export const RHO_AIR = 1.225;
export const RHO_SEA = 1025;

/**
 * Central angle (radians) of the submerged part of a circle whose submerged area is
 * `fraction` of the whole: (theta - sin theta) / (2 pi) = fraction.
 */
export function submergedAngle(fraction: number): number {
  if (!(fraction > 0 && fraction < 1))
    throw new Error('A floating bottle is partly under water: 0 < fraction < 1');
  let lo = 0;
  let hi = 2 * Math.PI;
  for (let i = 0; i < 80; i++) {
    const mid = 0.5 * (lo + hi);
    if ((mid - Math.sin(mid)) / (2 * Math.PI) < fraction) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

export interface FloatShape {
  /** Height above the waterline (m). */
  freeboard: number;
  /** Depth below the waterline (m). */
  draft: number;
}

/** Freeboard and draft of a horizontal cylinder of diameter `diameter` floating with the given fraction submerged. */
export function cylinderFloat(diameter: number, fraction: number): FloatShape {
  const r = diameter / 2;
  const theta = submergedAngle(fraction);
  const draft = r * (1 - Math.cos(theta / 2));
  return { freeboard: 2 * r - draft, draft };
}

/** Ratio of the wind at height z to the 10 m wind in a neutral log profile with roughness z0. */
export function logWindRatio(z: number, z0: number): number {
  if (z <= z0) return 0;
  return Math.min(1, Math.log(z / z0) / Math.log(10 / z0));
}

export interface BottleSpec {
  /** Mass including cork or cap and message (kg). */
  mass: number;
  /** Outside volume, i.e. the water it would displace fully sunk (m^3). */
  volume: number;
  /** Body diameter (m). */
  diameter: number;
}

export interface WindInputs {
  /** Ratio of air to water form-drag coefficients. */
  dragRatio: number;
  /** Sea-surface roughness length (m). */
  z0: number;
}

/** Wind factor (fraction of the 10 m wind) for a bottle lying flat on the sea. */
export function bottleWindFactor(b: BottleSpec, w: WindInputs): number {
  const fraction = b.mass / (RHO_SEA * b.volume);
  const { freeboard, draft } = cylinderFloat(b.diameter, fraction);
  const gamma = Math.sqrt(RHO_AIR / RHO_SEA) * Math.sqrt(w.dragRatio * (freeboard / draft));
  return gamma * logWindRatio(freeboard / 2, w.z0);
}

export interface BottlePreset {
  id: string;
  label: string;
  note: string;
  windFactor: { min: number; max: number };
  /** True when the number comes from real measurements rather than physics alone. */
  measured: boolean;
}

/**
 * Range of the wind factor over the uncertain inputs: drag ratio 1.0 to 1.7 (Wagner
 * et al. report 1.4 for their flume, 1.44 for icebergs and about 1.7 for mangrove
 * seeds), roughness 0.1 to 1 mm, and the given mass and volume ranges.
 */
export function windFactorRange(
  mass: [number, number],
  volume: [number, number],
  diameter: number,
): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const m of mass)
    for (const v of volume)
      for (const dragRatio of [1.0, 1.7])
        for (const z0 of [1e-4, 1e-3]) {
          const g = bottleWindFactor({ mass: m, volume: v, diameter }, { dragRatio, z0 });
          min = Math.min(min, g);
          max = Math.max(max, g);
        }
  return { min, max };
}

/** A corked 75 cl glass wine bottle with a rolled-up letter inside. */
export const GLASS_BOTTLE = windFactorRange([0.4, 0.7], [0.93e-3, 1.0e-3], 0.076);

/** An empty, capped 1.5 litre plastic water bottle. */
export const PLASTIC_BOTTLE = windFactorRange([0.025, 0.04], [1.5e-3, 1.6e-3], 0.09);
