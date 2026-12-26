import type { RunResult, RunSettings } from '../core/model.ts';
import type { Manifest } from '../data/load.ts';

export type Request =
  | { type: 'init'; id: number; base: string }
  | { type: 'run'; id: number; settings: RunSettings }
  | { type: 'current'; id: number; day: number };

export type Response =
  | { type: 'ready'; id: number; manifest: Manifest }
  | { type: 'loading'; id: number; what: string; received: number; total: number | null }
  | { type: 'progress'; id: number; fraction: number }
  | { type: 'result'; id: number; result: RunResult }
  | { type: 'current'; id: number; u: Float32Array; v: Float32Array; nx: number; ny: number }
  | { type: 'error'; id: number; message: string };
