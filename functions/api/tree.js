// Cloudflare Pages Function — the family tree's storage API, backed by D1.
//
// Routes (same origin as the page, so no CORS and no API key in the client):
//   GET  /api/tree          -> {exists:true, data, updated_at} | {exists:false}
//   GET  /api/tree?meta=1   -> {exists:true, updated_at}        | {exists:false}
//   PUT  /api/tree          -> {exists:true, updated_at}   body: {data:{persons,unions}}
//
// A non-2xx reply (or no reply at all) makes the page fall back to its local
// copy, so hosts without these Functions simply look like "cloud unreachable".

const TREE_ID = 'famiglia-principale';
const MAX_BYTES = 5 * 1024 * 1024;

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });

export async function onRequestGet({ request, env }) {
  const metaOnly = new URL(request.url).searchParams.has('meta');
  const sql = metaOnly
    ? 'SELECT updated_at FROM trees WHERE id = ?'
    : 'SELECT data, updated_at FROM trees WHERE id = ?';

  const row = await env.DB.prepare(sql).bind(TREE_ID).first();
  if (!row) return json({ exists: false });
  if (metaOnly) return json({ exists: true, updated_at: row.updated_at });

  let data;
  try {
    data = JSON.parse(row.data);
  } catch {
    return json({ error: 'stored tree is not valid JSON' }, 500);
  }
  return json({ exists: true, data, updated_at: row.updated_at });
}

export async function onRequestPut({ request, env }) {
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > MAX_BYTES) return json({ error: 'tree too large' }, 413);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'body is not valid JSON' }, 400);
  }

  // Reject anything that isn't shaped like a tree, so a malformed write can
  // never replace a good one.
  const tree = body && body.data;
  const badShape =
    !tree ||
    typeof tree !== 'object' ||
    Array.isArray(tree) ||
    typeof tree.persons !== 'object' ||
    tree.persons === null ||
    Array.isArray(tree.persons) ||
    !Array.isArray(tree.unions);
  if (badShape) {
    return json({ error: 'expected {data:{persons:{...},unions:[...]}}' }, 422);
  }

  const serialized = JSON.stringify(tree);
  if (serialized.length > MAX_BYTES) return json({ error: 'tree too large' }, 413);

  const updated_at = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO trees (id, data, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET data = excluded.data,
                                     updated_at = excluded.updated_at`
  )
    .bind(TREE_ID, serialized, updated_at)
    .run();

  return json({ exists: true, updated_at });
}
