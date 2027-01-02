# Albero Genealogico – Famiglia Caramaschi

Interactive family tree web app for the Caramaschi family. Single self-contained
HTML file (vanilla JS, no build step). Everyone opens the same link and edits one
shared tree stored in the cloud.

## Live site

- GitHub Pages: https://teocara.github.io/Family-tree/

It serves `index.html` and deploys on every push to `main`.

## How the pieces fit together

- **Supabase** stores the tree: table `trees` (`id text PK`, `data jsonb`,
  `updated_at`), row `famiglia-principale`. The web key cannot touch the table;
  it can only call functions that check the family password. The
  **publishable** key is safe to ship in the HTML; the secret/service key must
  never be committed.
- **GitHub Pages** hosts the static site. This repository is public: code only.

## Files

- `index.html` — the entire app (UI, layout engine, Supabase sync).
- `supabase/migrations/` — the database, in numbered steps: password, reading, saving and
  backups (`001`), then separate families, plans and invites (`002`).
- `.github/workflows/check-lock.yml` — daily check that nothing is readable
  without the password; it also keeps the free Supabase project awake.

## Backups

Every save first keeps the version it replaces in `family_private.history`
(last 300). To see them: `select n, updated_at from family_private.history
order by n desc`. `↓ Backup` in the app downloads a copy.

## Config (in `index.html`)

```js
const SUPABASE_URL = "https://czvjsuhsubhffostxhwm.supabase.co";
const SUPABASE_KEY = "sb_publishable_...";   // publishable key — safe in client
const TREE_ID      = "famiglia-principale";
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

Positions are shared by everyone. There is no automatic re-layout button: it put
in-laws without recorded parents beside the oldest ancestor.

**Century lines** are drawn from the birth years in the tree. Rows are generations,
not dates, so each line goes where the fewest dated people end up on the wrong
side.

## Privacy

For anyone who may still be living the app
keeps only the year of birth (`hideExactBirths()`).

## Family password

Seeing and saving the tree both need the family password. The page contains no
family data: it calls `get_tree()`, `get_tree_version()` and `save_tree()`, which
check the password in the database (`supabase/migrations/`). A bcrypt
hash and the text of the story page live in the private schema
`family_private`; the `trees` table is closed to the web key. The password and
family data must never be committed to a public repository.

## La mia linea and La nostra storia

`★ La mia linea` in a card's menu highlights that person and all recorded
ancestors (`showLine()`); it is a view only and is never saved. The story page
(`#storia`) is stored in `family_private.story`; its names link to people by id.

## Moving around the tree

Drag to move, pinch, scroll or double-tap to zoom. On a keyboard `+`, `−` and `0` zoom. Zoomed
out, cards show only names. To rearrange, hold a person down for half a second, then drag.

## Che parentela abbiamo?

`#parentela` tells how two people are related (`findBond()`): by blood through their nearest
ancestors in common, through a partner, or by the shortest way across the tree.

## Novità, Ricordi, Mappa dei luoghi

- `#novita`: `save_tree()` notes what each save changed in `family_private.news`; `get_news()`
  returns the last 100. A dot marks changes not yet seen on that device.
- `#ricordi`: short stories, saved with the person (`mem: [{id, t, by, at}]`) and added to the PDF.
- `#mappa`: drawn in the page, without any map service. Places and their text are in
  `family_private.places`; people appear by a place named in their note.

## Living people

They have a slightly green card (`findLiving()`). `alive: true/false` on a person, set with
"In vita?" in the edit window, wins over the guess from dates and generation.

## Phones

Up to 640 px wide the site opens on one family at a time ("Chi sei?"), with a bottom bar
and one question at a time to complete the tree. The chosen person is kept only on that
device. Answers are saved at once, on top of the latest saved tree.

## Video

`🎬` plays the family video. This repository is public, so the video file (`video-3.bin`) is encrypted
(AES-256-GCM); `get_video` hands out the key only with the family password. To replace the
video, encrypt the new one with a **new** key, add it under a **new** file name, and once it is
online update `file` and `key` in `family_private.video`.

## Saving at the same time

A save first loads what others have saved meanwhile and adds this device's changes to it
(`mergeTree`), so an old open page no longer overwrites newer work. If both changed the same
detail, the last one saved wins. Earlier versions are in `family_private.history`.

## Recordings

Memories can be recorded on the site (up to 5 minutes) or added from an audio file. The
recording goes to `family_private.voices`, readable only with the family password; the
memory holds its id in `a.v` and, once prepared, its transcript in `tr`. Whoever tells it can
share only the text: `a.h` hides the player, it does not lock the audio. Deleting a memory
leaves its recording in the private table, like the other backups.

Videos (up to 50 MB each; in all, what the family's plan allows) go to the private storage
bucket `ricordi`; the memory holds the file name in `a.s`. `supabase/functions/film` checks the
password and the plan, and hands out a link to upload one film, or to watch one for six hours.
Each family reaches only its own films: `<tree id>/<file>`, without a folder for the first.

New recordings are transcribed with `tools/transcribe.py` (see the notes in the file).

The first recording is a file instead: `a: {f, k}` holds the file name and its key. The file
(`voce-1.bin`) is encrypted like the video, and the key is stored only in the tree.
`a.m: 'video'` marks a filmed memory (`ricordo-2.bin`), kept the same way.

## PDF

`📕 PDF` builds a booklet (`buildBook()`) from the tree on screen and opens the
browser's print window, where it can be saved as a PDF. Nothing is uploaded.

## Adding people by message

"🎤 Messaggio" takes typed, pasted or dictated Italian text ("Luca Rossi, figlio
di Mario e Carla, nato il 3 maggio 1990"). `parseMessage()` reads it with rules
in the page: no AI service and no key. The result is always shown in an editable
preview before anything is added. Dictation uses the browser's Web Speech API,
which may send audio to the browser vendor; without it the button is hidden.

## Statistics page

"📊 Statistiche" opens a page over the tree, linkable at `#statistiche`. All
figures are computed in the browser from the current tree (`computeStats()`), so
they update with it. Founding families are parents with no recorded parents who
didn't have children with someone from a known family. Someone who did is
still listed when descendants carry their surname. A family takes the surname most of its
descendants carry. Generations are aligned by
relationship (partners equal, children one below), unlike the auto-layout rows.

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
