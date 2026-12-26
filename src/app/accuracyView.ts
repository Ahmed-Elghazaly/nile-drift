import accuracy from '../../docs/accuracy.json';

interface LeadStats {
  mean_km: number;
  median_km: number;
  p90_km: number;
  skill: number;
}

interface AccuracyFile {
  segments: Record<string, { n: number; drifters: number }>;
  chosen: { wind: number; stokes: number; K_m2_per_s: number };
  test: Record<string, Record<string, Record<string, LeadStats> & { beached_share?: number }>>;
  test_coverage: Record<string, Record<string, { inside50: number; inside90: number }>>;
}

const A = accuracy as unknown as AccuracyFile;

/** The accuracy figures on the page, straight from docs/accuracy.json. */
export function renderAccuracy(box: HTMLElement, method: HTMLElement): void {
  const un = A.test.undrogued;
  const chosen = un?.chosen;
  const still = un?.['stays put (baseline)'];
  const seg = A.segments['undrogued/test'];
  box.innerHTML = '';
  if (!chosen || !still || !seg) return;
  const km = (x: number | undefined): string => (x === undefined ? '?' : x.toFixed(0));
  const cards: [string, string, string][] = (['1', '3', '10'] as const).map((L) => [
    L === '1' ? '1 day' : `${L} days`,
    `${km(chosen[L]?.median_km)} km`,
    `typical miss; in that time a buoy typically moved ${km(still[L]?.median_km)} km from where it started`,
  ]);
  for (const [lead, miss, moved] of cards) {
    const d = document.createElement('div');
    d.className = 'card';
    const h = document.createElement('span');
    h.className = 'lead';
    h.textContent = `After ${lead}`;
    const big = document.createElement('b');
    big.textContent = miss;
    const s = document.createElement('small');
    s.textContent = moved;
    d.append(h, big, s);
    box.append(d);
  }
  const cov = A.test_coverage.undrogued?.['3'];
  if (cov) {
    const d = document.createElement('div');
    d.className = 'card';
    const h = document.createElement('span');
    h.className = 'lead';
    h.textContent = 'Spread of bottles';
    const big = document.createElement('b');
    big.textContent = `${Math.round(cov.inside90 * 100)}%`;
    const s = document.createElement('small');
    s.textContent = `of real buoys ended inside the area holding 90% of the simulated bottles after 3 days (ideal: 90%)`;
    d.append(h, big, s);
    box.append(d);
  }
  method.textContent =
    `${seg.n.toLocaleString('en')} ten-day stretches of ${seg.drifters} real buoys that had lost their sea anchor, ` +
    `2000 to 2021, never used to tune anything. The model starts at each buoy's position and time, and we measure ` +
    `how far apart they are later. A separate set of buoys was used to choose the settings. The model beats ` +
    `"the buoy stays where it was" at every lead, but not by much: no model on a 25 km daily grid can follow one ` +
    `bottle exactly for more than a day or two. What it does well is the spread, so read the cloud of bottles, ` +
    `not the single white one.`;
}
