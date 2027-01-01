# La stessa app per altre famiglie — progetto

Stato: **approvato**. Piano di lavoro: `docs/superpowers/plans/2027-01-01-altre-famiglie.md`.

## Perché

Far costruire ad altre famiglie il loro albero con l'app che la famiglia Caramaschi usa già,
senza installare nulla e senza che una famiglia possa vedere i dati di un'altra.

**Deciso con te:** stessa app di base, alberi separati, servizio gratuito, solo su invito per
famiglie che conosci, prima versione senza voce, video, racconto e mappa, struttura del sito pronta
per estensioni future, base già pronta per servizi premium a pagamento.

**Da non fare:** cambiare link, password o aspetto dell'albero Caramaschi; mettere dati di
famiglia in questo repository, che è pubblico; aprire il servizio a chiunque; incassare pagamenti in
questa versione (si prepara solo la base).

## Strade considerate

| Strada | Pro | Contro |
|---|---|---|
| **Una sola app, molti alberi (scelta)** | Parte subito; ogni miglioria vale per tutti | I dati delle famiglie li custodisci tu |
| Una copia per famiglia | Dati del tutto divisi | Installazione e aggiornamenti ripetuti |
| File sul dispositivo | Niente da custodire | Si perde l'albero condiviso |

All'inizio avevo proposto un sito e un archivio nuovi. Hai scelto la stessa app, quindi si usano
la stessa app, lo stesso sito e lo stesso progetto Supabase. La separazione sta nel database.

## Che cosa vedono le persone

### I link

| Link | Che cosa apre |
|---|---|
| `…/Family-tree/` | L'albero Caramaschi, come oggi |
| `…/Family-tree/?invito=CODICE` | La creazione di un nuovo albero |
| `…/Family-tree/?f=CODICE-FAMIGLIA` | L'albero di quella famiglia, con la sua password |

Il codice famiglia è casuale e non contiene il cognome. Prima della password non si vede alcun
nome di famiglia, tranne sul link Caramaschi, che resta com'è.

### Creare un albero

```
 Il vostro albero di famiglia          Chi c'è nell'albero?
 Nome della famiglia [ Rossi     ]     Tu        [ Anna Rossi ] anno [1985]
 Password            [ ········· ]     Mamma     [            ] anno [    ]
 Ripeti la password  [ ········· ]     Papà      [            ] anno [    ]
 [x] Ho letto come trattiamo i dati    Nonni     (quattro caselle, facoltative)
 [ Avanti ]                            [ Crea l'albero ]

 Conserva questo codice di recupero:  XXXX-XXXX-XXXX-XXXX-XXXX
 Serve per cambiare la password o cancellare l'albero.
 [ Copia ]   [x] L'ho salvato   [ Apri l'albero ]   [ Condividi il link ]
```

- Password di almeno 10 caratteri. Solo il nome di chi crea l'albero è obbligatorio.
- Il codice di recupero si vede una volta sola.
- Invito errato, scaduto o usato: un messaggio chiaro, senza creare nulla.
- Se la connessione cade durante la creazione, riprovando non nasce un secondo albero.

### Dopo

- Ci sono albero, aggiunta di persone e foto, "Che parentela abbiamo?", Novità, ricordi scritti,
  Statistiche, PDF, copia di sicurezza e condivisione.
- Voce, video, racconto e mappa non compaiono nelle nuove famiglie.
- In "Altro" e nella barra del computer c'è **Gestisci l'albero**: con il codice di recupero si
  cambia la password, si cambia il nome o si cancella tutto. Prima di cancellare si propone la copia.
- Titolo, copertina del PDF e testi di condivisione usano il nome della famiglia.

### Invitare

Per iniziare non serve una pagina di amministrazione: un comando nell'editor di Supabase,
`select family_private.new_invite('nota');`, restituisce un link. Vale 30 giorni e una sola volta.

## Come funziona sotto

### Database

