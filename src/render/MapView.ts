/**
 * The map: sea coloured by current speed, moving streaks that follow the current,
 * land and borders, the bottles, and optionally a real drifter's track.
 */
import { DOMAIN } from '../core/constants.ts';
import { Fate, type RunResult } from '../core/model.ts';
import type { Outline } from './outlines.ts';
import { PALETTE, speedColour } from './palette.ts';
import { clampView, fitBox, pan, toLonLat, toScreen, zoomAt, type View } from './view.ts';

export interface CurrentGrid {
  u: Float32Array;
  v: Float32Array;
  nx: number;
  ny: number;
  lon0: number;
  lat0: number;
  step: number;
}

export interface DrifterOverlay {
  /** lon, lat pairs of the real track, one per 6 hours. */
  real: Float32Array;
  /** lon, lat pairs of the model's track from the same start. */
  model: Float32Array | null;
  /** How many points of each to draw. */
  upto: number;
}

export interface MapCallbacks {
  /** A tap on the map that was not a drag. */
  tap: (lon: number, lat: number) => void;
}

const EAST_MED = { lon0: 24.5, lon1: 36.5, lat0: 30.6, lat1: 37.6 };

export class MapView {
  private readonly ctx: CanvasRenderingContext2D;
  private view: View;
  private dpr = 1;
  private base: HTMLCanvasElement;
  private streaks: HTMLCanvasElement;
  private baseDirty = true;
  private current: CurrentGrid | null = null;
  private particles: Float32Array = new Float32Array(0);
  private ages: Uint16Array = new Uint16Array(0);
  private result: RunResult | null = null;
  private frame = 0;
  private release: [number, number] | null = null;
  private drifter: DrifterOverlay | null = null;
  private showStreaks = true;
  private raf = 0;
  private readonly reducedMotion: boolean;

  private readonly canvas: HTMLCanvasElement;
  private readonly outlines: Outline[];
  private readonly cb: MapCallbacks;

  constructor(canvas: HTMLCanvasElement, outlines: Outline[], cb: MapCallbacks) {
    this.canvas = canvas;
    this.outlines = outlines;
    this.cb = cb;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is not available');
    this.ctx = ctx;
    this.base = document.createElement('canvas');
    this.streaks = document.createElement('canvas');
    this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.view = fitBox(EAST_MED, 800, 500);
    this.resize();
    new ResizeObserver(() => {
      this.resize();
    }).observe(canvas);
    this.bindInput();
    this.loop();
  }

  /** Current view, for tests and links. */
  get currentView(): View {
    return this.view;
  }

  fitEast(): void {
    this.view = fitBox(EAST_MED, this.view.width, this.view.height);
    this.invalidate();
  }

  fitAll(): void {
    this.view = fitBox(DOMAIN, this.view.width, this.view.height, 0.01);
    this.invalidate();
  }

  zoom(factor: number): void {
    this.view = zoomAt(this.view, this.view.width / 2, this.view.height / 2, factor);
    this.invalidate();
  }

  setCurrent(c: CurrentGrid | null): void {
    this.current = c;
    this.baseDirty = true;
  }

  setStreaks(on: boolean): void {
    this.showStreaks = on;
    if (!on) this.streaks.getContext('2d')?.clearRect(0, 0, this.streaks.width, this.streaks.height);
  }

  setRelease(p: [number, number] | null): void {
    this.release = p;
  }

  setResult(r: RunResult | null): void {
    this.result = r;
    this.frame = 0;
  }

  setFrame(i: number): void {
    this.frame = i;
  }

  setDrifter(d: DrifterOverlay | null): void {
    this.drifter = d;
  }

  /** Fit the view around a set of lon/lat pairs. */
  fitPoints(pts: Float32Array): void {
    let lon0 = Infinity;
    let lon1 = -Infinity;
    let lat0 = Infinity;
    let lat1 = -Infinity;
    for (let i = 0; i < pts.length; i += 2) {
      lon0 = Math.min(lon0, pts[i] as number);
      lon1 = Math.max(lon1, pts[i] as number);
      lat0 = Math.min(lat0, pts[i + 1] as number);
      lat1 = Math.max(lat1, pts[i + 1] as number);
    }
    const padLon = Math.max(0.6, (lon1 - lon0) * 0.25);
    const padLat = Math.max(0.45, (lat1 - lat0) * 0.25);
    this.view = fitBox(
      { lon0: lon0 - padLon, lon1: lon1 + padLon, lat0: lat0 - padLat, lat1: lat1 + padLat },
      this.view.width,
      this.view.height,
    );
    this.invalidate();
  }

