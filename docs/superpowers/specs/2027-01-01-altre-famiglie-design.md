# La stessa app per altre famiglie — progetto

Stato: **da approvare**. Nessun codice è stato scritto.

## Perché

Far costruire ad altre famiglie il loro albero con l'app che la famiglia Caramaschi usa già,
senza installare nulla e senza che una famiglia possa vedere i dati di un'altra.

**Deciso con te:** stessa app di base, alberi separati, servizio gratuito, solo su invito per
famiglie che conosci, prima versione senza voce, video, racconto e mappa.

**Da non fare:** cambiare link, password o aspetto dell'albero Caramaschi; mettere dati di
famiglia in questo repository, che è pubblico; rendere il servizio aperto a chiunque o a pagamento.

## Strade considerate

| Strada | Pro | Contro |
|---|---|---|
| **Una sola app, molti alberi (scelta)** | Parte subito; ogni miglioria vale per tutti | I dati delle famiglie li custodisci tu |
| Una copia per famiglia | Dati del tutto divisi | Installazione e aggiornamenti ripetuti |
| File sul dispositivo | Niente da custodire | Si perde l'albero condiviso |

All'inizio avevo proposto un sito e un archivio nuovi. Hai scelto la stessa app, quindi si usano
lo stesso `index.html`, lo stesso sito e lo stesso progetto Supabase. La separazione sta nel database.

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
  funzioni attive, versione dell'informativa accettata, data. La password attuale dei Caramaschi
  passa qui come hash, senza doverla conoscere o cambiare.
- `family_private.invites`: hash del codice, nota, scadenza, uso, albero creato.
- `check_password` riceve **anche l'id dell'albero** e confronta solo la password di quella famiglia.
  Oggi la password è unica e non guarda l'id: con più alberi aprirebbe tutto. La vecchia versione
  della funzione va eliminata. Albero inesistente e password errata danno la stessa risposta.
- Nuove funzioni pubbliche: `check_invite`, `create_family`, `reset_password`, `rename_family`,
  `delete_family`. Creazione dell'albero e consumo dell'invito avvengono in un'unica transazione.
- Nomi e parametri delle funzioni attuali non cambiano: le pagine già aperte continuano a salvare.
- Racconto, mappa, video, registrazioni e filmati sono consentiti solo agli alberi che li hanno
  attivi. Il controllo è nel database e nella funzione `film`, non solo nella pagina.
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
   due volte insieme; recupero; cancellazione; pulizia delle versioni; limiti di peso.
3. Prove nel browser, su telefono e computer: creazione, due famiglie sullo stesso dispositivo,
   condivisione, PDF e percorso Caramaschi invariato.
4. Online, solo con il tuo via libera: copia dei dati, database, funzione `film`, pagina. Poi si
   verifica l'albero Caramaschi prima di creare il primo invito.
5. Il controllo giornaliero prova anche una famiglia di test: la sua password non deve aprire
   l'albero Caramaschi.
6. Prova con 2 o 3 famiglie prima di invitarne altre.

## Ordine dei lavori

1. Separazione degli alberi nel database, con le prove.
2. Link per famiglia, nomi e dati separati sul dispositivo.
3. Inviti, creazione e codice di recupero.
4. Gestione, cancellazione e informativa.
5. Controllo giornaliero, README, messa online.

Più avanti, se servono: voce, video, racconto e mappa per tutti, importazione GEDCOM, pagina inviti.

## Scelte mie, da correggere se non vanno

- Codice di recupero invece di account con email.
- Inviti creati da Supabase invece che da una pagina.
- Scadenza di 30 giorni, 30 versioni, 3 MB, password di 10 caratteri.
- Indirizzo attuale del sito anche per le altre famiglie.