- `family_private.families`: `tree_id`, nome, hash della password, hash del codice di recupero,
  piano, scadenza del piano, funzioni concesse a parte, versione dell'informativa accettata, data. La password attuale dei Caramaschi
  passa qui come hash, senza doverla conoscere o cambiare.
- `family_private.invites`: hash del codice, nota, scadenza, uso, albero creato.
- `check_password` riceve **anche l'id dell'albero** e confronta solo la password di quella famiglia.
  Oggi la password è unica e non guarda l'id: con più alberi aprirebbe tutto. La vecchia versione
  della funzione va eliminata. Albero inesistente e password errata danno la stessa risposta.
- Nuove funzioni pubbliche: `check_invite`, `create_family`, `reset_password`, `rename_family`,
  `delete_family`. Creazione dell'albero e consumo dell'invito avvengono in un'unica transazione.
- Nomi e parametri delle funzioni attuali non cambiano: le pagine già aperte continuano a salvare.
- Racconto, mappa, video, registrazioni e filmati sono consentiti solo agli alberi che li hanno
  nel piano o concessi a parte. Il controllo è nel database e nella funzione `film`, non solo nella pagina.
- La cancellazione elimina albero, versioni, novità e riga della famiglia. L'albero Caramaschi
  non si può cancellare in questo modo.

### Spazio

Oggi il database pesa 16 MB; il piano gratuito ne offre 500. Le foto stanno dentro l'albero e ogni
salvataggio ne conserva una copia, quindi servono limiti:

- **Versioni precedenti:** la pulizia va fatta per singolo albero. Oggi conta le ultime 300 in
  tutto, quindi i salvataggi di una famiglia cancellerebbero le copie di un'altra. Restano 300 per
  i Caramaschi, 30 per le altre.
- **Peso:** al massimo 3 MB per albero invitato, con un avviso da 2 MB. Con alberi da 1 MB,
  una quindicina di famiglie; con tutti al massimo, circa cinque.

### Pagina

- L'id dell'albero viene dal link; senza parametro resta `famiglia-principale`.
- Password, copia locale, "chi sei", domande saltate e novità viste si salvano sul dispositivo
  **per famiglia**. Per i Caramaschi restano le chiavi attuali, così nessuno deve rientrare.
- I link condivisi devono conservare `?f=…`; quello di "Che parentela abbiamo?" oggi lo perderebbe.
- Il titolo fisso della pagina diventa "Albero di famiglia": le anteprime dei messaggi leggono
  quello e mostrerebbero "Caramaschi" a tutti. Sul link principale il nome torna all'apertura.
- Il nome della famiglia si inserisce sempre come testo, mai come HTML.

## Struttura per le estensioni future

Oggi aspetto, pagine e funzioni stanno in un unico file di 3.800 righe, e ogni pagina nuova va
aggiunta a mano in molti punti. Si passa a file separati per argomento, con un elenco unico
delle sezioni. Il sito resta statico e gratuito, senza passaggi di compilazione.

```
index.html                 struttura della pagina
css/                       base · stampa · telefono · sezioni
js/
  config.js                indirizzi, limiti, funzioni attive di base
  core/                    dati e unione delle modifiche · collegamento al cloud · parentele ·
                           disposizione dell'albero · sezioni e menu
  tree/                    disegno, spostamento, ricerca, aggiunta e modifica
  family/                  link, accesso, inviti, creazione, gestione
  sections/                un file per sezione: statistiche, parentela, novità, ricordi,
                           mappa, racconto, video, pdf
supabase/migrations/       modifiche al database, numerate e in ordine
supabase/functions/film/   come oggi
tests/                     prove del database e del browser
```

**Aggiungere una sezione.** Ogni sezione si presenta all'app con una scheda come questa. Menu,
link diretto, apertura, chiusura e tasto Indietro ne derivano da soli:

