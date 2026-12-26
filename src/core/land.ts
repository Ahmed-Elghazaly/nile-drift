/**
 * Land and coastline raster built by scripts/build_land.py from Natural Earth 10m
 * admin-0 countries: 1/120 degree cells, each 0 for sea or 1 + a country index.
 * Kept as run lengths per row and looked up by binary search, so it costs about
 * 130 kB instead of 11.7 MB.
 */
export class LandRaster {
  readonly nx: number;
  readonly ny: number;
  readonly res: number;
  readonly lon0: number;
  readonly lat0: number;
  private readonly rowStart: Uint32Array;
  private readonly values: Uint8Array;
  /** End column (exclusive) of each run. */
  private readonly ends: Uint16Array;

  constructor(buf: ArrayBuffer | Uint8Array) {
    const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const magic = String.fromCharCode(bytes[0] ?? 0, bytes[1] ?? 0, bytes[2] ?? 0, bytes[3] ?? 0);
    if (magic !== 'LND1') throw new Error('Not a land raster');
    this.nx = view.getUint32(4, true);
    this.ny = view.getUint32(8, true);
    this.res = view.getUint32(12, true);
    this.lon0 = view.getFloat64(16, true);
    this.lat0 = view.getFloat64(24, true);
    let p = 32;
    this.rowStart = new Uint32Array(this.ny + 1);
    for (let y = 0; y < this.ny; y++) this.rowStart[y] = view.getUint32(p + 4 * y, true);
    p += 4 * this.ny;
    const nruns = view.getUint32(p, true);
    p += 4;
    this.rowStart[this.ny] = nruns;
    this.values = new Uint8Array(nruns);
    this.ends = new Uint16Array(nruns);
    for (let y = 0; y < this.ny; y++) {
      let col = 0;
      for (let r = this.rowStart[y] as number; r < (this.rowStart[y + 1] as number); r++) {
        this.values[r] = bytes[p + 3 * r] as number;
        col += view.getUint16(p + 3 * r + 1, true);
        this.ends[r] = col;
      }
      if (col !== this.nx) throw new Error('Land raster row does not add up');
    }
  }

  /** 0 for sea, otherwise 1 + country index. Points off the raster count as sea. */
  at(lon: number, lat: number): number {
    const c = Math.floor((lon - this.lon0) * this.res);
    const r = Math.floor((lat - this.lat0) * this.res);
    if (c < 0 || c >= this.nx || r < 0 || r >= this.ny) return 0;
    let lo = this.rowStart[r] as number;
    let hi = (this.rowStart[r + 1] as number) - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((this.ends[mid] as number) <= c) lo = mid + 1;
      else hi = mid;
    }
    return this.values[lo] as number;
  }

  isLand(lon: number, lat: number): boolean {
    return this.at(lon, lat) !== 0;
  }

  /**
   * Nearest sea point to (lon, lat), searched outward ring by ring on the raster,
   * up to maxCells cells away. Returns the centre of that sea cell, or null.
   */
  nearestSea(lon: number, lat: number, maxCells = 120): { lon: number; lat: number } | null {
    if (!this.isLand(lon, lat)) return { lon, lat };
    const c0 = Math.floor((lon - this.lon0) * this.res);
    const r0 = Math.floor((lat - this.lat0) * this.res);
    const kx = Math.cos((lat * Math.PI) / 180);
    for (let ring = 1; ring <= maxCells; ring++) {
      let best: { lon: number; lat: number; d: number } | null = null;
      for (let dr = -ring; dr <= ring; dr++) {
        for (let dc = -ring; dc <= ring; dc++) {
          if (Math.max(Math.abs(dr), Math.abs(dc)) !== ring) continue;
          const cl = this.lon0 + (c0 + dc + 0.5) / this.res;
          const rl = this.lat0 + (r0 + dr + 0.5) / this.res;
          if (this.isLand(cl, rl)) continue;
          const d = (dc * kx) ** 2 + dr ** 2;
          if (!best || d < best.d) best = { lon: cl, lat: rl, d };
        }
      }
      if (best) return { lon: best.lon, lat: best.lat };
    }
    return null;
  }
}
