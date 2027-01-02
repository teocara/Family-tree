# Albero Genealogico

Interactive family tree web app, first made for the Caramaschi family and open to other
families by invitation. Static site (vanilla JS, no build step). Everyone in a family opens
the same link and edits one shared tree stored in the cloud.

One app, many families: same pages, same database, but every tree has its own password,
plan and limits. The **first family** (`famiglia-principale`) keeps its plain link and its
story, map, video and recordings.

## Live site

- GitHub Pages: https://teocara.github.io/Family-tree/ — deploys on every push to `main`.

| Link | Opens |
|---|---|
| `…/Family-tree/` | the first family's tree |
| `…/Family-tree/?f=f-…` | another family's tree, with its own password |
| `…/Family-tree/?invito=…` | the making of a new tree |

A link that was cut short says so; it never opens somebody else's tree.

## How the pieces fit together

- **Supabase** stores the trees: table `trees` (`id`, `data jsonb`, `updated_at`), and the
  private schema `family_private` for everything else. The web key cannot touch any table;
  it can only call functions that check the password, the recovery code or the invitation.
  The **publishable** key is safe to ship in the page; the secret/service key must never be
  committed.
- **GitHub Pages** hosts the static site. This repository is public: code only. Passwords,
  recovery codes, invitations and family data must never be committed.

## Files

- `index.html` — the markup, then the style sheets and scripts in order.
- `css/` — `base`, `print`, `phone`, `sections`.
- `js/config.js` — addresses, the contact for the privacy notice, which family the link is for.
- `js/core/` (data, layout, cloud, merge, save, sections), `js/tree/` (the tree itself),
  `js/family/` (lock, sharing, creating, managing, notice), `js/sections/` (one page per file).
- `supabase/migrations/` — the database, in numbered steps.
- `supabase/functions/film/` — links to upload and watch films.
- `.github/workflows/check-lock.yml` — see "Daily check".
- `tests/` — see "Tests". `docs/superpowers/` — design and plan (Italian).

**Order of the scripts.** They are plain scripts, not modules: they share one global scope, so
a top-level name can be used only once in the whole site. Functions are not hoisted across
files: code that runs while a file loads can use only what the files above it in `index.html`
define. Inside functions that run later anything goes: the app starts in `js/boot.js`, the last one.
If any of these files does not load, the app does not start and the lock screen says to reload
(the small script at the top of `index.html`).

**Version number.** Every `css` and `js` address ends in `?v=5`. At each release raise the
number on all of them together, or a phone may mix old and new files.

## Adding a section

A section is a page over the tree with its own link (`#id`). It presents itself once, in its
own file; link, menu, opening, closing and the back button follow:

```js
addSection({id:'esempio', title:'Esempio', hint:'Una riga sotto il titolo', menu:'altro',
  open(box){ box.replaceChildren(bk('h2','','Esempio')); }});
```

Add the file to `index.html` among the sections: their order is the order of the menu.

- `id`, `title`, `open(box)` are required. `box` is the shared window, to be filled.
- `menu`: `'altro'` lists it in "Altro"; `'bar'` means it has its own button in `#mnav`, written
  by hand; without it there is only the link. Buttons of the computer's toolbar are written by hand too.
- `feature`: shown only to families that have it. Put `data-feature="…"` on buttons written by hand.
- `close()` cleans up. `draw(box)` redraws when the tree changes: without it a section in the
  shared window is opened again, and one with its own window does nothing.
- `overlay: true` opens it on top of another section. `isOpen()` is only for a section with a
  window of its own in `index.html`, which it shows and hides by itself.

Hiding a button protects nothing: a new feature also needs its name in `ALL_FEATURES`
(`js/core/sections.js`) and, in a new migration, in the checks on `plans.features` and
`families.features` and in the functions that hand out its data (`can_see`, `can_add`).
It also needs its name in the text about deleting (`sayNow()` in `js/family/manage.js`) and, if it has a
table of its own, a `delete` in `delete_family`.

## Database changes

**The database in use already has `001`: run only `002_many_families.sql`**, once, in Supabase →
SQL Editor. Then deploy the `film` function (without JWT verification), and push the page last.

Only a brand-new project starts from the beginning. First the table and the first tree:

