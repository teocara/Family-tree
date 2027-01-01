# La stessa app per altre famiglie — piano di lavoro

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** far creare ad altre famiglie, su invito, un albero privato nella stessa app, con piani pronti per servizi premium.

**Architecture:** sito statico diviso in script semplici caricati in ordine; un elenco unico delle sezioni. Nel database ogni albero ha password, piano e limiti propri; il sito chiama solo funzioni che li controllano.

**Tech Stack:** HTML/CSS/JS senza compilazione, Supabase (Postgres 17, una edge function), `node --test`, Playwright preinstallato, Postgres 16 locale per le prove.

**Spec:** `docs/superpowers/specs/2027-01-01-altre-famiglie-design.md`

## Global Constraints

- L'albero Caramaschi (`famiglia-principale`) mantiene link, password, aspetto e chiavi sul dispositivo.
- Nessun dato di famiglia, password, codice o chiave segreta nel repository pubblico. Le prove usano famiglie inventate.
- Nessuna prova sul database vero. Migrazioni, funzione `film` e `main` si toccano solo nel Task 9, con il via libera esplicito dell'utente.
- Nome e parametri delle funzioni pubbliche attuali non cambiano. `get_tree` può restituire campi in più.
- Script semplici, non moduli: gli `onclick` della pagina chiamano funzioni globali.
- Testi in italiano, tono attuale. Il nome della famiglia si scrive con `textContent`, mai con `innerHTML`.
- Invito: 30 giorni, un solo uso. Password: almeno 10 caratteri e al massimo 72 byte UTF-8 (oltre, bcrypt ignora il resto). Piano `base`: 3 MB (3145728 byte), 30 versioni.
- Nessun lucchetto o invito a comprare finché i pagamenti sono spenti.

## Review Focus

- Password lunga o con emoji oltre 72 byte: rifiutata con un messaggio, non accorciata in silenzio (Task 3 e 6).
- Nome scritto "Famiglia Rossi", con apostrofo o con `<b>`: titolo "Albero della Famiglia Rossi", testo mostrato alla lettera (Task 5).
- Due famiglie sullo stesso telefono, una senza rete: ognuna vede la propria copia; "Dimentica la password" tocca solo la propria (Task 5).
- Risposta persa o doppio tocco su "Crea l'albero": un solo albero e codice di recupero ancora visibile (Task 3 e 6).
- Link tagliato da un messaggio: "Il link non è completo", non l'albero Caramaschi (Task 5).

## File

| File | Compito |
|---|---|
| `index.html` | Solo struttura, fogli di stile e script in ordine |
| `css/base.css`, `print.css`, `phone.css`, `sections.css` | Stile, tagliato nell'ordine attuale |
| `js/config.js` | Indirizzi, albero scelto, contatto per l'informativa |
| `js/core/*` | Dati, disposizione, cloud, unione, salvataggio, sezioni, tastiera |
| `js/tree/*` | Vista, ricerca, disegno, aggiunta, modifica, telefono |
| `js/family/*` | Accesso, condivisione, creazione, gestione, informativa |
| `js/sections/*` | Una sezione per file |
| `supabase/migrations/001_one_family.sql` | L'attuale `family-password.sql`, spostato |
| `supabase/migrations/002_many_families.sql` | Famiglie, piani, inviti |
| `tests/` | `db.mjs`, `serve.mjs`, `fixtures.mjs` e i file `*.test.mjs` |

---

### Task 1: Dividere la pagina in file senza cambiarla

**Files:** Create `css/*`, `js/**`, `tests/serve.mjs`, `tests/fixtures.mjs`, `tests/split.test.mjs`, `tests/visual.test.mjs`. Modify `index.html`, `.github/workflows/check-lock.yml`.

**Interfaces — Produces:**
- `serve({root, rpc}) → Promise<{url, close()}>`: file statici; `rpc(name,args) → {status, body}` risponde a `/rest/v1/rpc/*`. Sostituisce `SUPABASE_URL` in `js/config.js` (o in `index.html` nella versione vecchia) con il proprio indirizzo.
- `sampleTree() → {persons, unions, nextP, nextU}`: 14 persone inventate, quattro generazioni, un ricordo scritto.

Tagli **contigui e nell'ordine attuale**, ai titoli di commento più vicini alle righe indicate di `index.html`:

