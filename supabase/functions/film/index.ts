// Filmed memories live in the private storage bucket "ricordi". This function
// checks the family password, then hands out a link to upload or watch one film.
// Deploy without JWT verification: the password is the check.
const BASE = Deno.env.get('SUPABASE_URL')!;
const KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const BUCKET = 'ricordi';
const MAX_FILE = 50_000_000;
const MAX_TOTAL = 900_000_000; // the free plan stores 1 GB
const EXT: Record<string, string> = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'video/3gpp': '3gp' };
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const api = (path: string, body: unknown) =>
  fetch(BASE + path, {
    method: 'POST',
    headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    if (req.method !== 'POST') return reply({ message: 'method' }, 405);
    const q = await req.json();
    const ok = await api('/rest/v1/rpc/get_tree_version', { p_id: String(q.p_id ?? ''), p_password: String(q.p_password ?? '') });
    if (!ok.ok) {
      const wrong = (await ok.text()).includes('wrong_password');
      return wrong ? reply({ message: 'wrong_password' }, 401) : reply({ message: 'unavailable' }, 502);
    }
    if (!(await ok.json())) return reply({ message: 'unknown_tree' }, 404);

    if (q.action === 'upload') {
      const ext = EXT[q.mime], size = Number(q.size);
      if (!ext || !(size > 0)) return reply({ message: 'invalid_film' }, 400);
      if (size > MAX_FILE) return reply({ message: 'too_big' }, 413);
      const list = await api(`/storage/v1/object/list/${BUCKET}`, { prefix: '', limit: 1000 });
      if (!list.ok) throw new Error('list ' + list.status);
      const all = await list.json();
      const used = all.reduce((s: number, f: { metadata?: { size?: number } }) => s + (f.metadata?.size ?? 0), 0);
      if (used + size > MAX_TOTAL || all.length >= 1000) return reply({ message: 'films_full' }, 507);
      const film = `${crypto.randomUUID()}.${ext}`;
      const r = await api(`/storage/v1/object/upload/sign/${BUCKET}/${film}`, {});
      if (!r.ok) throw new Error('sign upload ' + r.status);
      return reply({ film, url: `${BASE}/storage/v1${(await r.json()).url}` });
    }
    if (q.action === 'watch') {
      if (!/^[0-9a-f-]{36}\.(mp4|mov|webm|3gp)$/.test(q.film)) return reply({ message: 'invalid_film' }, 400);
      const r = await api(`/storage/v1/object/sign/${BUCKET}/${q.film}`, { expiresIn: 21600 });
      if (!r.ok) return reply({ message: 'missing' }, 404);
      return reply({ url: `${BASE}/storage/v1${(await r.json()).signedURL}` });
    }
    return reply({ message: 'action' }, 400);
  } catch (e) {
    console.error(e);
    return reply({ message: 'error' }, 500);
  }
});