```sql
create table public.trees (id text primary key, data jsonb not null, updated_at timestamptz default now());
alter table public.trees enable row level security;
insert into public.trees (id, data) values ('famiglia-principale',
  '{"persons":{"p1":{"id":"p1","name":"Prima persona"}},"unions":[],"nextP":2,"nextU":1}');
```

Then `001_one_family.sql`, with the password (without `$$` in it) put in place of `CHANGE-ME` in the editor, never in the
repository; then `002` and the rest as above. `001` refuses to run, and changes nothing, if the
placeholder is still there, if there is already a password, or after `002`. Copies of it saved in
the editor before this version do not: delete them.

**Going back.** If the new page has a problem, put the old page (`index.html`) back and leave the
database alone: the old page works with `002` and with the new `film` function. Once other families
have been invited, correct the new page instead: the old one ignores `?f=` and would show them the
first family's lock screen.

Every later change is a new numbered file, and never changes the arguments of a function the page
already calls.

## Inviting a family

Only whoever runs the database can invite, one person per tree: that person creates it, chooses its
password and shares the link with the relatives. `INVITES` in `js/config.js` turns the links on and
off. `CONTACT`, beside it, is optional and public: left empty, the privacy notice sends people to
whoever sent the invitation, so invite only people who know you. The notice is still to be checked
by someone who knows privacy law (see "Privacy").

In the SQL Editor:

```sql
select family_private.new_invite('cugini di giugno');
```

It returns the link to send: one use, 30 days. Only a hash of it is kept, so it cannot be shown
again. Write no personal data in the note: it stays in the database until that tree is deleted, or,
if the invitation was never used, until you remove it by hand (this also cancels the invitation):

```sql
delete from family_private.invites where used_at is null and note = 'cugini di giugno';
```

Whoever opens the link chooses the name and a password (at least 10 characters, at most 72
bytes), and gets a **recovery code**, shown until they say they have saved it. With the code,
"Gestisci l’albero" changes the name or the password or deletes the tree, and "Password
dimenticata?" on the lock screen sets a new password. Only its hash is stored: nobody can read
it back.

**Deleting** removes the tree, its copies, news, recordings, story, map and video for good. What stays
is a tombstone (`family_private.deleted_families`: id, hash of the code, date), so that who has the
code can be told that the tree is gone and its id is never given to another family. The invitation
stays too, used and without its note. A family with films is refused (`has_films`): first delete its
folder `<tree id>/` from the bucket `ricordi`.

## Plans

| Plan | For | What it gives |
|---|---|---|
| `base` | invited families | tree up to 3 MB, 30 earlier versions |
| `premium` | nobody yet | same as `base`, until it is filled in |
| `fondatori` | the first family | everything, 300 versions, 300 MB of recordings, 900 MB of films |

```sql
-- give a plan; the date is optional, without it there is no end
select family_private.set_plan('f-...', 'premium', '2028-01-01');
-- give one feature on its own, whatever the plan (this replaces the whole list)
update family_private.families set features = '{story,places}' where tree_id = 'f-...';
```

The 3 MB are measured on the text of the tree. One that takes more than one and a half times that in the
database is refused too; ordinary trees are far from it.

Features: `story`, `places`, `video`, `voice`, `film`. The space for `voice` and `film` comes from the
plan, and is zero in `base`: granted on their own there, nothing can be added.

When a plan expires nothing is deleted. What it gave can still be seen, but not added to, and the
limits of `base` apply, except that the earlier versions are kept. A tree over its limit can still be
saved if it does not grow. Features given on their own do not expire.

**Before giving films to an invited family:** the limit is checked against the size the page
declares, not against what is really uploaded (only the 50 MB per file is enforced, by the
bucket). Settle that first.

**Story, map and video** are added by hand, and each row needs its `tree_id`:

```sql
insert into family_private.story  (tree_id, html) values ('f-...', '...');
insert into family_private.places (tree_id, list) values ('f-...', '[...]');
insert into family_private.video  (tree_id, file, key) values ('f-...', '...', '...');
```

**Payments are not built.** They would change the plan only after the payment service confirms.
GitHub Pages may not host a paid service: move the site first (`SITE_URL` in `js/config.js`).