| Righe | File | Righe | File |
|---|---|---|---|
| 806–823 | `js/config.js` | 2307–2404 | `js/tree/select.js` |
| 824–860 | `js/core/data.js` | 2405–2539 | `js/tree/add.js` |
| 861–1164 | `js/core/layout.js` | 2540–2872 | `js/tree/message.js` |
| 1165–1245 | `js/core/cloud.js` | 2873–2954 | `js/tree/edit.js` |
| 1246–1314 | `js/family/access.js` | 2955–2981 | `js/family/share.js` |
| 1315–1368 | `js/core/merge.js` | 2982–3197 | `js/tree/phone.js` |
| 1369–1514 | `js/core/save.js` | 3198–3316 | `js/sections/bond.js` |
| 1515–1726 | `js/tree/view.js` | 3317–3340 | `js/core/pages.js` |
| 1727–1780 | `js/tree/search.js` | 3341–3381 | `js/sections/news.js` |
| 1781–1796 | `js/sections/stats-page.js` | 3382–3587 | `js/sections/memories.js` |
| 1797–1848 | `js/sections/video.js` | 3588–3627 | `js/sections/places.js` |
| 1849–1870 | `js/sections/story.js` | 3628–3773 | `js/sections/pdf.js` |
| 1871–1882 | `js/core/routes.js` | 3774–3803 | `js/core/keyboard.js` |
| 1883–2030 | `js/sections/stats.js` | 3804–3814 | `js/boot.js` |
| 2031–2204 | `js/tree/render.js` | 2205–2306 | `js/tree/lines.js` |

Lo stile (righe 10–507) si taglia in `base`, `print` (dal commento "The PDF booklet"), `phone` (dal titolo successivo), `sections` (da "Novità, Ricordi and Mappa"). Link e script stanno dove erano `<style>` e `<script>`, senza `defer`, con `?v=1`.

- [ ] **Step 1:** scrivi `split.test.mjs`. Con `git show d65ed9c:index.html` come originale: unendo i file JS nell'ordine dei tag si ottiene esattamente il contenuto di `<script>`; lo stesso per CSS e `<style>`; ogni tag punta a un file esistente e ha lo stesso `?v=`.
- [ ] **Step 2:** `node --test tests/split.test.mjs`. Atteso: FAIL, file mancanti.
- [ ] **Step 3:** esegui i tagli con uno script usa e getta nello scratchpad, non copiando a mano. Nel controllo giornaliero leggi URL e chiave da `js/config.js`.
- [ ] **Step 4:** ripeti il test. Atteso: PASS.
- [ ] **Step 5:** scrivi `visual.test.mjs`. Originale e nuova versione, servite con lo stesso albero, data fissa, animazioni spente e font esterni bloccati, danno immagini uguali a 390×844 e 1280×800 per: blocco, albero, `#statistiche`, `#parentela`, `#novita`, `#ricordi`, `#mappa`, `#storia`, finestra Aggiungi, stampa PDF. Nessun errore in console.
- [ ] **Step 6:** `node --test tests/visual.test.mjs`. Atteso: PASS.
- [ ] **Step 7:** commit `Split the page into files without changing it`. Da qui `split.test.mjs` si elimina nel Task 2, perché il codice comincia a cambiare.

### Task 2: Un elenco unico delle sezioni

**Files:** Create `js/core/sections.js` (subito dopo `js/core/data.js`; assorbe `pages.js` e `routes.js`), `tests/sections.test.mjs`. Modify `js/sections/*`, `js/tree/phone.js`, `js/family/access.js`, `index.html`. Delete `tests/split.test.mjs`.

**Interfaces — Produces:**
- `addSection({id, title, hint='', feature=null, menu=null, overlay=false, open(box), close(), isOpen()})`; `menu` è `null`, `'bar'` o `'altro'`.
- `showSection(id)`, `closeSections({except}={})`, `sectionOpen() → id|null`, `menuSections(menu) → section[]`.
- `features` (Set) e `can(feature) → boolean`: vero se `feature` è null o presente. Fino al Task 5 `features` contiene tutto: `story, places, video, voice, film`.

Id invariati: `statistiche, parentela, novita, ricordi, mappa, storia, video`. `video` è `overlay`: si apre sopra un'altra sezione e chiudendosi torna a quella. Funzioni usate dagli `onclick` (`openStats`, `openStory`…) restano come nomi brevi. I pulsanti di una funzione hanno `data-feature`; `applyFeatures()` li nasconde quando `can` è falso. Un link diretto a una sezione non permessa apre l'albero.

