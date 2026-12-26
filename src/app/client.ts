/**
 * Talks to the simulation worker, or runs the engine on the page when a worker
 * cannot start (some sandboxed frames refuse them).
 */
import type { RunResult, RunSettings } from '../core/model.ts';
import type { Manifest } from '../data/load.ts';
import { Engine, type EngineEvents } from './engine.ts';
import type { Request, Response } from './protocol.ts';

type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never;

export interface Client {
  readonly mode: 'worker' | 'page';
  init(): Promise<Manifest>;
  run(s: RunSettings, ev?: EngineEvents): Promise<RunResult>;
  current(day: number): Promise<{ u: Float32Array; v: Float32Array; nx: number; ny: number }>;
}

class PageClient implements Client {
  readonly mode = 'page';
  private readonly engine: Engine;
  constructor(base: URL) {
    this.engine = new Engine(base);
  }
  async init(): Promise<Manifest> {
    return (await this.engine.init()).manifest;
  }
  run(s: RunSettings, ev?: EngineEvents): Promise<RunResult> {
    return this.engine.run(s, ev);
  }
  current(day: number): Promise<{ u: Float32Array; v: Float32Array; nx: number; ny: number }> {
    return this.engine.currentSnapshot(day);
  }
}

class WorkerClient implements Client {
  readonly mode = 'worker';
  private next = 1;
  private readonly waiting = new Map<
    number,
    { resolve: (r: Response) => void; reject: (e: Error) => void; ev?: EngineEvents }
  >();

  private readonly worker: Worker;
  private readonly base: URL;

  constructor(worker: Worker, base: URL) {
    this.worker = worker;
    this.base = base;
    worker.onerror = () => {
      for (const w of this.waiting.values()) w.reject(new Error('The worker stopped'));
      this.waiting.clear();
    };
    worker.onmessage = (e: MessageEvent<Response>) => {
      const m = e.data;
      const w = this.waiting.get(m.id);
      if (!w) return;
      if (m.type === 'loading') w.ev?.loading?.(m.what, m.received, m.total);
      else if (m.type === 'progress') w.ev?.progress?.(m.fraction);
      else {
        this.waiting.delete(m.id);
        if (m.type === 'error') w.reject(new Error(m.message));
        else w.resolve(m);
      }
    };
  }

  private send(req: WithoutId<Request>, ev?: EngineEvents): Promise<Response> {
    const id = this.next++;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, ev ? { resolve, reject, ev } : { resolve, reject });
      this.worker.postMessage({ ...req, id });
    });
  }

  async init(): Promise<Manifest> {
    const r = await this.send({ type: 'init', base: this.base.href });
    if (r.type !== 'ready') throw new Error('Unexpected reply');
    return r.manifest;
  }

  async run(s: RunSettings, ev?: EngineEvents): Promise<RunResult> {
    const r = await this.send({ type: 'run', settings: s }, ev);
    if (r.type !== 'result') throw new Error('Unexpected reply');
    return r.result;
  }

  async current(day: number): Promise<{ u: Float32Array; v: Float32Array; nx: number; ny: number }> {
    const r = await this.send({ type: 'current', day });
    if (r.type !== 'current') throw new Error('Unexpected reply');
    return { u: r.u, v: r.v, nx: r.nx, ny: r.ny };
  }
}

/** Start the worker if possible; fall back to the page if it fails to answer. */
export async function connect(base: URL): Promise<{ client: Client; manifest: Manifest }> {
  try {
    // Kept literally as new Worker(new URL(...)) so that Vite bundles the worker.
    const worker = new Worker(new URL('../worker.ts', import.meta.url), { type: 'module' });
    const client = new WorkerClient(worker, base);
    const manifest = await Promise.race([
      client.init(),
      new Promise<never>((_, reject) =>
        setTimeout(() => {
          reject(new Error('Worker did not answer'));
        }, 15000),
      ),
    ]);
    return { client, manifest };
  } catch (err) {
    console.warn('Running the simulation on the page:', err);
    const client = new PageClient(base);
    return { client, manifest: await client.init() };
  }
}
