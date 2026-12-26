/**
 * Map view maths: an equirectangular projection whose east-west scale is the cosine
 * of the view's centre latitude, so shapes look right in the middle of the view.
 */
export interface View {
  /** Centre of the view. */
  lon: number;
  lat: number;
  /** Pixels per degree of latitude. */
  scale: number;
  width: number;
  height: number;
}

export function kx(v: View): number {
  return Math.cos((v.lat * Math.PI) / 180);
}

export function toScreen(v: View, lon: number, lat: number): [number, number] {
  return [v.width / 2 + (lon - v.lon) * v.scale * kx(v), v.height / 2 - (lat - v.lat) * v.scale];
}

export function toLonLat(v: View, x: number, y: number): [number, number] {
  return [v.lon + (x - v.width / 2) / (v.scale * kx(v)), v.lat - (y - v.height / 2) / v.scale];
}

/** View that fits a lon/lat box with some padding (fraction of the size). */
export function fitBox(
  box: { lon0: number; lon1: number; lat0: number; lat1: number },
  width: number,
  height: number,
  pad = 0.04,
): View {
  const lat = (box.lat0 + box.lat1) / 2;
  const lon = (box.lon0 + box.lon1) / 2;
  const k = Math.cos((lat * Math.PI) / 180);
  const sx = (width * (1 - 2 * pad)) / ((box.lon1 - box.lon0) * k);
  const sy = (height * (1 - 2 * pad)) / (box.lat1 - box.lat0);
  return { lon, lat, scale: Math.min(sx, sy), width, height };
}

/** Zoom by `factor` keeping the point under (x, y) fixed. */
export function zoomAt(v: View, x: number, y: number, factor: number, min = 8, max = 2000): View {
  const [lon, lat] = toLonLat(v, x, y);
  const scale = Math.min(max, Math.max(min, v.scale * factor));
  // Solve for the new centre so that (lon, lat) stays under (x, y): latitude first,
  // because the east-west scale depends on the centre latitude.
  const clat = lat + (y - v.height / 2) / scale;
  const nv = { ...v, scale, lat: clat };
  return { ...nv, lon: lon - (x - v.width / 2) / (scale * kx(nv)) };
}

/** Move the view by a screen offset. */
export function pan(v: View, dx: number, dy: number): View {
  return { ...v, lon: v.lon - dx / (v.scale * kx(v)), lat: v.lat + dy / v.scale };
}

/** Keep the centre inside a box so the map cannot be dragged away. */
export function clampView(v: View, box: { lon0: number; lon1: number; lat0: number; lat1: number }): View {
  return {
    ...v,
    lon: Math.min(box.lon1, Math.max(box.lon0, v.lon)),
    lat: Math.min(box.lat1, Math.max(box.lat0, v.lat)),
  };
}
