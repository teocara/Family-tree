// A local copy of the site for the tests: static files, plus the database
// functions answered by `rpc(name, args) → {status, body}`. The page is pointed
// here instead of at Supabase.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
// where the address of the database is written: now, and in the old single page
const CONFIG = ['js/config.js', 'index.html'];

export async function serve({ root, rpc = () => ({ status: 404, body: { message: 'not_found' } }) }) {
  let url = '';
  const server = createServer(async (req, res) => {
    const send = (status, type, body) => { res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body); };
    try {
      const path = decodeURIComponent(new URL(req.url, 'http://local').pathname);
      if (path.startsWith('/rest/v1/rpc/')) {
        const chunks = []; for await (const c of req) chunks.push(c);
        const { status, body } = await rpc(path.slice('/rest/v1/rpc/'.length), JSON.parse(Buffer.concat(chunks).toString() || '{}'));
        return send(status, 'application/json', JSON.stringify(body ?? null));
      }
      const name = normalize(path === '/' ? 'index.html' : path.slice(1));
      if (name.split(sep)[0] === '..') return send(403, 'text/plain', 'forbidden');
      let body = await readFile(join(root, name)).catch(() => null);
      if (body === null) return send(404, 'text/plain', 'not found');
      if (CONFIG.includes(name.split(sep).join('/')))
        body = body.toString().replace(/(const SUPABASE_URL = )"[^"]*"/, (_, start) => start + JSON.stringify(url));
      send(200, TYPES[extname(name)] || 'application/octet-stream', body);
    } catch (e) {
      console.error(e);
      send(500, 'text/plain', 'test server error');
    }
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  url = `http://127.0.0.1:${server.address().port}`;
  return { url, close: () => new Promise(ok => { server.close(ok); server.closeAllConnections(); }) };
}
