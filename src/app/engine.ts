/**
 * Owns the data and runs simulations. Used inside the Web Worker (src/worker.ts),
 * or directly on the page when a worker cannot start.
 */
import { decodeFieldYear, FieldSeries, type FieldYear } from '../core/fields.ts';
import { LandRaster } from '../core/land.ts';
import { simulate, type RunResult, type RunSettings } from '../core/model.ts';
import { fetchData, type Manifest } from '../data/load.ts';

export interface EngineEvents {
  loading?: (what: string, received: number, total: number | null) => void;
  progress?: (fraction: number) => void;
}

export class Engine {
  private manifest: Manifest | null = null;
  private land: LandRaster | null = null;
  private readonly years = new Map<number, FieldYear>();
  private readonly pending = new Map<number, Promise<FieldYear>>();

  private readonly base: URL;

  constructor(base: URL) {
    this.base = base;
  }

  async init(): Promise<{ manifest: Manifest }> {
    const [m, l] = await Promise.all([
      fetchData(this.base, 'manifest.json'),
      fetchData(this.base, 'land.bin'),
    ]);
    this.manifest = JSON.parse(new TextDecoder().decode(m)) as Manifest;
    this.land = new LandRaster(l);
    return { manifest: this.manifest };
  }

  private yearFile(year: number, ev?: EngineEvents): Promise<FieldYear> {
    const have = this.years.get(year);
    if (have) return Promise.resolve(have);
    const p = this.pending.get(year);
    if (p) return p;
    const entry = this.manifest?.years.find((y) => y.year === year);
    if (!entry) return Promise.reject(new Error(`No data for ${year}`));
    const job = fetchData(this.base, `fields/${entry.file}`, (r, t) =>
      ev?.loading?.(`${year}`, r, t ?? entry.bytes),
    ).then((bytes) => {
      const y = decodeFieldYear(bytes);
      this.years.set(year, y);
      this.pending.delete(year);
      return y;
    });
    this.pending.set(year, job);
    return job;
  }

  /** Field data covering day indices [from, to], loading years as needed. */
  async series(from: number, to: number, ev?: EngineEvents): Promise<FieldSeries> {
    const m = this.need();
    const ys = m.years.filter((y) => y.day0 + y.ndays > from && y.day0 <= to).map((y) => y.year);
    if (ys.length === 0) throw new Error('No data for those dates');
    const loaded = await Promise.all(ys.map((y) => this.yearFile(y, ev)));
    // Keep memory in check: drop years that this run does not use once more than three are held.
    if (this.years.size > 3)
      for (const y of [...this.years.keys()]) if (!ys.includes(y)) this.years.delete(y);
    return new FieldSeries(loaded);
  }

  async run(s: RunSettings, ev?: EngineEvents): Promise<RunResult> {
    const land = this.needLand();
    const f = await this.series(Math.floor(s.start - 1), Math.ceil(s.start + s.days + 1), ev);
    return simulate(f, land, s, ev?.progress);
  }

  /** Surface current (m/s) on the field grid for day index `day` (daily mean), for drawing. */
  async currentSnapshot(day: number): Promise<{ u: Float32Array; v: Float32Array; nx: number; ny: number }> {
    const f = await this.series(day, day);
    const nx = f.nx;
    const ny = f.ny;
    const u = new Float32Array(nx * ny);
    const v = new Float32Array(nx * ny);
    const out = new Float64Array(6);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        f.sample(f.lon0 + i * f.step, f.lat0 + j * f.step, Math.floor(day) + 0.5, out);
        u[j * nx + i] = out[0] as number;
        v[j * nx + i] = out[1] as number;
      }
    return { u, v, nx, ny };
  }

  landAt(lon: number, lat: number): number {
    return this.needLand().at(lon, lat);
  }

  nearestSea(lon: number, lat: number): { lon: number; lat: number } | null {
    return this.needLand().nearestSea(lon, lat);
  }

  private need(): Manifest {
    if (!this.manifest) throw new Error('Engine not ready');
    return this.manifest;
  }

  private needLand(): LandRaster {
    if (!this.land) throw new Error('Engine not ready');
    return this.land;
  }
}