```js
addSection({ id:'mappa', title:'Mappa dei luoghi', hint:'Dove abbiamo vissuto',
             feature:'places', menu:'altro', open(box){ … }, close(){ … } });
```

**Accendere una funzione per famiglia.** Il piano della famiglia, più le funzioni concesse a parte
(`features`), decide che cosa appare. Il database applica la stessa regola, quindi nascondere un pulsante non è la protezione.

**Regole che tengono aperta la strada**
- Le sezioni usano le funzioni di `core/`, non si chiamano tra loro. Quelle che oggi si aprono a
  vicenda, come racconto e video, passano dall'elenco delle sezioni.
- L'albero salvato ha un numero di versione del formato. I campi che una pagina non conosce vanno
  conservati, anche quando si uniscono salvataggi contemporanei: oggi vale per le persone, non
  per i dati generali dell'albero.
- Una funzione del database già in uso non cambia parametri: se serve altro, se ne aggiunge una.
- Indirizzo del sito in `config.js`, per poter passare a un dominio proprio.
- I file hanno un numero di versione nel link, così un telefono non mescola file vecchi e nuovi.

**Dove si aggancerebbero le idee future**

| Estensione | Punto di aggancio |
|---|---|
| Voce, video, racconto, mappa per tutti | Si attivano in `features`, più lo spazio necessario |
| Importazione GEDCOM | Nuovo file che produce lo stesso formato dell'albero |
| Altre lingue | Testi spostati sezione per sezione; non ora |
| Account con email e ruoli | Tabella dei membri collegata a `families` |
| Incasso dei pagamenti | Vedi "Servizi premium": la base è già in questa versione |
| Pagina per gli inviti | Nuova sezione sopra `invites` |

Questi casi guidano la struttura, ma non si costruiscono ora. Fa eccezione la base dei piani,
descritta qui sotto.

**Come si fa senza rischi.** La divisione è un passo a sé: si sposta il codice senza cambiarne il
comportamento, poi si confrontano le schermate prima e dopo, su telefono e computer. Solo dopo
si aggiungono le famiglie. Il controllo giornaliero legge l'indirizzo da `index.html` e va
aggiornato insieme. Restano script semplici invece di moduli, perché 80 pulsanti della pagina
chiamano direttamente le funzioni.

## Servizi premium

**Ora si costruisce la base dei piani; l'incasso si aggiunge dopo**, quando saranno decisi prezzi
e servizi e chiariti gli aspetti fiscali.

### In questa versione