  private invalidate(): void {
    this.view = clampView(this.view, DOMAIN);
    this.baseDirty = true;
    this.streaks.getContext('2d')?.clearRect(0, 0, this.streaks.width, this.streaks.height);
    this.seedParticles();
  }

  private resize(): void {
    const r = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width));
    const h = Math.max(1, Math.round(r.height));
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const c of [this.canvas, this.base, this.streaks]) {
      c.width = Math.round(w * this.dpr);
      c.height = Math.round(h * this.dpr);
    }
    const first = this.view.width === 800 && this.view.height === 500;
    this.view = first ? fitBox(EAST_MED, w, h) : { ...this.view, width: w, height: h };
    this.invalidate();
  }

  private bindInput(): void {
    const c = this.canvas;
    const pointers = new Map<number, { x: number; y: number }>();
    let moved = 0;
    let pinch: number | null = null;
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      moved = 0;
    });
    c.addEventListener('pointermove', (e) => {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
        p.x = e.offsetX;
        p.y = e.offsetY;
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch) this.view = zoomAt(this.view, (a.x + b.x) / 2, (a.y + b.y) / 2, d / pinch);
        pinch = d;
        moved += 10;
        this.invalidate();
        return;
      }
      const dx = e.offsetX - p.x;
      const dy = e.offsetY - p.y;
      moved += Math.abs(dx) + Math.abs(dy);
      p.x = e.offsetX;
      p.y = e.offsetY;
      if (moved > 4) {
        this.view = pan(this.view, dx, dy);
        this.invalidate();
      }
    });
    const end = (e: PointerEvent): void => {
      const had = pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (had && pointers.size === 0 && moved <= 4 && e.type === 'pointerup') {
        const [lon, lat] = toLonLat(this.view, e.offsetX, e.offsetY);
        this.cb.tap(lon, lat);
      }
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.view = zoomAt(this.view, e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.0015));
        this.invalidate();
      },
      { passive: false },
    );
    c.addEventListener('keydown', (e) => {
      const step = 60;
      const moves: Record<string, [number, number]> = {
        ArrowLeft: [step, 0],
        ArrowRight: [-step, 0],
        ArrowUp: [0, step],
        ArrowDown: [0, -step],
      };
      const m = moves[e.key];
      if (m) {
        this.view = pan(this.view, m[0], m[1]);
        this.invalidate();
        e.preventDefault();
      } else if (e.key === '+' || e.key === '=') this.zoom(1.25);
      else if (e.key === '-') this.zoom(0.8);
    });
  }

  private seedParticles(): void {
    const n = Math.round(Math.min(2400, (this.view.width * this.view.height) / 260));
    this.particles = new Float32Array(n * 2);
    this.ages = new Uint16Array(n);
    for (let i = 0; i < n; i++) this.respawn(i, Math.floor(Math.random() * 80));
  }

  private respawn(i: number, age = 0): void {
    const [lon, lat] = toLonLat(this.view, Math.random() * this.view.width, Math.random() * this.view.height);
    this.particles[2 * i] = lon;
    this.particles[2 * i + 1] = lat;
    this.ages[i] = age;
  }

  private sampleCurrent(lon: number, lat: number): [number, number] | null {
    const c = this.current;
    if (!c) return null;
    const x = (lon - c.lon0) / c.step;
    const y = (lat - c.lat0) / c.step;
    const i = Math.floor(x);
    const j = Math.floor(y);
    if (i < 0 || j < 0 || i >= c.nx - 1 || j >= c.ny - 1) return null;
    const fx = x - i;
    const fy = y - j;
    const k = j * c.nx + i;
    const bl = (a: Float32Array): number =>
      ((a[k] as number) * (1 - fx) + (a[k + 1] as number) * fx) * (1 - fy) +
      ((a[k + c.nx] as number) * (1 - fx) + (a[k + c.nx + 1] as number) * fx) * fy;
    return [bl(c.u), bl(c.v)];
  }

  private drawBase(): void {
    const g = this.base.getContext('2d');
    if (!g) return;
    const v = this.view;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.fillStyle = PALETTE.outside;
    g.fillRect(0, 0, v.width, v.height);
    const [dx0, dy0] = toScreen(v, DOMAIN.lon0, DOMAIN.lat1);
    const [dx1, dy1] = toScreen(v, DOMAIN.lon1, DOMAIN.lat0);
    g.fillStyle = PALETTE.seaDeep;
    g.fillRect(dx0, dy0, dx1 - dx0, dy1 - dy0);
    g.save();
    g.beginPath();
    g.rect(dx0, dy0, dx1 - dx0, dy1 - dy0);
    g.clip();
    const c = this.current;
    if (c) {
      // Current speed as a smooth picture at the grid's own resolution.
      const img = new ImageData(c.nx, c.ny);
      for (let j = 0; j < c.ny; j++)
        for (let i = 0; i < c.nx; i++) {
          const k = j * c.nx + i;
          const s = Math.hypot(c.u[k] as number, c.v[k] as number);
          const [r, gg, b] = speedColour(s);
          const o = ((c.ny - 1 - j) * c.nx + i) * 4;
          img.data[o] = r;
          img.data[o + 1] = gg;
          img.data[o + 2] = b;
          img.data[o + 3] = 255;
        }
      const tmp = document.createElement('canvas');
      tmp.width = c.nx;
      tmp.height = c.ny;
      tmp.getContext('2d')?.putImageData(img, 0, 0);
      const [x0, y1] = toScreen(v, c.lon0 - c.step / 2, c.lat0 - c.step / 2);
      const [x1, y0] = toScreen(v, c.lon0 + (c.nx - 0.5) * c.step, c.lat0 + (c.ny - 0.5) * c.step);
      g.imageSmoothingEnabled = true;
      g.drawImage(tmp, x0, y0, x1 - x0, y1 - y0);
    }
    g.restore();
    g.fillStyle = PALETTE.land;
    g.strokeStyle = PALETTE.border;
    g.lineWidth = 0.8;
    for (const o of this.outlines) {
      g.beginPath();
      for (const ring of o.rings) {
        for (let i = 0; i < ring.length; i += 2) {
          const [x, y] = toScreen(v, ring[i] as number, ring[i + 1] as number);
          if (i === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.closePath();
      }
      g.fill('evenodd');
      g.stroke();
    }
    this.baseDirty = false;
  }

  private stepStreaks(): void {
    const g = this.streaks.getContext('2d');
    if (!g || !this.current) return;
    const v = this.view;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.globalCompositeOperation = 'destination-in';
    g.fillStyle = 'rgba(0,0,0,0.92)';
    g.fillRect(0, 0, v.width, v.height);
    g.globalCompositeOperation = 'source-over';
    g.strokeStyle = PALETTE.streak;
    g.lineWidth = 1;
    g.beginPath();
    // A streak moves 6 hours of current per frame at 1 px per km, scaled to the zoom.
    const dt = 3 * 3600 * Math.min(4, Math.max(0.5, 40 / v.scale));
    const n = this.ages.length;
    for (let i = 0; i < n; i++) {
      const lon = this.particles[2 * i] as number;
      const lat = this.particles[2 * i + 1] as number;
      const w = this.sampleCurrent(lon, lat);
      const age = (this.ages[i] as number) + 1;
      if (!w || age > 90) {
        this.respawn(i);
        continue;
      }
      const nlon = lon + (w[0] * dt) / (111_320 * Math.cos((lat * Math.PI) / 180));
      const nlat = lat + (w[1] * dt) / 111_320;
      const [x0, y0] = toScreen(v, lon, lat);
      const [x1, y1] = toScreen(v, nlon, nlat);
      if (x1 < 0 || y1 < 0 || x1 > v.width || y1 > v.height) {
        this.respawn(i);
        continue;
      }
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      this.particles[2 * i] = nlon;
      this.particles[2 * i + 1] = nlat;
      this.ages[i] = age;
    }
    g.stroke();
  }

  private loop = (): void => {
    this.raf = requestAnimationFrame(this.loop);
    this.draw();
  };

  stop(): void {
    cancelAnimationFrame(this.raf);
  }

  draw(): void {
    if (this.baseDirty) this.drawBase();
    const g = this.ctx;
    const v = this.view;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.base, 0, 0);
    if (this.showStreaks && !this.reducedMotion) {
      this.stepStreaks();
      g.drawImage(this.streaks, 0, 0);
    }
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawLabels(g, v);
    if (this.drifter) this.drawDrifter(g, v, this.drifter);
    if (this.result) this.drawBottles(g, v, this.result);
    if (this.release) this.drawRelease(g, v, this.release);
  }

  private drawLabels(g: CanvasRenderingContext2D, v: View): void {
    const labels: [string, number, number][] = [
      ['Mediterranean Sea', 27.2, 33.6],
      ['Aegean Sea', 25.0, 38.6],
      ['Levantine Sea', 32.4, 33.2],
      ['Ionian Sea', 18.6, 37.2],
      ['Tyrrhenian Sea', 12.0, 40.0],
      ['Black Sea', 34.0, 43.3],
    ];
    g.font = '600 12px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillStyle = 'rgba(210, 235, 255, 0.55)';
    for (const [t, lon, lat] of labels) {
      const [x, y] = toScreen(v, lon, lat);
      if (x > 30 && y > 14 && x < v.width - 30 && y < v.height - 8) g.fillText(t, x, y);
    }
  }

  private drawRelease(g: CanvasRenderingContext2D, v: View, p: [number, number]): void {
    const [x, y] = toScreen(v, p[0], p[1]);
    g.strokeStyle = PALETTE.release;
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(x, y, 9, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = PALETTE.release;
    g.beginPath();
    g.arc(x, y, 3, 0, Math.PI * 2);
    g.fill();
  }

  private drawBottles(g: CanvasRenderingContext2D, v: View, r: RunResult): void {
    const i = Math.min(this.frame, r.frames - 1);
    const tFrame = r.settings.start + (i * r.frameHours) / 24;
    // Washed-up bottles first, as small pink diamonds on the coast.
    g.fillStyle = PALETTE.bottleBeached;
    for (let b = 1; b < r.fate.length; b++) {
      const end = r.endTime[b] as number;
      if (r.fate[b] !== Fate.Beached || !(end <= tFrame)) continue;
      const p = r.positions[b] as Float32Array;
      const [x, y] = toScreen(v, p[2 * i] as number, p[2 * i + 1] as number);
      g.beginPath();
      g.moveTo(x, y - 3.2);
      g.lineTo(x + 3.2, y);
      g.lineTo(x, y + 3.2);
      g.lineTo(x - 3.2, y);
      g.fill();
    }
    g.fillStyle = PALETTE.bottle;
    g.globalAlpha = 0.85;
    for (let b = 1; b < r.fate.length; b++) {
      const end = r.endTime[b] as number;
      if (!Number.isNaN(end) && end <= tFrame) continue;
      const p = r.positions[b] as Float32Array;
      const [x, y] = toScreen(v, p[2 * i] as number, p[2 * i + 1] as number);
      g.fillRect(x - 1.6, y - 1.6, 3.2, 3.2);
    }
    g.globalAlpha = 1;
    // The best-guess bottle: its whole path so far, and a larger marker.
    const p0 = r.positions[0] as Float32Array;
    g.strokeStyle = PALETTE.best;
    g.lineWidth = 2;
    g.beginPath();
    for (let k = 0; k <= i; k++) {
      const [x, y] = toScreen(v, p0[2 * k] as number, p0[2 * k + 1] as number);
      if (k === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
    const [bx, by] = toScreen(v, p0[2 * i] as number, p0[2 * i + 1] as number);
    g.fillStyle = PALETTE.best;
    g.strokeStyle = PALETTE.seaDeep;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(bx, by, 5.5, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }

  private drawDrifter(g: CanvasRenderingContext2D, v: View, d: DrifterOverlay): void {
    const line = (pts: Float32Array, colour: string, dash: number[]): void => {
      const n = Math.min(d.upto, pts.length / 2);
      g.strokeStyle = colour;
      g.lineWidth = 2.5;
      g.setLineDash(dash);
      g.beginPath();
      for (let k = 0; k < n; k++) {
        const [x, y] = toScreen(v, pts[2 * k] as number, pts[2 * k + 1] as number);
        if (k === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
      g.setLineDash([]);
      if (n > 0) {
        const [x, y] = toScreen(v, pts[2 * (n - 1)] as number, pts[2 * (n - 1) + 1] as number);
        g.fillStyle = colour;
        g.beginPath();
        g.arc(x, y, 5, 0, Math.PI * 2);
        g.fill();
      }
    };
    line(d.real, PALETTE.drifter, []);
    if (d.model) line(d.model, PALETTE.drifterModel, [6, 4]);
  }
}
