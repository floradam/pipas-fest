// Minimal static file server for the Pipas Fest wedding site preview.
// Uses an absolute root path so it never calls process.cwd() (blocked by sandbox).
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = '/Users/floradamiano/Downloads/Claude-code-apps/pipas-fest';
const PORT = 4195;
const INDEX = 'index.html';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.json': 'application/json',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.ics': 'text/calendar; charset=utf-8',
  '.dmg': 'application/x-apple-diskimage',
};

// Ricevitore di prova per il form RSVP: in produzione lo sostituisce
// la funzione netlify/functions/rsvp.mjs che salva su Notion.
const RSVP_LOG = path.join(ROOT, '.claude', 'rsvp-dev-log.jsonl');
function devRsvp(req, res) {
  let raw = '';
  req.on('data', (c) => { raw += c; if (raw.length > 1e5) req.destroy(); });
  req.on('end', () => {
    let data;
    try { data = JSON.parse(raw); } catch { res.writeHead(400); return res.end('{"ok":false}'); }
    if (!data.name || !['si', 'no'].includes(data.attending)) { res.writeHead(400); return res.end('{"ok":false}'); }
    fs.appendFile(RSVP_LOG, JSON.stringify({ ...data, at: new Date().toISOString() }) + '\n', () => {});
    console.log('[RSVP di prova]', data);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end('{"ok":true}');
  });
}

// Se esiste .claude/notion.env (NOTION_TOKEN=...), il form scrive davvero su Notion
// passando dalla stessa funzione che girerà su Netlify. Il file si legge a ogni
// richiesta, quindi non serve riavviare il server dopo averlo creato.
const NOTION_ENV = path.join(ROOT, '.claude', 'notion.env');
function loadNotionEnv() {
  let txt;
  try { txt = fs.readFileSync(NOTION_ENV, 'utf8'); } catch { return false; }
  for (const line of txt.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && m[2]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
  return !!process.env.NOTION_TOKEN;
}
async function realRsvp(req, res) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  try {
    const { pathToFileURL } = require('url');
    const fn = (await import(pathToFileURL(path.join(ROOT, 'netlify/functions/rsvp.mjs')).href)).default;
    const r = await fn(new Request(`http://localhost:${PORT}/api/rsvp`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: Buffer.concat(chunks),
    }));
    const out = await r.text();
    console.log('[RSVP Notion]', r.status, out);
    res.writeHead(r.status, { 'Content-Type': 'application/json' });
    res.end(out);
  } catch (e) {
    console.error('[RSVP Notion] errore', e);
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end('{"ok":false}');
  }
}

const server = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url.split('?')[0] === '/api/rsvp') {
    return loadNotionEnv() ? realRsvp(req, res) : devRsvp(req, res);
  }
  let urlPath = decodeURIComponent(req.url.split('?')[0]);
  if (urlPath === '/' || urlPath === '') urlPath = '/' + INDEX;

  // Resolve safely inside ROOT to prevent path traversal.
  const resolved = path.normalize(path.join(ROOT, urlPath));
  if (!resolved.startsWith(ROOT) || resolved.startsWith(path.join(ROOT, '.claude'))) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(resolved, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(resolved).pipe(res);
  });
});

server.listen(PORT, () => {
  console.log(`Pipas Fest running at http://localhost:${PORT}/`);
});