- [ ] **Step 1:** test in browser: ogni id si apre dal link diretto e con Indietro si chiude; `#video` aperto da `#storia` torna a `#storia`; una sezione di prova registrata con `menu:'altro'` compare in Altro e si apre senza altre modifiche; tolto `places` da `features`, mappa e suoi pulsanti spariscono e `#mappa` mostra l'albero.
- [ ] **Step 2:** `node --test tests/sections.test.mjs`. Atteso: FAIL, `addSection is not defined`.
- [ ] **Step 3:** scrivi l'elenco e registra le sette sezioni. In `closeVideo`, `navTo`, `unlock`, `askMe`, `markTab` e `hashchange` sostituisci gli elenchi scritti a mano.
- [ ] **Step 4:** esegui `sections.test.mjs` e `visual.test.mjs`. Atteso: PASS entrambi.
- [ ] **Step 5:** commit `Register sections in one list`.

### Task 3: Alberi separati, piani e inviti nel database

**Files:** Move `supabase/family-password.sql` → `supabase/migrations/001_one_family.sql`. Create `supabase/migrations/002_many_families.sql`, `tests/db.mjs`, `tests/package.json` (solo `pg`), `tests/database.test.mjs`. Modify `.gitignore` (`node_modules`).

**Interfaces — Produces:**
- `startDb() → Promise<{rpc(name,args), sql(text,params), stop()}>`: cluster temporaneo avviato con l'utente `postgres`, ruoli `anon`/`authenticated`, schema `extensions`, `storage.buckets`, `storage.objects` e `public.trees` di prova; poi 001 e 002. `rpc` gira come `anon` e dà stato e corpo come l'API.

Tabelle in `family_private`, tutte chiuse ai ruoli web e con RLS attiva; RLS anche sulle sette già presenti (le funzioni attuali sono del proprietario e continuano a leggere):

| Tabella | Colonne |
|---|---|
| `plans` | `id` pk, `name`, `features text[]`, `max_tree_bytes`, `max_versions`, `max_voice_bytes`, `max_film_bytes` |
| `families` | `tree_id` pk → `trees`, `name`, `hash`, `recovery_hash bytea null`, `plan` default `base`, `plan_until null`, `features text[]` default `{}`, `notice_version`, `created_at` |
| `invites` | `hash bytea` pk, `note`, `expires_at`, `used_at`, `tree_id null` |

Piani: `base` `{}`, 3145728, 30, 0, 0. `premium` uguale a `base`, da riempire quando l'utente decide. `fondatori` `{story,places,video,voice,film}`, peso null (senza limite), 300, 300000000, 900000000. La migrazione copia l'hash di `secret` in `families` con nome `Caramaschi` e piano `fondatori`, poi elimina `secret` e `check_password(text)`.

Funzioni private:
- `check_password(p_id text, p_password text)`: albero inesistente e password errata danno entrambi `wrong_password`, con la stessa attesa di 1 secondo e lo stesso calcolo bcrypt.
- `can_add(p_id, p_feature) → boolean`: piano non scaduto oppure funzione concessa a parte.
- `can_see(p_id, p_feature) → boolean`: come sopra, ignorando la scadenza.
- `limits(p_id) → plans`: dopo la scadenza vale `base` per i limiti di aggiunta, ma `max_versions` resta quello del piano scaduto, così non si cancellano copie.
- `new_invite(p_note text, p_site text default 'https://teocara.github.io/Family-tree/') → text`: link con 32 cifre esadecimali casuali; si conserva solo lo sha256.
- `set_plan(p_id text, p_plan text, p_until timestamptz default null)`.

