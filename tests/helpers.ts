import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

import { decodeFieldYear, FieldSeries, type FieldYear } from '../src/core/fields.ts';
import { LandRaster } from '../src/core/land.ts';
import type { Manifest } from '../src/data/load.ts';

const DATA = new URL('../public/data/', import.meta.url);

export function manifest(): Manifest & { years: (Manifest['years'][number] & { content_sha256: string })[] } {
  return JSON.parse(readFileSync(new URL('manifest.json', DATA), 'utf8')) as ReturnType<typeof manifest>;
}

let cachedYears: FieldYear[] | null = null;

export function yearBytes(file: string): Uint8Array {
  const b = readFileSync(new URL(`fields/${file}`, DATA));
  return b[0] === 0x1f && b[1] === 0x8b ? gunzipSync(b) : b;
}

export function sha256(b: Uint8Array): string {
  return createHash('sha256').update(b).digest('hex');
}

export function bundledYears(): FieldYear[] {
  cachedYears ??= manifest().years.map((y) => decodeFieldYear(yearBytes(y.file)));
  return cachedYears;
}

export function bundledSeries(): FieldSeries {
  return new FieldSeries(bundledYears());
}

export function land(): LandRaster {
  return new LandRaster(readFileSync(new URL('land.bin', DATA)));
}

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- typed JSON fixture
export function fixture<T>(name: string): T {
  return JSON.parse(readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8')) as T;
}

/** A field year with the same value everywhere, for exact checks. */
export function uniformYear(
  values: [number, number, number, number, number, number],
  opts: {
    day0?: number;
    ndays?: number;
    nx?: number;
    ny?: number;
    lon0?: number;
    lat0?: number;
    step?: number;
  } = {},
): FieldYear {
  const nx = opts.nx ?? 193;
  const ny = opts.ny ?? 69;
  const ndays = opts.ndays ?? 400;
  const scales = [2e-4, 2e-4, 2e-4, 2e-4, 1e-2, 1e-2].map((s) => Math.fround(s));
  const q = values.map((v, i) => new Int16Array(ndays * nx * ny).fill(Math.round(v / (scales[i] as number))));
  return {
    nx,
    ny,
    lon0: opts.lon0 ?? -6,
    lat0: opts.lat0 ?? 30,
    step: opts.step ?? 0.25,
    day0: opts.day0 ?? 0,
    ndays,
    scales,
    q,
  };
}

/** The value a uniformYear really stores for variable i (after quantisation). */
export function stored(v: number, i: number): number {
  const sc = Math.fround([2e-4, 2e-4, 2e-4, 2e-4, 1e-2, 1e-2][i] as number);
  return Math.round(v / sc) * sc;
}
