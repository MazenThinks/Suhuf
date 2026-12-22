// Serves the static export in `out/` the way Cloudflare Pages does, for end-to-end
// tests and local checks of a production build: `/ar` redirects to `/ar/`,
// `/ar/` serves `ar/index.html`, and unknown paths get `404.html` with status 404.
// Usage: node scripts/serve-out.mjs [dir]   (PORT defaults to 4173)
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';

const root = resolve(process.argv[2] ?? 'out');
const port = Number(process.env.PORT ?? 4173);

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.webmanifest': 'application/manifest+json',
};

function fileAt(path) {
  try {
    return statSync(path).isFile() ? path : null;
  } catch {
    return null;
  }
}

if (!fileAt(join(root, 'index.html'))) {
  console.error(`No static export in ${root}. Run "pnpm build" first.`);
  process.exit(1);
}

createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }

  const target = normalize(join(root, pathname));
  if (target !== root && !target.startsWith(root + sep)) {
    res.writeHead(403).end();
    return;
  }

  if (!pathname.endsWith('/') && !extname(pathname) && fileAt(join(target, 'index.html'))) {
    res.writeHead(308, { Location: `${pathname}/${url.search}` }).end();
    return;
  }

  const file = pathname.endsWith('/') ? fileAt(join(target, 'index.html')) : fileAt(target);
  if (file) {
    res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(res);
    return;
  }

  const notFound = fileAt(join(root, '404.html'));
  res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
  if (notFound) createReadStream(notFound).pipe(res);
  else res.end('Not found');
}).listen(port, () => {
  console.log(`Serving ${root} at http://localhost:${port}/`);
});
