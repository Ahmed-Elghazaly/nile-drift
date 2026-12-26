/**
 * The drift model. A bottle moves with
 *
 *   velocity = surface current + stokes * Stokes drift + windFactor * 10 m wind
 *
 * integrated with classic fourth-order Runge-Kutta in one-hour steps. For the
 * motion that 0.25 degree, daily fields cannot resolve, each bottle can also carry
 * a slowly changing extra velocity (a "random flight": an Ornstein-Uhlenbeck process
 * with spread sigma and memory T), or take a plain random walk (diffusivity K). A step that ends on land beaches the bottle at the first land
 * point along the step. docs/MODEL.md is the written specification;
 * scripts/reference_model.py implements the same thing in NumPy, and the tests check
 * that both agree.
 */
import { BEACH_BISECTIONS, DEG, DOMAIN, R_EARTH, STEP_SECONDS } from './constants.ts';
import type { FieldSeries } from './fields.ts';
import type { LandRaster } from './land.ts';
import { Random } from './random.ts';

export const Fate = { AtSea: 0, Beached: 1, LeftMap: 2 } as const;
export type Fate = (typeof Fate)[keyof typeof Fate];

export interface DriftParams {
  /** Fraction of the 10 m wind added to the bottle's velocity (0.03 = 3 %). */
  windFactor: number;
  /** Multiplier on the wave Stokes drift (1 = full). */
  stokes: number;
  /** Random-walk diffusivity in m^2/s (0 = none). */
  diffusivity: number;
}

/** Random-flight settings: extra velocity with standard deviation sigma (m/s) per direction and memory tDays. */
export interface Flight {
  sigma: number;
  tDays: number;
}

/** A bottle's extra velocity (m/s), carried from step to step. */
export interface FlightState {
  u: number;
  v: number;
}

const scratch = new Float64Array(6);

/** Drift velocity (m/s) at a place and time. */
export function velocity(
  f: FieldSeries,
  lon: number,
  lat: number,
  t: number,
  p: DriftParams,
): [number, number] {
  f.sample(lon, lat, t, scratch);
  const u =
    (scratch[0] as number) + p.stokes * (scratch[2] as number) + p.windFactor * (scratch[4] as number);
  const v =
    (scratch[1] as number) + p.stokes * (scratch[3] as number) + p.windFactor * (scratch[5] as number);
  return [u, v];
}

/** Rate of change of (lon, lat) in degrees per second. */
function rates(f: FieldSeries, lon: number, lat: number, t: number, p: DriftParams): [number, number] {
  const [u, v] = velocity(f, lon, lat, t, p);
  return [(u / (R_EARTH * Math.cos(lat / DEG))) * DEG, (v / R_EARTH) * DEG];
}

export interface StepResult {
  lon: number;
  lat: number;
  fate: Fate;
  /** Fraction of the step at which the bottle reached land (1 if it did not). */
  frac: number;
}

/**
 * Advance one bottle by one step from time t (fractional day index).
 * `rng` is only used when params.diffusivity > 0.
 */
export function step(
  f: FieldSeries,
  land: LandRaster,
  lon: number,
  lat: number,
  t: number,
  p: DriftParams,
  rng: Random | null,
  dt = STEP_SECONDS,
  flight: { f: Flight; state: FlightState } | null = null,
): StepResult {
  const h = dt / 86400;
  const k1 = rates(f, lon, lat, t, p);
  const k2 = rates(f, lon + 0.5 * dt * k1[0], lat + 0.5 * dt * k1[1], t + 0.5 * h, p);
  const k3 = rates(f, lon + 0.5 * dt * k2[0], lat + 0.5 * dt * k2[1], t + 0.5 * h, p);
  const k4 = rates(f, lon + dt * k3[0], lat + dt * k3[1], t + h, p);
  let nx = lon + (dt / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]);
  let ny = lat + (dt / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
  if (flight && rng && flight.f.sigma > 0) {
    // Hold the extra velocity for the step, then update it exactly (OU process).
    const st = flight.state;
    nx += ((st.u * dt) / (R_EARTH * Math.cos(lat / DEG))) * DEG;
    ny += ((st.v * dt) / R_EARTH) * DEG;
    const a = Math.exp(-dt / (flight.f.tDays * 86400));
    const b = flight.f.sigma * Math.sqrt(1 - a * a);
    st.u = st.u * a + b * rng.normal();
    st.v = st.v * a + b * rng.normal();
  }
  if (p.diffusivity > 0 && rng) {
    const sd = Math.sqrt(2 * p.diffusivity * dt);
    const ex = rng.normal();
    const ey = rng.normal();
    nx += ((ex * sd) / (R_EARTH * Math.cos(ny / DEG))) * DEG;
    ny += ((ey * sd) / R_EARTH) * DEG;
  }
  if (nx < DOMAIN.lon0 || nx > DOMAIN.lon1 || ny < DOMAIN.lat0 || ny > DOMAIN.lat1) {
    return { lon: nx, lat: ny, fate: Fate.LeftMap, frac: 1 };
  }
  if (land.at(nx, ny) !== 0) {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < BEACH_BISECTIONS; i++) {
      const mid = 0.5 * (lo + hi);
      if (land.at(lon + (nx - lon) * mid, lat + (ny - lat) * mid) !== 0) hi = mid;
      else lo = mid;
    }
    return { lon: lon + (nx - lon) * hi, lat: lat + (ny - lat) * hi, fate: Fate.Beached, frac: hi };
  }
  return { lon: nx, lat: ny, fate: Fate.AtSea, frac: 1 };
}