## Backups

Every save first keeps the version it replaces in `family_private.history`, counted for each
family: the last 300 for the first, 30 for `base`. To see them:

```sql
select n, updated_at from family_private.history
 where tree_id = 'famiglia-principale' order by n desc;
```

`↓ Backup` in the app downloads a copy.

## Daily check

`check-lock.yml` runs every night on `main` against the real database: nothing may be readable or
changeable without a password, a code or an invitation. It also keeps the free Supabase
project awake.

To check also that one family cannot open another's tree, invite a test family of invented people
and save two secrets in GitHub → Settings → Secrets and variables → Actions: `CHECK_FAMILY_ID`, the
part after `?f=` in its link, and `CHECK_FAMILY_PASSWORD`. Without them the check gives a warning and does not fail.

## Tests

They use invented families and a throwaway local Postgres, never the real database.

```sh
npm ci --prefix tests             # once
node --test tests/*.test.mjs
```

They need Node 22.18 or later, the Postgres programs (from `/usr/lib/postgresql`, or the folder
in `PG_BIN`; production is version 17) and Playwright with Chromium, installed globally and named in
`NODE_PATH`. `visual.test.mjs` compares the page with the old single file, so it needs the full git
history.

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

For anyone who may still be living the app keeps only the year of birth (`hideExactBirths()`).

The notice shown to new families (`js/family/notice.js`) is a **draft**: someone who knows
privacy law must still check it. It may only say what the app really does,
so it changes with it. A new text needs a new `NOTICE_VERSION`, stored with each family that
accepts it.

## Passwords

`get_tree()`, `save_tree()` and the others check the password of that tree in the database
(`family_private.check_password`); only a bcrypt hash is stored. A tree that does not exist is
answered like a wrong password.

The first family has no recovery code and no "Gestisci l’albero". Its password is changed in the
SQL Editor, and every device then asks for the new one. Put it in place of `CHANGE-ME`, which is
refused because it is too short; an apostrophe in it must be doubled (`''`):

```sql
update family_private.families set hash = family_private.password_hash('CHANGE-ME')
 where tree_id = 'famiglia-principale';
```

## La mia linea and La nostra storia

`★ La mia linea` in a card's menu highlights that person and all recorded
ancestors (`showLine()`); it is a view only and is never saved. The story page
(`#storia`) is stored in `family_private.story`, one row per family; its names link to people by id.

## Moving around the tree

Drag to move, pinch, scroll or double-tap to zoom. On a keyboard `+`, `−` and `0` zoom. Zoomed
out, cards show only names. To rearrange, hold a person down for half a second, then drag.

## Che parentela abbiamo?

`#parentela` tells how two people are related (`findBond()`): by blood through their nearest
ancestors in common, through a partner, or by the shortest way across the tree.

## Novità, Ricordi, Mappa dei luoghi

- `#novita`: `save_tree()` notes what each save changed in `family_private.news`; `get_news()`
  returns the last 100. A save with very many changes lists the first 100 KB and
  counts the others. A dot marks changes not yet seen on that device.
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

"La mia famiglia" shows great-grandparents, grandparents and parents above the person, grandparents
and great-grandparents small and couple by couple, so that the person's name is on the first screen; a generation nobody has filled in is left out.

The switch at the top goes between "La mia famiglia" and "Tutto l’albero", where a tap on a person
opens the menu to add relatives or edit. The computer's top bar is hidden: its other commands are
in "Altro". **💾 Salva** floats above the bottom bar only while there are changes to save. A phone
held sideways (up to 500 px high) shows the whole tree with a few round buttons, and no bottom bar.

## Video

`🎬` plays the family video. This repository is public, so the video file (`video-3.bin`) is encrypted
(AES-256-GCM); `get_video` hands out the key only with the family password. To replace the
video, encrypt the new one with a **new** key, add it under a **new** file name, and once it is
online update `file` and `key` in `family_private.video`, in the row with that family's `tree_id`.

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

New recordings of the first family are transcribed with `tools/transcribe.py` (see the notes in the file).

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

## Editing / deploying

Edit, run the tests, raise every `?v=` in `index.html`, and push to `main`: the site redeploys by
itself. Database changes go first (see "Database changes").
