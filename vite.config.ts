import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { defineConfig, type Plugin } from 'vite';

/**
 * Production pages declare what they may load: only their own files. (The data are
 * all bundled, so nothing outside is ever fetched.) The build for Claude's page
 * viewer leaves this out, because the viewer's frame sets its own policy.
 */
function csp(): Plugin {
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "worker-src 'self' blob:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
  return {
    name: 'csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (html) =>
        html.replace(
          '<meta charset="utf-8" />',
          `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`,
        ),
    },
  };
}

/**
 * Claude's page viewer serves only text files beside the page, so the artifact build
 * wraps every binary data file as {"base64": "..."} in a .json file of the same name
 * plus ".json" (src/data/load.ts unwraps it).
 */
function wrapBinaries(outDir: string): Plugin {
  return {
    name: 'wrap-binaries',
    apply: 'build',
    closeBundle() {
      const walk = (dir: string): string[] =>
        readdirSync(dir).flatMap((f) => {
          const p = join(dir, f);
          return statSync(p).isDirectory() ? walk(p) : [p];
        });
      for (const p of walk(join(outDir, 'data'))) {
        if (p.endsWith('.bin') || p.endsWith('.ndf')) {
          writeFileSync(`${p}.json`, JSON.stringify({ base64: readFileSync(p).toString('base64') }));
          rmSync(p);
        }
      }
    },
  };
}

export default defineConfig(({ mode }) => ({
  // Relative base so the same build works at a domain root, under a GitHub Pages
  // sub-path, or inside a sandboxed preview frame.
  base: './',
  json: { stringify: true },
  plugins: mode === 'artifact' ? [wrapBinaries('dist-artifact')] : [csp()],
  worker: { format: 'es' },
  // The sandboxed-frame check (an opaque origin) fetches the page's own files cross-origin.
  preview: { cors: true },
  build: {
    target: 'es2022',
    sourcemap: mode !== 'artifact',
  },
}));
