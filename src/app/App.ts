import countriesJson from '../data/countries.json';
import { dayIndex, isoDate, niceDate } from '../core/dates.ts';
import { haversine } from '../core/geo.ts';
import { Fate, type RunResult, type RunSettings } from '../core/model.ts';
import { LandRaster } from '../core/land.ts';
import { outcome, spread } from '../core/stats.ts';
import { fetchData, type Manifest } from '../data/load.ts';
import { MapView } from '../render/MapView.ts';
import { decodeOutlines } from '../render/outlines.ts';
import { connect, type Client } from './client.ts';
import { BOTTLES, FITTED_FLIGHT, PLACES, percent, windRange, type BottleKind } from './presets.ts';
import { renderAccuracy } from './accuracyView.ts';
import { seasonNote } from './season.ts';

const COUNTRIES = countriesJson as { name: string; iso: string }[];

export function countryName(code: number): string {
  return COUNTRIES[code - 1]?.name ?? 'Unknown coast';
}

interface Buoy {
  id: number;
  kind: 'drogued' | 'undrogued';
  t0: number;
  /** lon, lat every 6 hours for 10 days (41 points). */
  track: number[];
}

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- typed DOM look-up by id
const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
};

export class App {
  private client!: Client;
  private manifest!: Manifest;
  private map!: MapView;
  private release: { lon: number; lat: number; label: string } = {
    lon: (PLACES[1] as (typeof PLACES)[number]).lon,
    lat: (PLACES[1] as (typeof PLACES)[number]).lat,
    label: (PLACES[1] as (typeof PLACES)[number]).label,
  };
  private kind: BottleKind = BOTTLES[0] as BottleKind;
  private result: RunResult | null = null;
  private playing = false;
  private lastTick = 0;
  private frameF = 0;
  private shownDay = -1;
  private mode: 'bottles' | 'buoys' = 'bottles';
  private buoys: Buoy[] = [];
  private buoyModel: Float32Array | null = null;
  private busy = false;
  private runId = 0;

  private readonly base: URL;
  private land: LandRaster | null = null;

  constructor(base: URL) {
    this.base = base;
  }

  async start(): Promise<void> {
    const [outlinesBytes, landBytes] = await Promise.all([
      fetchData(this.base, 'outlines.json'),
      fetchData(this.base, 'land.bin'),
    ]);
    this.land = new LandRaster(landBytes);
    const outlines = decodeOutlines(JSON.parse(new TextDecoder().decode(outlinesBytes)));
    this.map = new MapView($<HTMLCanvasElement>('map'), outlines, {
      tap: (lon, lat) => {
        this.onTap(lon, lat);
      },
    });
    this.bindMapButtons();
    this.loadingText('Starting the simulator…');
    const c = await connect(this.base);
    this.client = c.client;
    this.manifest = c.manifest;
    document.body.dataset.engine = this.client.mode;
    this.setupForm();
    renderAccuracy($('accuracy'), $('method'));
    try {
      const b = await fetchData(this.base, 'buoys.json');
      // Buoys that lost their sea anchor first: they are the ones that float like a bottle.
      this.buoys = (JSON.parse(new TextDecoder().decode(b)) as Buoy[]).sort(
        (p, q) => Number(p.kind === 'drogued') - Number(q.kind === 'drogued') || p.t0 - q.t0,
      );
    } catch {
      this.buoys = [];
    }
    this.setupBuoys();
    this.map.setRelease([this.release.lon, this.release.lat]);
    await this.showCurrent(this.startDay());
    $('loading').hidden = true;
    $<HTMLButtonElement>('run').disabled = false;
    this.setClock();
    requestAnimationFrame(this.tick);
    document.body.dataset.ready = 'true';
  }

  private loadingText(t: string, fraction?: number): void {
    $('loading-text').textContent = t;
    if (fraction !== undefined) $('loading-bar').style.width = `${Math.round(fraction * 100)}%`;
  }