Funzioni pubbliche nuove, per `anon`:
- `check_invite(p_invite) → text`: `ok`, `used`, `expired`, `unknown`.
- `create_family(p_invite, p_name, p_password, p_recovery, p_data jsonb, p_notice) → text` (id `f-` + 16 cifre esadecimali). Il codice di recupero nasce nella pagina, 20 caratteri da `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, così un nuovo tentativo con stesso invito, password e codice restituisce lo stesso id. Blocca la riga dell'invito con `for update`. Errori: `invite_invalid`, `invalid_family`, `invalid_password`, `invalid_tree`, `tree_too_big`.
- `reset_password(p_id, p_recovery, p_password)`, `rename_family(p_id, p_recovery, p_name)`, `delete_family(p_id, p_recovery)`. Errore `wrong_recovery` dopo 1 secondo. `delete_family` rifiuta `famiglia-principale` (`protected_tree`) e un albero con file in `storage.objects` sotto `<id>/` (`has_films`).
- `film_access(p_id, p_password) → jsonb`: `{see, add, max_bytes}`.

Nome della famiglia: 1–60 caratteri dopo `trim`, senza caratteri di controllo.

Funzioni attuali: `get_tree` aggiunge `name`, `features` (visibili), `adds` (aggiungibili), `max_tree_bytes`, e dà racconto e luoghi solo con `can_see`; `get_video` e `get_voice` usano `can_see`; `save_voice` usa `can_add` e la somma del solo albero, errore `not_in_plan`. `save_tree` rifiuta con `tree_too_big` se il testo supera il limite **ed** è più grande della versione salvata; versioni e novità si puliscono per albero.

- [ ] **Step 1:** scrivi le prove, famiglie A e B create con due inviti:
  - la password di A su B e su `famiglia-principale` dà `wrong_password` in **ogni** funzione che la riceve; B resta identico;
  - dopo 002 la vecchia password apre ancora `famiglia-principale`, con racconto, luoghi e `name='Caramaschi'`; `check_password(text)` non esiste più;
  - invito usato, scaduto e inventato rifiutati; due `create_family` simultanee con password diverse creano un solo albero; la stessa chiamata ripetuta dà lo stesso id;
  - password di 9 caratteri e di 73 byte rifiutate, 72 byte accettata;
  - recupero: nuova password valida, vecchia no; codice di A inutile su B;
  - cancellazione di A: nessuna riga di A in `trees, history, news, voices, families`; B intatto; Caramaschi rifiutato;
  - 35 salvataggi di A lasciano 30 versioni di A e tutte quelle di B;
  - 3 MB + 1 byte rifiutato; un albero già oltre il limite può diminuire e non crescere;
  - A non può `save_voice` né ricevere racconto; con `fondatori` scaduto vede la voce ma non ne aggiunge;
  - `anon` non legge alcuna tabella di `family_private` né `trees`.
- [ ] **Step 2:** `npm --prefix tests install && node --test tests/database.test.mjs`. Atteso: FAIL, `002_many_families.sql` mancante.
- [ ] **Step 3:** scrivi la migrazione in una sola transazione, con `set search_path = ''` e permessi espliciti come in 001.
- [ ] **Step 4:** ripeti. Atteso: PASS.
- [ ] **Step 5:** commit `Keep each family apart in the database, with plans and invites`.

### Task 4: Filmati per famiglia

**Files:** Modify `supabase/functions/film/index.ts`. Test `tests/film.test.mjs`.

**Interfaces — Consumes:** `film_access`. **Produces:** nomi `<tree_id>/<uuid>.<est>` per le famiglie invitate; i nomi attuali senza cartella valgono solo per `famiglia-principale`.

- [ ] **Step 1:** prove importando il file in Node con un `Deno` finto (`env.get`, `serve`) e `fetch` sostituito: senza `add` l'upload dà 403 `not_in_plan`; A che chiede un file di B o un nome senza cartella riceve 404; `famiglia-principale` carica e guarda come oggi; lo spazio conta solo i file della famiglia; password errata 401.
- [ ] **Step 2:** `node --test tests/film.test.mjs`. Atteso: FAIL sul primo caso.
- [ ] **Step 3:** sostituisci `get_tree_version` con `film_access` e applica la regola dei nomi.
- [ ] **Step 4:** ripeti. Atteso: PASS. Commit `Limit films to the family they belong to`.

### Task 5: Un link per famiglia

**Files:** Modify `js/config.js`, `js/core/{cloud,data,merge,save}.js`, `js/family/{access,share}.js`, `js/tree/phone.js`, `js/sections/{bond,memories,pdf,stats}.js`, `index.html`. Test `tests/families.test.mjs`, `tests/merge.test.mjs`.

**Interfaces — Consumes:** `features`, `can`, `applyFeatures`; i campi nuovi di `get_tree`.
**Produces:**
- `HOME_TREE='famiglia-principale'`, `SITE_URL`, `TREE_ID` (`?f=` se rispetta `^f-[0-9a-f]{16}$`, `HOME_TREE` senza parametro, altrimenti `null`).
- `deviceKey(key) → string`: uguale a `key` per `HOME_TREE`, altrimenti `key+':'+TREE_ID`. Vale per le cinque chiavi: `albero_v4, albero_password, albero_novita, albero_io, albero_non_so`.
- `familyUrl(hash='', id=TREE_ID) → string`.
- `setFamily(name)`: aggiorna titolo, due intestazioni e nome usato da PDF e video. `cleanFamilyName(s) → string`: toglie spazi e un "Famiglia " iniziale.
- `adds` (Set): funzioni a cui si può aggiungere.

Il nome della famiglia si tiene sul dispositivo con la copia locale, per l'uso senza rete. `<title>` fisso: `Albero di famiglia`; senza parametro il nome Caramaschi appare subito come oggi. Con `TREE_ID` null la schermata dice "Il link non è completo. Chiedi a chi te l'ha mandato di inviarlo di nuovo." e non chiede la password.

`migrate` mette `format:1` se manca. Con un formato più alto l'albero si vede, ma il salvataggio è fermo e dice "Ricarica la pagina: l'app è stata aggiornata." `mergeTree` unisce a tre vie anche i campi generali sconosciuti.

- [ ] **Step 1:** `merge.test.mjs`, caricando gli script con `node:vm`: un campo generale cambiato solo da me resta; cambiato solo dagli altri resta il loro; campi sconosciuti di una persona restano.
- [ ] **Step 2:** `families.test.mjs` su database locale: A e Caramaschi nello stesso browser tengono password, copia e "chi sei" separati; senza rete ognuno mostra la propria copia, nome compreso; "Dimentica la password" su A lascia l'altro; i link di Condividi e Parentela contengono `?f=`; link tagliato come sopra; nome `Famiglia D'Este <b>` mostrato alla lettera e senza doppio "Famiglia"; prima della password A non mostra nomi; A non mostra voce, video, racconto, mappa; `tree_too_big` dice "L'albero è troppo pesante: togli qualche foto e salva di nuovo." e conserva la copia locale.
- [ ] **Step 3:** `node --test tests/merge.test.mjs tests/families.test.mjs`. Atteso: FAIL.
- [ ] **Step 4:** scrivi il codice. Un dispositivo che ha già le chiavi attuali entra senza riscrivere la password.
- [ ] **Step 5:** esegui anche `visual.test.mjs` e `sections.test.mjs`. Atteso: PASS; l'unica differenza ammessa è il titolo fisso. Commit `Open each family from its own link`.

