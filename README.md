# Albero Genealogico – Famiglia Caramaschi

Interactive family tree web app for the Caramaschi family. Single self-contained
HTML file (vanilla JS, no build step). Everyone opens the same link and edits one
shared tree stored in the cloud.

## Live sites

- **Cloudflare Pages (the real one): https://famiglia-caramaschi.pages.dev/**
- GitHub Pages: https://teocara.github.io/Family-tree/ — read-only mirror
- Netlify: https://ornate-cheesecake-283c5a.netlify.app/ — read-only mirror

All three serve the same `index.html`, but only Cloudflare runs the `/api/tree`
Function. On the other two the API is missing, so the page shows the last
committed backup and says the cloud is unreachable. Send relatives the
Cloudflare link.

## How the pieces fit together

```
   Browser (index.html)  ──edit & Save──►  /api/tree  ──►  Cloudflare D1
        ▲                                   (Pages Function)      │
        │ auto-deploy on push                                     │ daily backup
        │                                                         ▼
   GitHub repo (teocara/Family-tree)  ◄──────────────  albero-famiglia.json
        │
        ├─► Cloudflare Pages  (hosting + API + database)
        ├─► GitHub Pages      (static mirror)
        └─► Netlify           (static mirror)
```

- **Cloudflare D1** — stores the tree. Table `trees` (`id TEXT PK`, `data TEXT`
  holding JSON, `updated_at TEXT`). Row id: `famiglia-principale`.
- **Pages Function** (`functions/api/tree.js`) — the only thing that touches the
  database. Same origin as the page, so there is no CORS and **no API key in the
  client at all**. It rejects any write that is not shaped like a tree.
- **GitHub** — source of truth for the code + daily data backups.

## Files

- `index.html` — the entire app (UI, layout engine, cloud sync).
- `functions/api/tree.js` — Pages Function backing `/api/tree` (GET / PUT).
- `schema.sql` — D1 table definition.
- `wrangler.toml` — Pages + D1 binding. Holds the D1 `database_id`.
- `albero-famiglia.json` — daily snapshot of the tree data (auto-committed).
  Also the fallback tree shown when the cloud cannot be reached.
- `.github/workflows/backup.yml` — GitHub Action, runs daily at 02:00 UTC +
  manual trigger; fetches the tree and commits the JSON. It validates the
  response first and refuses to overwrite a good backup with an empty or
  half-empty one.
- `backup.sh` — manual on-demand backup; reads `TREE_API_URL` from `.env`.
- `.env` — gitignored, never commit. See `.env.example`.

> Note: a working copy also lives at `../famiglia-caramaschi.html` on the
> original author's desktop. When editing `index.html`, keep that copy in sync.

## First-time Cloudflare setup

```bash
npx wrangler login
npx wrangler d1 create famiglia-caramaschi     # paste the id into wrangler.toml
npx wrangler d1 execute famiglia-caramaschi --remote --file=schema.sql
```

Then create a Pages project connected to this repo (build command: none, output
directory: `/`), and bind the D1 database to it as **`DB`** under
*Settings → Functions → D1 database bindings*.

Load the existing tree into the fresh database:

```bash
python3 -c "import json;print(json.dumps({'data':json.load(open('albero-famiglia.json'))}))" \
  | curl -X PUT https://famiglia-caramaschi.pages.dev/api/tree \
         -H 'Content-Type: application/json' --data-binary @-
```

Finally add a repository secret `TREE_API_URL` =
`https://famiglia-caramaschi.pages.dev/api/tree` so the backup Action can reach it.

## API

| Request | Response |
|---|---|
| `GET /api/tree` | `{exists:true, data, updated_at}` or `{exists:false}` |
| `GET /api/tree?meta=1` | `{exists:true, updated_at}` or `{exists:false}` |
| `PUT /api/tree` | body `{data:{persons,unions}}` → `{exists:true, updated_at}` |

Writes are open to anyone who can reach the URL, matching how the app has always
worked. The server stamps `updated_at` itself, and the app uses it to warn
before one person's save overwrites another's.

## Local development

```bash
npx wrangler d1 execute famiglia-caramaschi --local --file=schema.sql
npx wrangler pages dev .
```

## Layout engine (auto-layout rules)

The tree positions everyone automatically (people can also be dragged; manual
positions are saved per-person and always win). Current rules:

1. **Strict generations** — oldest generation on top (row 0); every child sits
   exactly one row below their parents; spouses share their partner's row.
   A married-in spouse is pulled down to their partner's generation, never
   floats to the top.
2. **Partners adjacent** — couples are glued side-by-side (tight gap).
3. **Siblings contiguous & compact** — each generation row is packed to the
   minimum spacing so siblings/cousins sit as close as possible without
   overlapping. Connector lines are allowed to stretch.
4. **Centered** — parents are centered over the midpoint of their children;
   the whole tree is centered in the viewport.

`↺ Riordina` clears all manual positions, re-applies the auto-layout, and saves
to the cloud for everyone.

## Mobile

On phones the top bar, hint chips and help button are hidden — the tree fills
the screen. A single floating **💾 Salva** button (bottom-right) saves changes
to the shared cloud. Pinch to zoom, drag to pan, tap a person to add relatives.

## Editing / deploying

Edit `index.html`, commit, and push to `main`. Both live sites redeploy
automatically. No build step. Validate the inline JS parses before pushing:

```sh
node -e "const fs=require('fs');new Function(fs.readFileSync('index.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1]);console.log('OK')"
```
