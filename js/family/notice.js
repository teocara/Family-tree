// ════════════════════════════════════════════════════════════════
//  HOW THE FAMILIES' DATA IS TREATED
// ════════════════════════════════════════════════════════════════
// DRAFT: still to be checked by someone who knows privacy law
// (legal basis, processors, transfers outside the EU). It may only say what this app
// and its database really do: when one of them changes, so does this text. A new text
// needs a new NOTICE_VERSION, which is stored with the family that accepted it.
const NOTICE_VERSION='2027-01';
const noticeContact=()=>{
  if(!CONTACT.name||!CONTACT.email) return ['chi ha mandato l’invito a creare l’albero'];
  const a=bk('a','',CONTACT.email); a.href='mailto:'+CONTACT.email;
  return [CONTACT.name+', ',a];
};
// a heading, then paragraphs; a paragraph is a list of texts and elements
const noticeText=()=>[
  ['Quali dati','Quello che la famiglia scrive nell’albero: nomi, anni e date, parentele, note, foto e ricordi scritti, con il nome di chi li racconta.',
    'Conserviamo anche il nome della famiglia, la data di creazione e la versione di questa pagina che hai letto. Della password e del codice di recupero teniamo solo un’impronta, da cui non si possono rileggere.'],
  ['A che cosa servono','Solo a far costruire e vedere l’albero alla tua famiglia. L’app non ha pubblicità e non conta le visite.'],
  ['Chi li gestisce',['L’app e i dati sono gestiti da ',...noticeContact(),'. A questa persona puoi fare ogni domanda o richiesta.']],
  ['Chi può vederli','Chi ha il link e la password della famiglia: può leggere l’albero e anche modificarlo. Chi ha il link e il codice di recupero può scegliere una password nuova, e quindi entrare, cambiare il nome della famiglia o cancellare tutto.','Chi gestisce il database può tecnicamente leggere gli alberi.'],
  ['Dove sono','L’albero è in un archivio di Supabase, in Irlanda. Le pagine dell’app, senza i dati della famiglia, sono su GitHub; i caratteri di scrittura arrivano da Google.',
    'Come succede con ogni sito, questi servizi ricevono l’indirizzo internet (IP) del tuo dispositivo, e possono trattarlo anche fuori dall’Europa.',
    'Se detti un messaggio invece di scriverlo, il browser può inviare l’audio al suo servizio di dettatura.',
    'Sul tuo dispositivo restano la password, la scelta di chi sei, il nome della famiglia, le funzioni attive dell’albero, le domande che hai saltato, l’ultima novità che hai visto e, dopo un salvataggio, una copia dell’albero. Se l’albero l’hai creato tu, anche il suo indirizzo, e il codice di recupero finché non confermi di averlo salvato. Si tolgono con «Dimentica la password», o cancellando l’albero da questo dispositivo. Il codice di una creazione non finita si toglie invece cancellando i dati del sito dal browser.'],
  ['Persone in vita','Di chi può essere in vita scrivi solo l’anno di nascita. Se non c’è una data di morte e la persona è nata negli ultimi 110 anni, di una data completa l’app tiene solo l’anno.',
    'Prima di aggiungere i parenti in vita, chiedi se sono d’accordo. Per i minorenni chiedi ai genitori.','Nelle note e nei ricordi non scrivere cose delicate, per esempio sulla salute.'],
  ['Correggere, copiare, cancellare','Chi ha la password può correggere o togliere una persona e scaricare una copia dell’albero. Un dato tolto resta nelle copie precedenti finché altri 30 salvataggi non le sostituiscono, e il nome nelle Novità finché non ci sono altre 300 modifiche.',
    'I dati restano finché l’albero esiste. Per cancellarlo tutto serve il codice di recupero, nella pagina «Gestisci l’albero»: con l’albero si eliminano anche le copie precedenti e le Novità. Resta scritto che l’invito è stato usato, e quando. Dell’albero cancellato restano solo il codice casuale del suo link, la data e un’impronta del codice di recupero: servono a confermare che non c’è più. Le copie già scaricate restano a chi le ha, e sui dispositivi degli altri può restarne una finché non riaprono l’albero con la connessione.',
    ['Puoi chiedere di vedere, correggere o cancellare i tuoi dati a ',...noticeContact(),'.']],
  ['Se qualcosa non va','Puoi fare reclamo al Garante per la protezione dei dati personali: www.garanteprivacy.it.'],
];
function openNotice(){
  if($id('notice')) return;
  const from=document.activeElement, box=bk('dialog','notice'), title=bk('h2','','Come trattiamo i dati');
  box.id='notice'; title.id='notice-title'; title.tabIndex=-1; box.setAttribute('aria-labelledby',title.id);
  const close=()=>{ if(!box.isConnected) return; box.remove(); from?.focus(); };
  const text=noticeText().flatMap(([head,...parts])=>[bk('h3','',head),...parts.map(p=>bk('p','',...[].concat(p)))]);
  box.append(bk('div','',title,...text,bk('p','version','Versione '+NOTICE_VERSION),mb('Chiudi','go wide',close)));
  box.addEventListener('close',close);
  box.onclick=e=>{ if(e.target===box) close(); };
  // only this window: not also what is open under it
  box.addEventListener('keydown',e=>{ if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); close(); } });
  document.body.append(box);
  if(box.showModal) box.showModal(); else box.setAttribute('open','');   // iPhones before 15.4
  title.focus({preventScroll:true}); box.scrollTop=0;
}