### Task 6: Creare un albero da un invito

**Files:** Create `js/family/create.js`, `js/family/notice.js`. Modify `index.html`, `css/sections.css`, `js/boot.js`, `js/config.js`. Test `tests/create.test.mjs`.

**Interfaces — Consumes:** `check_invite`, `create_family`, `familyUrl`, `deviceKey`, `cleanFamilyName`.
**Produces:** `startCreate(invite)`; `firstTree({me,mother,father,grandparents:[4]}) → tree` con `{name,birth}`; `openNotice()`; `passwordProblem(pw) → string` (vuota se va bene); `CONTACT={name:'',email:''}`, `NOTICE_VERSION='2027-01'`.

Con `?invito=` la pagina apre la creazione e non carica alcun albero. Schermate come nel progetto. Finché `CONTACT` è vuoto: "Gli inviti non sono ancora attivi." `firstTree` crea solo chi ha un nome; i nonni sono nell'ordine nonna e nonno materni, nonna e nonno paterni, e per collegarli serve il genitore corrispondente: se manca, il modulo lo chiede. Il codice di recupero resta in `sessionStorage` fino a "L'ho salvato", poi si elimina; la password non si conserva fino alla creazione riuscita.

L'informativa dice: dati trattati; scopo; gestore e contatto; archivio Supabase in Irlanda, sito su GitHub, caratteri da Google; chi gestisce il database può leggere gli alberi; dei viventi solo l'anno; minori e consenso dei parenti; correzione, copia, cancellazione e reclamo al Garante; copie precedenti eliminate insieme all'albero. È una bozza: va controllata prima del Task 9.