export interface RunSettings {
  lon: number;
  lat: number;
  /** Release time as a (fractional) day index. */
  start: number;
  days: number;
  bottles: number;
  /** Each bottle draws its wind factor uniformly from [min, max]. Bottle 0 gets the middle. */
  windFactor: { min: number; max: number };
  stokes: number;
  diffusivity: number;
  /** Random flight for every bottle but the best guess (optional). */
  flight?: Flight;
  seed: number;
  /** Positions are kept every this many steps (default 6, i.e. every 6 hours). */
  recordEvery?: number;
}

export interface RunResult {
  settings: RunSettings;
  /** Number of recorded instants (including the release). */
  frames: number;
  /** Hours between recorded instants. */
  frameHours: number;
  /** positions[b][2*i], positions[b][2*i+1] = lon, lat of bottle b at frame i (frozen once it stops). */
  positions: Float32Array[];
  fate: Uint8Array;
  /** Day index (fractional) when the bottle beached or left the map; NaN while at sea. */
  endTime: Float64Array;
  /** 1 + country index of the coast where it beached, else 0. */
  country: Uint8Array;
  windFactor: Float64Array;
  /** Distance travelled along the path (m). */
  pathLength: Float64Array;
}

/**
 * Release `bottles` bottles together and follow them. Bottle 0 is the "best guess":
 * no random walk and the middle wind factor. Calls onProgress(fraction) now and then.
 */
export function simulate(
  f: FieldSeries,
  land: LandRaster,
  s: RunSettings,
  onProgress?: (fraction: number) => void,
): RunResult {
  const recordEvery = s.recordEvery ?? 6;
  const steps = Math.round((s.days * 86400) / STEP_SECONDS);
  const frames = Math.floor(steps / recordEvery) + 1;
  const rng = new Random(s.seed);
  const n = s.bottles;
  const positions: Float32Array[] = [];
  const fate = new Uint8Array(n);
  const endTime = new Float64Array(n).fill(Number.NaN);
  const country = new Uint8Array(n);
  const windFactor = new Float64Array(n);
  const pathLength = new Float64Array(n);
  const lon = new Float64Array(n).fill(s.lon);
  const lat = new Float64Array(n).fill(s.lat);
  const params: DriftParams[] = [];
  const flights: ({ f: Flight; state: FlightState } | null)[] = [];
  for (let b = 0; b < n; b++) {
    const w =
      b === 0
        ? 0.5 * (s.windFactor.min + s.windFactor.max)
        : s.windFactor.min + rng.next() * (s.windFactor.max - s.windFactor.min);
    windFactor[b] = w;
    params.push({ windFactor: w, stokes: s.stokes, diffusivity: b === 0 ? 0 : s.diffusivity });
    // Start each extra velocity from its long-run spread, so the cloud grows steadily from day 0.
    flights.push(
      b > 0 && s.flight && s.flight.sigma > 0
        ? { f: s.flight, state: { u: s.flight.sigma * rng.normal(), v: s.flight.sigma * rng.normal() } }
        : null,
    );
    const pos = new Float32Array(frames * 2);
    pos[0] = s.lon;
    pos[1] = s.lat;
    positions.push(pos);
  }
  const startLand = land.at(s.lon, s.lat);
  if (startLand !== 0) {
    fate.fill(Fate.Beached);
    endTime.fill(s.start);
    country.fill(startLand);
  }
  const h = STEP_SECONDS / 86400;
  for (let k = 0; k < steps; k++) {
    const t = s.start + k * h;
    for (let b = 0; b < n; b++) {
      if (fate[b] !== Fate.AtSea) continue;
      const x = lon[b] as number;
      const y = lat[b] as number;
      const r = step(
        f,
        land,
        x,
        y,
        t,
        params[b] as DriftParams,
        b === 0 ? null : rng,
        STEP_SECONDS,
        flights[b] ?? null,
      );
      pathLength[b] = (pathLength[b] as number) + approxDistance(x, y, r.lon, r.lat);
      lon[b] = r.lon;
      lat[b] = r.lat;
      if (r.fate !== Fate.AtSea) {
        fate[b] = r.fate;
        endTime[b] = t + r.frac * h;
        if (r.fate === Fate.Beached) country[b] = land.at(r.lon, r.lat);
      }
    }
    if ((k + 1) % recordEvery === 0) {
      const i = (k + 1) / recordEvery;
      for (let b = 0; b < n; b++) {
        const pos = positions[b] as Float32Array;
        pos[2 * i] = lon[b] as number;
        pos[2 * i + 1] = lat[b] as number;
      }
    }
    if (onProgress && k % 240 === 0) onProgress(k / steps);
  }
  onProgress?.(1);
  return {
    settings: s,
    frames,
    frameHours: (recordEvery * STEP_SECONDS) / 3600,
    positions,
    fate,
    endTime,
    country,
    windFactor,
    pathLength,
  };
}

/** Distance in metres for a short hop (equirectangular, plenty for one-hour steps). */
function approxDistance(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const k = Math.cos((lat1 + lat2) / 2 / DEG);
  const dx = ((lon2 - lon1) / DEG) * k;
  const dy = (lat2 - lat1) / DEG;
  return R_EARTH * Math.sqrt(dx * dx + dy * dy);
}
