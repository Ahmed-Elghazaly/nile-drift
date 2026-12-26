/**
 * Daily surface fields packed by scripts/pack_fields.py (format described there and
 * in docs/DATA.md): ocean current, Stokes drift and 10 m wind on a 0.25 degree grid.
 */

export const VARS = ['uo', 'vo', 'usd', 'vsd', 'u10', 'v10'] as const;
export type VarName = (typeof VARS)[number];

export interface FieldYear {
  nx: number;
  ny: number;
  lon0: number;
  lat0: number;
  step: number;
  /** Day index (days since 1993-01-01) of the first day in the file. */
  day0: number;
  ndays: number;
  /** Physical value = q * scale, per variable. */
  scales: number[];
  /** Per variable: ndays * ny * nx quantised values, day-major then row (south first). */
  q: Int16Array[];
}

const HEADER_BYTES = 64;

/** Decode one year from its (already gunzipped) bytes. */
export function decodeFieldYear(buf: ArrayBuffer | Uint8Array): FieldYear {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = String.fromCharCode(bytes[0] ?? 0, bytes[1] ?? 0, bytes[2] ?? 0, bytes[3] ?? 0);
  if (magic !== 'NDF1') throw new Error('Not a packed field file');
  const version = view.getUint32(4, true);
  if (version !== 1) throw new Error(`Unsupported field file version ${version}`);
  const nx = view.getUint32(8, true);
  const ny = view.getUint32(12, true);
  const nvars = view.getUint32(16, true);
  const lon0 = view.getFloat64(20, true);
  const lat0 = view.getFloat64(28, true);
  const step = view.getFloat64(36, true);
  const day0 = view.getInt32(44, true);
  const ndays = view.getUint32(48, true);
  if (nvars !== VARS.length) throw new Error(`Expected ${VARS.length} variables, found ${nvars}`);
  const scales: number[] = [];
  for (let v = 0; v < nvars; v++) scales.push(view.getFloat32(HEADER_BYTES + 4 * v, true));
  const n = ndays * ny * nx;
  const plane = nx * ny;
  let p = HEADER_BYTES + 4 * nvars;
  if (bytes.byteLength < p + nvars * 2 * n) throw new Error('Field file is truncated');
  const q: Int16Array[] = [];
  for (let v = 0; v < nvars; v++) {
    const lo = bytes.subarray(p, p + n);
    const hi = bytes.subarray(p + n, p + 2 * n);
    p += 2 * n;
    const out = new Int16Array(n);
    // Undo the byte planes and the day-to-day differences (int16 wrap-around arithmetic).
    for (let i = 0; i < plane; i++) out[i] = (((lo[i] as number) | ((hi[i] as number) << 8)) << 16) >> 16;
    for (let i = plane; i < n; i++) {
      const d = (((lo[i] as number) | ((hi[i] as number) << 8)) << 16) >> 16;
      out[i] = (((out[i - plane] as number) + d) << 16) >> 16;
    }
    q.push(out);
  }
  return { nx, ny, lon0, lat0, step, day0, ndays, scales, q };
}

/** Values of all six variables at one place and time. */
export interface Sample {
  uo: number;
  vo: number;
  usd: number;
  vsd: number;
  u10: number;
  v10: number;
}

/**
 * A run of consecutive years. Sampling is bilinear in space and linear in time
 * between daily means, which sit at noon UTC of their day. Outside the loaded days
 * the first or last day is used as is; callers keep runs inside the loaded days.
 */
export class FieldSeries {
  readonly nx: number;
  readonly ny: number;
  readonly lon0: number;
  readonly lat0: number;
  readonly step: number;
  readonly day0: number;
  readonly ndays: number;
  private readonly years: FieldYear[];
  private readonly scales: number[];

  constructor(years: FieldYear[]) {
    if (years.length === 0) throw new Error('No field data');
    const sorted = [...years].sort((a, b) => a.day0 - b.day0);
    const first = sorted[0] as FieldYear;
    for (let i = 1; i < sorted.length; i++) {
      const a = sorted[i - 1] as FieldYear;
      const b = sorted[i] as FieldYear;
      if (b.day0 !== a.day0 + a.ndays) throw new Error('Field years must be consecutive');
      if (b.nx !== a.nx || b.ny !== a.ny || b.lon0 !== a.lon0 || b.lat0 !== a.lat0 || b.step !== a.step) {
        throw new Error('Field years use different grids');
      }
    }
    this.years = sorted;
    this.nx = first.nx;
    this.ny = first.ny;
    this.lon0 = first.lon0;
    this.lat0 = first.lat0;
    this.step = first.step;
    this.day0 = first.day0;
    this.ndays = sorted.reduce((s, y) => s + y.ndays, 0);
    this.scales = first.scales;
  }

  /** First and last moment (day index, fractional) that are covered by data on both sides. */
  get span(): { start: number; end: number } {
    return { start: this.day0 + 0.5, end: this.day0 + this.ndays - 0.5 };
  }

  private dayArrays(k: number): { year: FieldYear; offset: number } {
    let kk = k;
    for (const y of this.years) {
      if (kk < y.ndays) return { year: y, offset: kk * this.nx * this.ny };
      kk -= y.ndays;
    }
    const last = this.years[this.years.length - 1] as FieldYear;
    return { year: last, offset: (last.ndays - 1) * this.nx * this.ny };
  }

  /** Sample every variable at (lon, lat) and time t (fractional day index). Writes into out. */
  sample(lon: number, lat: number, t: number, out: Float64Array): void {
    const x = (lon - this.lon0) / this.step;
    const y = (lat - this.lat0) / this.step;
    const i = Math.min(Math.max(Math.floor(x), 0), this.nx - 2);
    const j = Math.min(Math.max(Math.floor(y), 0), this.ny - 2);
    const fx = Math.min(Math.max(x - i, 0), 1);
    const fy = Math.min(Math.max(y - j, 0), 1);
    const s = Math.min(Math.max(t - 0.5 - this.day0, 0), this.ndays - 1);
    const k = Math.min(Math.floor(s), this.ndays - 2);
    const ft = s - k;
    const a = this.dayArrays(k);
    const b = this.dayArrays(k + 1);
    const nx = this.nx;
    const c00 = j * nx + i;
    const c10 = c00 + 1;
    const c01 = c00 + nx;
    const c11 = c01 + 1;
    for (let v = 0; v < 6; v++) {
      const sc = this.scales[v] as number;
      const qa = a.year.q[v] as Int16Array;
      const qb = b.year.q[v] as Int16Array;
      const oa = a.offset;
      const ob = b.offset;
      const va =
        ((qa[oa + c00] as number) * sc * (1 - fx) + (qa[oa + c10] as number) * sc * fx) * (1 - fy) +
        ((qa[oa + c01] as number) * sc * (1 - fx) + (qa[oa + c11] as number) * sc * fx) * fy;
      const vb =
        ((qb[ob + c00] as number) * sc * (1 - fx) + (qb[ob + c10] as number) * sc * fx) * (1 - fy) +
        ((qb[ob + c01] as number) * sc * (1 - fx) + (qb[ob + c11] as number) * sc * fx) * fy;
      out[v] = va * (1 - ft) + vb * ft;
    }
  }
}
