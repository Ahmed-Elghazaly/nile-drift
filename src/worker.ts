/// <reference lib="webworker" />
import { Engine } from './app/engine.ts';
import type { Request, Response } from './app/protocol.ts';

declare const self: DedicatedWorkerGlobalScope;

let engine: Engine | null = null;

function post(msg: Response, transfer: Transferable[] = []): void {
  self.postMessage(msg, transfer);
}

self.onmessage = async (e: MessageEvent<Request>) => {
  const m = e.data;
  try {
    if (m.type === 'init') {
      engine = new Engine(new URL(m.base));
      const r = await engine.init();
      post({ type: 'ready', id: m.id, manifest: r.manifest });
    } else if (!engine) {
      throw new Error('Worker not started');
    } else if (m.type === 'run') {
      const r = await engine.run(m.settings, {
        loading: (what, received, total) => {
          post({ type: 'loading', id: m.id, what, received, total });
        },
        progress: (fraction) => {
          post({ type: 'progress', id: m.id, fraction });
        },
      });
      post(
        { type: 'result', id: m.id, result: r },
        r.positions.map((p) => p.buffer),
      );
    } else {
      const c = await engine.currentSnapshot(m.day);
      post({ type: 'current', id: m.id, ...c }, [c.u.buffer, c.v.buffer]);
    }
  } catch (err) {
    post({ type: 'error', id: m.id, message: err instanceof Error ? err.message : String(err) });
  }
};