- Tabella `plans`: id, nome, funzioni incluse, limiti (peso dell'albero, versioni, spazio per i file).
- Tre piani iniziali:

| Piano | Per chi | Che cosa comprende |
|---|---|---|
| `base` | Famiglie invitate | Tutta la prima versione, gratis |
| `premium` | Nessuno, per ora | Da decidere; non visibile |
| `fondatori` | Caramaschi | Tutto, come oggi, senza scadenza |

- Una sola funzione nel database risponde a "questa famiglia può usare X?" e "qual è il suo
  limite?". La usano il salvataggio, le registrazioni e la funzione `film`. La pagina riceve la
  risposta insieme all'albero e la usa solo per mostrare o nascondere.
- Un comando per assegnare un piano a mano, con scadenza: utile per prove e regali.
  `select family_private.set_plan('codice-famiglia', 'premium', '2028-01-01');`
- Ogni sezione può dichiararsi premium. Finché i pagamenti sono spenti, le famiglie `base` non
  vedono né lucchetti né inviti a comprare.

### Quando si vorrà incassare

```
Gestisci l'albero → Passa a premium → pagina di pagamento di Stripe
                                              ↓ conferma firmata
                     funzione "payments" → aggiorna piano e scadenza
```

- Paga chi ha il codice di recupero, a nome dell'albero. Gli altri familiari non devono fare nulla.
- I dati della carta restano a Stripe. A Stripe non si mandano nomi o dati dell'albero, solo un
  codice casuale del pagamento.
- Il piano cambia solo dopo la conferma firmata di Stripe, mai perché lo dice la pagina. La stessa
  conferma ricevuta due volte vale una volta sola.
- Servirà una tabella dei pagamenti separata dagli alberi, perché le ricevute possono dover restare
  anche quando la famiglia cancella l'albero.
- Cancellare l'albero deve anche interrompere l'abbonamento.

### Regole fissate da subito

- Ciò che è nel piano `base` resta gratuito per chi lo usa già.
- Alla scadenza nulla si cancella: i contenuti premium si possono ancora vedere e scaricare, ma non
  se ne aggiungono di nuovi. Un albero oltre il limite si può ancora correggere e alleggerire.
- Lettura, copia di sicurezza, recupero e cancellazione non sono mai a pagamento.

### Da risolvere prima di vendere

- **Sito:** GitHub Pages non si può usare come hosting gratuito per un'attività commerciale o un
  servizio a pagamento. Andrà spostato su un altro hosting; `config.js` e i file statici lo rendono semplice.
- **Spazio:** voce e video richiedono il piano a pagamento di Supabase. Il prezzo deve coprirlo.
- **Aspetti fiscali e legali:** fatturazione, IVA, condizioni di vendita, recesso. Da vedere con un
  commercialista.
- **Da decidere da te:** servizi, prezzo, abbonamento o pagamento unico.

## Privacy

- Informativa breve: quali dati, dove sono (Supabase, Irlanda), chi li gestisce, a che servono,
  come correggerli o cancellarli. Resta la regola attuale: di chi può essere in vita si tiene solo
  l'anno di nascita.
- Custodire dati di altre famiglie comporta responsabilità che un albero privato non ha. Preparo
  una bozza, ma prima degli inviti va fatta controllare da chi si occupa di privacy.
- **Servono da te:** il nome e un contatto email da scrivere nell'informativa. Saranno pubblici.
- Chi gestisce il database può tecnicamente leggere gli alberi. L'informativa lo dirà.

## Prove e messa online

1. Tutto si prova prima su un database locale con famiglie inventate, mai sui dati veri.
2. Prove del database: la password A non apre, salva o cancella B; inviti usati, scaduti o usati
   due volte insieme; recupero; cancellazione; pulizia delle versioni; limiti di peso; funzioni
   rifiutate a chi non le ha; piano scaduto senza perdita di dati.
3. Prove nel browser, su telefono e computer: creazione, due famiglie sullo stesso dispositivo,
   condivisione, PDF e percorso Caramaschi invariato.
4. Online, solo con il tuo via libera: copia dei dati, database, funzione `film`, pagina. Poi si
   verifica l'albero Caramaschi prima di creare il primo invito.
5. Il controllo giornaliero prova anche una famiglia di test: la sua password non deve aprire
   l'albero Caramaschi.
6. Prova con 2 o 3 famiglie prima di invitarne altre.

## Ordine dei lavori

1. Divisione in file ed elenco delle sezioni, a comportamento invariato.
2. Separazione degli alberi e base dei piani nel database, con le prove.
3. Link per famiglia, nomi e dati separati sul dispositivo.
4. Inviti, creazione e codice di recupero.
5. Gestione, cancellazione e informativa.
6. Controllo giornaliero, README, messa online.

Più avanti, se servono: voce, video, racconto e mappa per tutti, importazione GEDCOM, pagina inviti.

## Scelte mie, da correggere se non vanno

- Codice di recupero invece di account con email.
- Inviti creati da Supabase invece che da una pagina.
- Scadenza di 30 giorni, 30 versioni, 3 MB, password di 10 caratteri.
- Indirizzo attuale del sito anche per le altre famiglie.
- Stripe per i pagamenti futuri; `premium` resta vuoto e invisibile finché non decidi i servizi.
- File separati senza strumenti di compilazione, invece di riscrivere l'app con un framework.
