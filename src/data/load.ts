/**
 * Loading the bundled data files. A normal build serves them as they are; the build
 * for Claude's page viewer (mode "artifact") wraps each binary file in JSON as base64,
 * because that host only serves text files beside the page.
 */

export interface Manifest {
  vars: string[];
  scale: number[];
  lon0: number;
  lat0: number;
  step: number;
  nx: number;
  ny: number;
  years: { year: number; file: string; day0: number; ndays: number; bytes: number; sha256: string }[];
}

const WRAPPED = import.meta.env.MODE === 'artifact';

export type Progress = (received: number, total: number | null) => void;

/** Fetch a data file (path relative to the data folder) as bytes, unwrapping and gunzipping as needed. */
export async function fetchData(base: URL, path: string, onProgress?: Progress): Promise<Uint8Array> {
  const url = new URL(WRAPPED && !path.endsWith('.json') ? `${path}.json` : path, base);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${path} (${res.status})`);
  let bytes = await readAll(res, onProgress);
  if (WRAPPED && !path.endsWith('.json')) {
    const wrapper = JSON.parse(new TextDecoder().decode(bytes)) as { base64: string };
    bytes = fromBase64(wrapper.base64);
  }
  // Field files are gzip inside; a server may already have unpacked them.
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = await gunzip(bytes);
  return bytes;
}

async function readAll(res: Response, onProgress?: Progress): Promise<Uint8Array> {
  const lenHeader = res.headers.get('content-length');
  const total = lenHeader ? Number(lenHeader) : null;
  if (!res.body || !onProgress) return new Uint8Array(await res.arrayBuffer());
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
    onProgress(received, total);
  }
  return concat(chunks, received);
}

function concat(chunks: Uint8Array[], size: number): Uint8Array {
  const out = new Uint8Array(size);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.byteLength;
  }
  return out;
}

export async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export function fromBase64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
