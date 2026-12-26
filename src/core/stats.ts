import { haversine } from './geo.ts';
import { Fate, type RunResult } from './model.ts';

export interface CountryShare {
  code: number;
  count: number;
  share: number;
  /** Median days from release to washing up, for bottles that reached this country. */
  medianDays: number;
}

export interface Outcome {
  total: number;
  atSea: number;
  beached: number;
  left: number;
  /** Countries in order of how many bottles washed up there. */
  countries: CountryShare[];
  /** Days from release to the first bottle washing up, or null. */
  firstLandfallDays: number | null;
  /** Median days to wash up among the bottles that did, or null. */
  medianLandfallDays: number | null;
}

function median(xs: number[]): number {
  const a = [...xs].sort((p, q) => p - q);
  const m = a.length >> 1;
  return a.length % 2 ? (a[m] as number) : 0.5 * ((a[m - 1] as number) + (a[m] as number));
}

/** Where the bottles are by `atDay` days after release (default: the end of the run). */
export function outcome(r: RunResult, atDay = r.settings.days): Outcome {
  const tEnd = r.settings.start + atDay;
  const n = r.fate.length;
  let beached = 0;
  let left = 0;
  const per = new Map<number, number[]>();
  const times: number[] = [];
  for (let b = 0; b < n; b++) {
    const end = r.endTime[b] as number;
    const done = !Number.isNaN(end) && end <= tEnd + 1e-9;
    if (!done) continue;
    const days = end - r.settings.start;
    if (r.fate[b] === Fate.Beached) {
      beached++;
      times.push(days);
      const c = r.country[b] as number;
      const list = per.get(c) ?? [];
      list.push(days);
      per.set(c, list);
    } else if (r.fate[b] === Fate.LeftMap) left++;
  }
  const countries: CountryShare[] = [...per.entries()]
    .map(([code, ds]) => ({ code, count: ds.length, share: ds.length / n, medianDays: median(ds) }))
    .sort((a, b) => b.count - a.count || a.code - b.code);
  return {
    total: n,
    atSea: n - beached - left,
    beached,
    left,
    countries,
    firstLandfallDays: times.length ? Math.min(...times) : null,
    medianLandfallDays: times.length ? median(times) : null,
  };
}

/** Frame index for a time `day` days after release. */
export function frameAt(r: RunResult, day: number): number {
  return Math.max(0, Math.min(r.frames - 1, Math.round((day * 24) / r.frameHours)));
}

/** Position of bottle b at frame i. */
export function positionAt(r: RunResult, b: number, i: number): [number, number] {
  const p = r.positions[b] as Float32Array;
  return [p[2 * i] as number, p[2 * i + 1] as number];
}

export interface Spread {
  centreLon: number;
  centreLat: number;
  /** Radius (km) around the centre that holds half the bottles still at sea. */
  r50km: number;
  r90km: number;
  /** Distance (km) of that centre from the release point. */
  fromReleaseKm: number;
}

/** Size of the cloud of bottles still at sea at frame i, or null if none are. */
export function spread(r: RunResult, i: number): Spread | null {
  const tFrame = r.settings.start + (i * r.frameHours) / 24;
  const pts: [number, number][] = [];
  for (let b = 0; b < r.fate.length; b++) {
    const end = r.endTime[b] as number;
    if (!Number.isNaN(end) && end <= tFrame) continue;
    pts.push(positionAt(r, b, i));
  }
  if (pts.length === 0) return null;
  let sx = 0;
  let sy = 0;
  for (const [x, y] of pts) {
    sx += x;
    sy += y;
  }
  const cx = sx / pts.length;
  const cy = sy / pts.length;
  const d = pts.map(([x, y]) => haversine(cx, cy, x, y) / 1000).sort((a, b) => a - b);
  const q = (p: number): number => d[Math.min(d.length - 1, Math.floor(p * (d.length - 1) + 0.5))] as number;
  return {
    centreLon: cx,
    centreLat: cy,
    r50km: q(0.5),
    r90km: q(0.9),
    fromReleaseKm: haversine(r.settings.lon, r.settings.lat, cx, cy) / 1000,
  };
}
