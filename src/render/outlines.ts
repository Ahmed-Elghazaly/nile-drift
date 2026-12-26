/** Country outlines written by scripts/build_land.py, decoded into lon/lat rings. */
export interface Outline {
  name: string;
  iso: string;
  rings: Float32Array[];
}

interface Packed {
  scale: number;
  countries: { name: string; iso: string; rings: number[][] }[];
}

export function decodeOutlines(json: unknown): Outline[] {
  const p = json as Packed;
  return p.countries.map((c) => ({
    name: c.name,
    iso: c.iso,
    rings: c.rings.map((d) => {
      const out = new Float32Array(d.length);
      let x = 0;
      let y = 0;
      for (let i = 0; i < d.length; i += 2) {
        x += d[i] as number;
        y += d[i + 1] as number;
        out[i] = x / p.scale;
        out[i + 1] = y / p.scale;
      }
      return out;
    }),
  }));
}
