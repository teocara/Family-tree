// Filmed memories live in the private storage bucket "ricordi". This function
// checks the family password, then hands out a link to upload or watch one film.
// Deploy without JWT verification: the password is the check.
// The first family's films have no folder; every other family's are in "<tree id>/".
// A family with films cannot be deleted (has_films), but an upload link handed out
// just before a deletion still works after it and leaves a film nobody can reach.
const BASE = Deno.env.get('SUPABASE_URL')!;
const KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const BUCKET = 'ricordi';
const MAX_FILE = 50_000_000;
const HOME = 'famiglia-principale';
const TREE = /^(famiglia-principale|f-[0-9a-f]{16})$/;
// what randomUUID and EXT produce, optionally inside a family's folder
const FILM = /^(?:(famiglia-principale|f-[0-9a-f]{16})\/)?[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(mp4|mov|webm|3gp)$/;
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
    const id = q.p_id;
    // answered like an unknown tree
    if (typeof id !== 'string' || !TREE.test(id)) return reply({ message: 'wrong_password' }, 401);
    const checked = await api('/rest/v1/rpc/film_access', { p_id: id, p_password: String(q.p_password ?? '') });
    if (!checked.ok) {
      const wrong = (await checked.text()).includes('wrong_password');
      return wrong ? reply({ message: 'wrong_password' }, 401) : reply({ message: 'unavailable' }, 502);
    }
    const access: { see: boolean; add: boolean; max_bytes: number | null } = await checked.json();
    const folder = id === HOME ? '' : id;

    if (q.action === 'upload') {
      if (access.add !== true) return reply({ message: 'not_in_plan' }, 403);
      const ext = Object.hasOwn(EXT, q.mime) ? EXT[q.mime] : null, size = Number(q.size);
      if (!ext || !(size > 0)) return reply({ message: 'invalid_film' }, 400);
      if (size > MAX_FILE) return reply({ message: 'too_big' }, 413);
      const list = await api(`/storage/v1/object/list/${BUCKET}`, { prefix: folder, limit: 1000 });
      if (!list.ok) throw new Error('list ' + list.status);
      const all = await list.json();
      // the first family's listing also holds the other families' folders: they have no id
      const used = all.reduce((s: number, f: { id: string | null; metadata?: { size?: number } }) =>
        s + (f.id === null ? 0 : f.metadata?.size ?? 0), 0);
      // a listing cut short cannot be summed; a limit left null is no limit
      if (all.length >= 1000 || used + size > (access.max_bytes ?? Infinity)) return reply({ message: 'films_full' }, 507);
      const film = `${folder && folder + '/'}${crypto.randomUUID()}.${ext}`;
      const r = await api(`/storage/v1/object/upload/sign/${BUCKET}/${film}`, {});
      if (!r.ok) throw new Error('sign upload ' + r.status);
      return reply({ film, url: `${BASE}/storage/v1${(await r.json()).url}` });
    }
    if (q.action === 'watch') {
      if (access.see !== true) return reply({ message: 'not_in_plan' }, 403);
      const name = typeof q.film === 'string' ? q.film.match(FILM) : null;
      if (!name) return reply({ message: 'invalid_film' }, 400);
      // another family's film is answered like one that does not exist
      if ((name[1] ?? '') !== folder) return reply({ message: 'missing' }, 404);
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