- [ ] **Step 1:** prove in browser: percorso completo a 390×844 con solo il proprio nome e con sette persone, parentele giuste; codice mostrato una volta; "Apri l'albero" disattivato finché non si conferma; dopo l'apertura "chi sei" è il creatore; risposta persa e ricarica portano allo stesso albero; doppio tocco, una chiamata; i quattro esiti di `check_invite` hanno messaggi diversi; password corta, diversa o oltre 72 byte segnalata accanto al campo; nonna senza mamma segnalata; `CONTACT` vuoto blocca; uso da sola tastiera.
- [ ] **Step 2:** `node --test tests/create.test.mjs`. Atteso: FAIL.
- [ ] **Step 3:** scrivi creazione e informativa.
- [ ] **Step 4:** ripeti. Atteso: PASS. Commit `Create a family tree from an invitation`.

### Task 7: Gestire e cancellare l'albero

**Files:** Create `js/family/manage.js`. Modify `index.html`, `js/core/save.js`. Test `tests/manage.test.mjs`.

**Interfaces — Consumes:** `reset_password`, `rename_family`, `delete_family`, `passwordProblem`, `setFamily`, `addSection`. **Produces:** sezione `gestisci`, menu `altro` e pulsante nella barra; assente per `HOME_TREE`.

La pagina mostra il link, il cambio nome, il cambio password, l'informativa e la cancellazione. Ogni azione chiede il codice, accettato anche minuscolo, con spazi o trattini. Per cancellare si propone prima la copia e si riscrive il nome della famiglia.

- [ ] **Step 1:** prove: cambio password e rientro con la nuova, mentre un altro dispositivo riceve "La password è cambiata"; cambio nome visibile dopo Aggiorna; codice sbagliato, nessun cambiamento; nome di conferma errato, nessuna chiamata; cancellazione riuscita toglie le chiavi di quella famiglia dal dispositivo e mostra "L'albero è stato cancellato."; `has_films` invita a scrivere al contatto; `gestisci` assente per Caramaschi.
- [ ] **Step 2:** `node --test tests/manage.test.mjs`. Atteso: FAIL.
- [ ] **Step 3:** scrivi la sezione; ripeti. Atteso: PASS. Commit `Let a family manage or delete its tree`.

### Task 8: Controllo giornaliero, istruzioni, verifica completa

**Files:** Modify `.github/workflows/check-lock.yml`, `README.md`.

- [ ] **Step 1:** nel controllo aggiungi: `families`, `invites`, `plans` non leggibili; `create_family` con invito inventato rifiutata; `reset_password` e `delete_family` senza codice rifiutate. Con i segreti `CHECK_FAMILY_ID` e `CHECK_FAMILY_PASSWORD`, la famiglia di prova apre il suo albero e riceve `wrong_password` su `famiglia-principale`; se mancano, un avviso e nessun errore.
- [ ] **Step 2:** esegui i comandi del controllo contro `serve` e il database locale, anche aprendo apposta un permesso: deve fallire.
- [ ] **Step 3:** aggiorna il README: struttura, come aggiungere una sezione, inviti, piani, recupero, migrazioni, prove (`node --test tests/*.test.mjs`).
- [ ] **Step 4:** esegui tutte le prove e cerca nel diff dati di famiglia e segreti. Atteso: PASS, nessun risultato. Commit `Check families daily and document them`.

### Task 9: Messa online, solo con il via libera

- [ ] **Step 1:** ottieni dall'utente: via libera, nome ed email per `CONTACT`, conferma che l'informativa è stata controllata. Senza contatto si può pubblicare, ma gli inviti restano spenti.
- [ ] **Step 2:** copia di sicurezza: l'utente scarica "↓ Backup"; nel database copia `secret`, definizioni delle funzioni e `trees` in uno schema privato datato. Prepara il ritorno indietro e provalo in locale.
- [ ] **Step 3:** applica 002. Verifica: un albero, una famiglia `fondatori`, vecchi controlli giornalieri tutti rifiutati, racconto e luoghi invariati per impronta.
- [ ] **Step 4:** pubblica `film`, poi la pagina su `main` nel modo scelto dall'utente. L'utente entra nell'albero Caramaschi da telefono e computer, salva una modifica, apre un ricordo filmato e il video.
- [ ] **Step 5:** crea una famiglia di prova, imposta i due segreti, avvia il controllo giornaliero. Atteso: verde.
- [ ] **Step 6:** prepara i primi 2 o 3 inviti. Dopo una settimana senza problemi, con il consenso dell'utente, elimina la copia datata.