  private bindMapButtons(): void {
    $('zoom-in').addEventListener('click', () => {
      this.map.zoom(1.4);
    });
    $('zoom-out').addEventListener('click', () => {
      this.map.zoom(1 / 1.4);
    });
    $('view-east').addEventListener('click', () => {
      this.map.fitEast();
    });
    $('view-all').addEventListener('click', () => {
      this.map.fitAll();
    });
    $<HTMLInputElement>('streaks').addEventListener('change', (e) => {
      this.map.setStreaks((e.target as HTMLInputElement).checked);
    });
    $('play').addEventListener('click', () => {
      this.togglePlay();
    });
    $<HTMLInputElement>('time').addEventListener('input', (e) => {
      this.playing = false;
      this.updatePlayButton();
      this.frameF = Number((e.target as HTMLInputElement).value);
      this.applyFrame();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === ' ' && document.activeElement === $('map')) {
        e.preventDefault();
        this.togglePlay();
      }
    });
  }

  /** First and last day a trip may start, given the data and the chosen length. */
  private dateRange(): { first: number; last: number } {
    const ys = this.manifest.years;
    const first = (ys[0] as Manifest['years'][number]).day0;
    const lastYear = ys[ys.length - 1] as Manifest['years'][number];
    const end = lastYear.day0 + lastYear.ndays - 1;
    const days = Number($<HTMLSelectElement>('days').value);
    return { first, last: Math.max(first, end - days - 1) };
  }

  private startDay(): number {
    const v = $<HTMLInputElement>('date').value;
    try {
      return dayIndex(v);
    } catch {
      return this.dateRange().first;
    }
  }

  private setupForm(): void {
    const places = $('places');
    places.innerHTML = '';
    for (const p of PLACES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = p.label;
      b.dataset.place = p.id;
      b.setAttribute('aria-pressed', String(p.label === this.release.label));
      b.addEventListener('click', () => {
        this.setRelease(p.lon, p.lat, p.label);
      });
      places.append(b);
    }
    const kinds = $('kinds');
    kinds.innerHTML = '';
    for (const k of BOTTLES) {
      const id = `kind-${k.id}`;
      const label = document.createElement('label');
      label.className = 'kind';
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'kind';
      input.id = id;
      input.value = k.id;
      input.checked = k.id === this.kind.id;
      input.addEventListener('change', () => {
        this.kind = k;
      });
      const text = document.createElement('span');
      const strong = document.createElement('b');
      strong.textContent = k.label;
      const range = document.createElement('em');
      range.textContent = ` · ${windRange(k)}`;
      const note = document.createElement('small');
      note.textContent = k.note;
      text.append(strong, range, note);
      label.append(input, text);
      kinds.append(label);
    }
    const date = $<HTMLInputElement>('date');
    const days = $<HTMLSelectElement>('days');
    const clampDate = (): void => {
      const r = this.dateRange();
      date.min = isoDate(r.first);
      date.max = isoDate(r.last);
      const d = this.startDay();
      if (d < r.first || d > r.last) date.value = isoDate(Math.min(Math.max(d, r.first), r.last));
    };
    // Default: 1 January of the first year on offer, a start from which the bottles travel for weeks.
    const firstYear = (this.manifest.years[0] as Manifest['years'][number]).year;
    date.value = `${firstYear}-01-01`;
    clampDate();
    days.addEventListener('change', clampDate);
    date.addEventListener('change', () => {
      clampDate();
      void this.showCurrent(this.startDay());
    });
    $('run').addEventListener('click', () => void this.run());
    this.updateWhere();
  }

  private setRelease(lon: number, lat: number, label: string): void {
    this.release = { lon, lat, label };
    this.map.setRelease([lon, lat]);
    for (const b of $('places').querySelectorAll('button')) {
      b.setAttribute('aria-pressed', String(b.textContent === label));
    }
    this.updateWhere();
  }

  private updateWhere(): void {
    const { lon, lat, label } = this.release;
    const ns = lat >= 0 ? 'N' : 'S';
    const ew = lon >= 0 ? 'E' : 'W';
    $('where').textContent =
      `${label}: ${Math.abs(lat).toFixed(3)}°${ns}, ${Math.abs(lon).toFixed(3)}°${ew}. Or tap anywhere on the sea.`;
  }

  private onTap(lon: number, lat: number): void {
    if (this.mode !== 'bottles' || this.busy) return;
    const sea = this.nearestSea(lon, lat);
    if (!sea) {
      $('status').textContent = 'That is too far inland. Tap the sea.';
      return;
    }
    this.setRelease(sea.lon, sea.lat, sea.moved ? 'Nearest sea' : 'Your spot');
    $('status').textContent = sea.moved
      ? 'That spot is on land, so the bottle goes in at the nearest sea.'
      : '';
  }

  private nearestSea(lon: number, lat: number): { lon: number; lat: number; moved: boolean } | null {
    if (lon < -6 || lon > 42 || lat < 30 || lat > 47 || !this.land) return null;
    if (this.land.at(lon, lat) === 0) return { lon, lat, moved: false };
    const s = this.land.nearestSea(lon, lat, 60);
    return s ? { ...s, moved: true } : null;
  }

  private settings(): RunSettings {
    const days = Number($<HTMLSelectElement>('days').value);
    const count = Number($<HTMLSelectElement>('count').value);
    const spreadOn = $<HTMLSelectElement>('spread').value === 'fitted';
    const base = {
      lon: this.release.lon,
      lat: this.release.lat,
      start: this.startDay(),
      days,
      bottles: count,
      windFactor: this.kind.windFactor,
      stokes: this.kind.stokes,
      diffusivity: 0,
      seed: 20_241_225,
    };
    return spreadOn ? { ...base, flight: FITTED_FLIGHT } : base;
  }

  private async run(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const id = ++this.runId;
    const runBtn = $<HTMLButtonElement>('run');
    runBtn.disabled = true;
    this.playing = false;
    this.updatePlayButton();
    const s = this.settings();
    const status = $('status');
    status.textContent = 'Getting the sea ready…';
    try {
      const r = await this.client.run(s, {
        loading: (what, received, total) => {
          const mb = (x: number): string => (x / 1e6).toFixed(1);
          status.textContent = total
            ? `Loading ${what} currents and winds: ${mb(received)} of ${mb(total)} MB`
            : `Loading ${what} currents and winds: ${mb(received)} MB`;
        },
        progress: (f) => {
          status.textContent = `Following ${s.bottles} bottles… ${Math.round(f * 100)}%`;
        },
      });
      if (id !== this.runId) return;
      this.result = r;
      this.map.setResult(r);
      const t = $<HTMLInputElement>('time');
      t.max = String(r.frames - 1);
      t.disabled = false;
      $<HTMLButtonElement>('play').disabled = false;
      this.frameF = 0;
      this.applyFrame();
      this.showResults(r);
      status.textContent = '';
      this.playing = true;
      this.updatePlayButton();
    } catch (err) {
      status.textContent = `Something went wrong: ${err instanceof Error ? err.message : String(err)}`;
    } finally {
      this.busy = false;
      runBtn.disabled = false;
    }
  }

  private showResults(r: RunResult): void {
    const o = outcome(r);
    const days = r.settings.days;
    const span = days === 365 ? 'a year' : `${days} days`;
    $('headline').textContent = `After ${span}, ${percent(o.beached / o.total, 0)} have washed up`;
    const place = PLACES.find((p) => p.lon === r.settings.lon && p.lat === r.settings.lat);
    const note = place && this.kind.id === 'glass' ? seasonNote(place.id, r.settings.start) : null;
    $('season').textContent = note ?? '';
    $('season').hidden = !note;
    const bars = $('bars');
    bars.innerHTML = '';
    const top = o.countries.slice(0, 6);
    const rest = o.countries.slice(6).reduce((s, c) => s + c.count, 0);
    const rows: { label: string; count: number; note: string }[] = top.map((c) => ({
      label: countryName(c.code),
      count: c.count,
      note: `median day ${Math.round(c.medianDays)}`,
    }));
    if (rest > 0) rows.push({ label: 'Other coasts', count: rest, note: '' });
    if (o.atSea > 0) rows.push({ label: 'Still at sea', count: o.atSea, note: '' });
    if (o.left > 0) rows.push({ label: 'Left the map', count: o.left, note: '' });
    for (const row of rows) {
      const div = document.createElement('div');
      div.className = row.label === 'Still at sea' ? 'bar sea' : 'bar';
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = row.label;
      const track = document.createElement('span');
      track.className = 'track';
      const fill = document.createElement('span');
      fill.style.width = `${(100 * row.count) / o.total}%`;
      track.append(fill);
      const val = document.createElement('span');
      val.className = 'val';
      val.textContent = percent(row.count / o.total, 0);
      const note = document.createElement('small');
      note.textContent = row.note;
      div.append(name, track, val, note);
      bars.append(div);
    }
    const facts = $('facts');
    facts.innerHTML = '';
    const sp = spread(r, r.frames - 1);
    const items: [string, string][] = [
      [
        'First bottle ashore',
        o.firstLandfallDays === null ? 'none yet' : `day ${Math.ceil(o.firstLandfallDays)}`,
      ],
      [
        'Half of those had landed by',
        o.medianLandfallDays === null ? '–' : `day ${Math.round(o.medianLandfallDays)}`,
      ],
      ['Wind on the bottle', windRange(this.kind)],
    ];
    if (sp)
      items.push(['Bottles still at sea', `half within ${Math.round(sp.r50km)} km of each other's centre`]);
    for (const [k, v] of items) {
      const dt = document.createElement('dt');
      dt.textContent = k;
      const dd = document.createElement('dd');
      dd.textContent = v;
      facts.append(dt, dd);
    }
    const fate = r.fate[0];
    const end = r.endTime[0] as number;
    const km = Math.round((r.pathLength[0] as number) / 1000);
    let best: string;
    if (fate === Fate.Beached) {
      best = `The white bottle, the single best guess, washed up in ${countryName(r.country[0] as number)} on day ${Math.ceil(end - r.settings.start)} (${niceDate(end)}) after drifting ${km} km.`;
    } else if (fate === Fate.LeftMap) {
      best = `The white bottle, the single best guess, left the map on day ${Math.ceil(end - r.settings.start)} after ${km} km.`;
    } else {
      best = `The white bottle, the single best guess, is still at sea after ${km} km.`;
    }
    $('best').textContent = best;
    $('results').hidden = false;
  }

  private togglePlay(): void {
    if (!this.result && !this.buoyModel) return;
    const max = Number($<HTMLInputElement>('time').max);
    if (!this.playing && this.frameF >= max) this.frameF = 0;
    this.playing = !this.playing;
    this.updatePlayButton();
  }

  private updatePlayButton(): void {
    const b = $('play');
    b.textContent = this.playing ? '❚❚' : '▶';
    b.setAttribute('aria-label', this.playing ? 'Pause' : 'Play');
  }

  private tick = (now: number): void => {
    requestAnimationFrame(this.tick);
    const dt = this.lastTick ? Math.min(0.1, (now - this.lastTick) / 1000) : 0;
    this.lastTick = now;
    if (!this.playing) return;
    const speed = Number($<HTMLSelectElement>('speed').value); // days per second
    const max = Number($<HTMLInputElement>('time').max);
    this.frameF = Math.min(max, this.frameF + (dt * speed * 24) / 6);
    if (this.frameF >= max) {
      this.playing = false;
      this.updatePlayButton();
    }
    this.applyFrame();
  };

  private applyFrame(): void {
    const i = Math.round(this.frameF);
    $<HTMLInputElement>('time').value = String(i);
    if (this.mode === 'buoys') {
      this.applyBuoyFrame(i);
      return;
    }
    this.map.setFrame(i);
    this.setClock();
    if (this.result) {
      const day = Math.floor(this.result.settings.start + (i * this.result.frameHours) / 24);
      if (day !== this.shownDay) void this.showCurrent(day);
    }
  }

  private setClock(): void {
    const clock = $('clock');
    if (this.mode === 'bottles' && this.result) {
      const r = this.result;
      const i = Math.round(this.frameF);
      const t = r.settings.start + (i * r.frameHours) / 24;
      const o = outcome(r, (i * r.frameHours) / 24);
      clock.textContent = `Day ${Math.floor((i * r.frameHours) / 24)} · ${niceDate(t)} · ${o.atSea} at sea, ${o.beached} ashore`;
    } else if (this.mode === 'bottles') {
      clock.textContent = `Currents on ${niceDate(this.startDay())}`;
    }
  }

  private async showCurrent(day: number): Promise<void> {
    this.shownDay = day;
    try {
      const c = await this.client.current(day);
      if (day !== this.shownDay) return;
      this.map.setCurrent({
        ...c,
        lon0: this.manifest.lon0,
        lat0: this.manifest.lat0,
        step: this.manifest.step,
      });
    } catch {
      this.map.setCurrent(null);
    }
  }

  // ----- real buoys -----

  private setupBuoys(): void {
    const tabB = $('tab-bottles');
    const tabR = $('tab-buoys');
    const set = (m: 'bottles' | 'buoys'): void => {
      this.mode = m;
      tabB.setAttribute('aria-selected', String(m === 'bottles'));
      tabR.setAttribute('aria-selected', String(m === 'buoys'));
      $('pane-bottles').hidden = m !== 'bottles';
      $('pane-buoys').hidden = m !== 'buoys';
      this.playing = false;
      this.updatePlayButton();
      if (m === 'bottles') {
        this.map.setDrifter(null);
        this.map.setResult(this.result);
        this.map.setRelease([this.release.lon, this.release.lat]);
        const t = $<HTMLInputElement>('time');
        t.max = String(this.result ? this.result.frames - 1 : 0);
        t.disabled = !this.result;
        $<HTMLButtonElement>('play').disabled = !this.result;
        this.frameF = 0;
        this.applyFrame();
      } else {
        this.map.setResult(null);
        this.map.setRelease(null);
        this.selectBuoy();
      }
    };
    tabB.addEventListener('click', () => {
      set('bottles');
    });
    tabR.addEventListener('click', () => {
      set('buoys');
    });
    const sel = $<HTMLSelectElement>('buoy');
    sel.innerHTML = '';
    this.buoys.forEach((b, i) => {
      const o = document.createElement('option');
      o.value = String(i);
      const where = describeStart(b.track[0] as number, b.track[1] as number);
      o.textContent = `${niceDate(b.t0)} · ${where} · ${b.kind === 'undrogued' ? 'no sea anchor' : 'with sea anchor'} (buoy ${b.id})`;
      sel.append(o);
    });
    sel.addEventListener('change', () => {
      this.selectBuoy();
    });
    $<HTMLButtonElement>('buoy-run').disabled = this.buoys.length === 0;
    $('buoy-run').addEventListener('click', () => void this.raceBuoy());
  }

  private currentBuoy(): Buoy | null {
    return this.buoys[Number($<HTMLSelectElement>('buoy').value)] ?? null;
  }

  private selectBuoy(): void {
    const b = this.currentBuoy();
    this.buoyModel = null;
    $('buoy-results').hidden = true;
    if (!b) return;
    const real = new Float32Array(b.track);
    this.map.setDrifter({ real, model: null, upto: real.length / 2 });
    this.map.fitPoints(real);
    void this.showCurrent(Math.floor(b.t0));
    const t = $<HTMLInputElement>('time');
    t.max = String(real.length / 2 - 1);
    t.disabled = true;
    $<HTMLButtonElement>('play').disabled = true;
    $('clock').textContent = `Buoy ${b.id} · ${niceDate(b.t0)} · 10 days`;
  }

  private async raceBuoy(): Promise<void> {
    const b = this.currentBuoy();
    if (!b || this.busy) return;
    this.busy = true;
    const btn = $<HTMLButtonElement>('buoy-run');
    btn.disabled = true;
    try {
      const kind = BOTTLES.find((k) => k.id === (b.kind === 'undrogued' ? 'drifter' : 'water')) as BottleKind;
      const r = await this.client.run({
        lon: b.track[0] as number,
        lat: b.track[1] as number,
        start: b.t0,
        days: 10,
        bottles: 1,
        windFactor: kind.windFactor,
        stokes: kind.stokes,
        diffusivity: 0,
        seed: 1,
      });
      this.buoyModel = r.positions[0] as Float32Array;
      const real = new Float32Array(b.track);
      this.map.fitPoints(new Float32Array([...b.track, ...this.buoyModel]));
      const rows = $('buoy-rows');
      rows.innerHTML = '';
      for (const d of [1, 2, 3, 5, 7, 10]) {
        const k = d * 4;
        const miss =
          haversine(
            real[2 * k] as number,
            real[2 * k + 1] as number,
            this.buoyModel[2 * k] as number,
            this.buoyModel[2 * k + 1] as number,
          ) / 1000;
        const moved =
          haversine(real[0] as number, real[1] as number, real[2 * k] as number, real[2 * k + 1] as number) /
          1000;
        const tr = document.createElement('tr');
        for (const text of [
          `${d} day${d > 1 ? 's' : ''}`,
          `${miss.toFixed(0)} km`,
          `${moved.toFixed(0)} km`,
        ]) {
          const td = document.createElement('td');
          td.textContent = text;
          tr.append(td);
        }
        rows.append(tr);
      }
      $('buoy-headline').textContent =
        b.kind === 'undrogued'
          ? 'Model set like a buoy without its sea anchor: current, waves and no extra wind'
          : 'Buoy still had its 15 m sea anchor, so the model uses the current alone';
      $('buoy-results').hidden = false;
      const t = $<HTMLInputElement>('time');
      t.max = String(real.length / 2 - 1);
      t.disabled = false;
      $<HTMLButtonElement>('play').disabled = false;
      this.frameF = 0;
      this.playing = true;
      this.updatePlayButton();
    } finally {
      this.busy = false;
      btn.disabled = false;
    }
  }

  private applyBuoyFrame(i: number): void {
    const b = this.currentBuoy();
    if (!b) return;
    const real = new Float32Array(b.track);
    this.map.setDrifter({ real, model: this.buoyModel, upto: i + 1 });
    const t = b.t0 + i / 4;
    $('clock').textContent = `Buoy ${b.id} · day ${Math.floor(i / 4)} · ${niceDate(t)}`;
    const day = Math.floor(t);
    if (day !== this.shownDay) void this.showCurrent(day);
  }
}

function describeStart(lon: number, lat: number): string {
  const ns = `${lat.toFixed(1)}°N`;
  const ew = `${lon.toFixed(1)}°E`;
  return `${ns} ${ew}`;
}
