// Tiny static file server with CORS, for the sandboxed-frame test of the artifact
// build (an opaque-origin frame fetches the page's own files cross-origin).
// Usage: node scripts/serve-static.mjs DIR PORT
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const [dir = 'dist-artifact', port = '4174'] = process.argv.slice(2);
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
};

createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname)).replace(
    /^(\.\.[/\\])+/,
    '',
  );
  const file = join(dir, path === '/' ? 'index.html' : path);
  try {
    const st = statSync(file);
    res.writeHead(200, {
      'content-type': types[extname(file)] ?? 'application/octet-stream',
      'content-length': st.size,
      'access-control-allow-origin': '*',
    });
    createReadStream(file).pipe(res);
  } catch {
    res.writeHead(404, { 'access-control-allow-origin': '*' });
    res.end('not found');
  }
}).listen(Number(port), () => {
  console.info(`serving ${dir} on http://localhost:${port}`);
});
