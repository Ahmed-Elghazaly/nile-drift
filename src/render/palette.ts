/** Colours shared by the map and the page (keep in step with styles.css). */
export const PALETTE = {
  seaDeep: '#0b2a43',
  seaShallow: '#12405f',
  land: '#e9dcc0',
  /** Beyond the edge of the data: drawn plainly so it does not look like sea. */
  outside: '#d6c9ab',
  landEdge: '#b9a57d',
  border: 'rgba(120, 100, 70, 0.35)',
  streak: 'rgba(190, 230, 255, 0.55)',
  bottle: '#ffc94d',
  bottleBeached: '#ff5c8a',
  best: '#ffffff',
  release: '#ff5c8a',
  drifter: '#7cf0c2',
  drifterModel: '#ffc94d',
  label: '#0b2a43',
} as const;

/** Colour for a current speed (m/s) on the sea: deep blue for still water, lighter where it runs. */
export function speedColour(speed: number): [number, number, number] {
  const t = Math.min(1, speed / 0.5);
  const mix = (a: number, b: number): number => Math.round(a + (b - a) * t);
  return [mix(11, 30), mix(42, 104), mix(67, 140)];
}
