// ── Novità: the database notes what each save changed ───────────
addSection({id:'novita',title:'Novità',menu:'bar',open(){ news=null; drawNews(); },draw:()=>drawNews()});
const later=(a,b)=>!!a&&(!b||new Date(a)>new Date(b));
function newsDot(){ document.body.classList.toggle('has-news',later(newsAt,seenAt)); }
function newsSeen(at){ if(later(at,seenAt)){ seenAt=at; keep(SEEN_KEY,at); } newsDot(); }
// my own save is no news to me, unless something else was still unread
function ownSave(at){ if(seenAt&&!later(newsAt,seenAt)){ newsAt=at; newsSeen(at); } }
function drawNews(){
  const box=$id('extra-body'), head=[bk('h2','','Novità'),bk('p','lead','Che cosa è cambiato nell’albero, dalla modifica più recente.')];
  if(news){ box.replaceChildren(...head,...newsDays()); return; }
  const wait=bk('p','gone','Carico le novità…'); wait.setAttribute('role','status'); box.replaceChildren(...head,wait);
  const mine=drawNews.turn=(drawNews.turn||0)+1;
  rpc('get_news',{}).then(r=>{
    if(mine!==drawNews.turn) return;
    if(!Array.isArray(r?.news)) throw new Error('no news');
    news=r.news; if(news[0]) newsSeen(news[0].at);
    if(page==='novita') drawNews();
  }).catch(()=>{ if(mine===drawNews.turn&&page==='novita') box.replaceChildren(...head,bk('p','gone','Non riesco a caricare le novità. Controlla la connessione.'),bk('div','acts',mb('Riprova','',drawNews))); });
}
function newsDays(){
  const days=new Map(), key=d=>d.toLocaleDateString('sv');
  news.forEach(n=>{ const d=new Date(n.at), k=key(d); if(!days.has(k)) days.set(k,{d,ev:[]}); days.get(k).ev.push(...n.events); });
  const today=key(new Date()), y=new Date(); y.setDate(y.getDate()-1);
  const out=[];
  days.forEach(({d,ev},k)=>{
    const P=data.persons, ids=kind=>[...new Set(ev.filter(e=>e.k===kind).map(e=>e.id))], fresh=ids('new');
    const now=kind=>ids(kind).filter(i=>P[i]&&!fresh.includes(i)), gone=ev.filter(e=>e.k==='gone'&&!fresh.includes(e.id)&&!P[e.id]).map(e=>e.name);
    const more=ev.reduce((n,e)=>n+(e.k==='more'?e.n:0),0);              // a save with too many changes lists only the first
    const about=i=>whoIs(i).slice(P[i].name.length).replace(/^ \(|\)$/g,'');
    const group=(title,list,small,fn)=>list.length?[bk('h4','',title),bk('div','row',...list.map(i=>pageTile(i,small(i),fn&&(()=>fn(i)))))]:[];
    const parts=[
      ...group('Nuove persone',fresh.filter(i=>P[i]),about),
      ...group('Nuovi ricordi',ids('mem').filter(i=>P[i]?.mem?.length),()=>'Leggi',i=>memOf(i)),
      ...group('Nuove foto',now('photo').filter(i=>P[i].photo),()=>''),
      ...group('Date aggiunte o corrette',[...new Set([...now('birth'),...now('death')])],i=>lifeSpan(P[i])),
      ...group('Altri dettagli',[...new Set([...now('note'),...now('name')])].filter(i=>!now('birth').includes(i)),i=>P[i].note||''),
      ...(gone.length?[bk('h4','','Non sono più nell’albero'),bk('p','gone',itList([...new Set(gone)]))]:[]),
      ...(more?[bk('p','gone',`Altre modifiche non elencate, perché qui non ci stanno tutte: ${more}.`)]:[])];
    if(parts.length) out.push(bk('h3','',k===today?'Oggi':k===key(y)?'Ieri':d.toLocaleDateString('it',{weekday:'long',day:'numeric',month:'long'})),...parts);
  });
  return out.length?out:[bk('p','gone','Ancora nessuna novità. Aggiungi tu la prima: una persona, un anno o un ricordo.')];
}

