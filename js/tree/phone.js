// ════════════════════════════════════════════════════════════════
//  PHONE — "Chi sei?", one family at a time, one question at a time
// ════════════════════════════════════════════════════════════════
const ME_KEY=deviceKey('albero_io'), SKIP_KEY=deviceKey('albero_non_so');      // both stay on this device
const phone=matchMedia('(max-width:640px)');
let me=null, famPid=null, famOn=false, famTrail=[], askNow=null, pickMode='me';
let skipped=[];
try{ me=localStorage.getItem(ME_KEY); skipped=JSON.parse(localStorage.getItem(SKIP_KEY))||[]; }catch(_){}
const keep=(k,v)=>{ try{ v===null?localStorage.removeItem(k):localStorage.setItem(k,v); }catch(_){} };
const mb=(text,cls,fn)=>{ const b=bk('button','mb '+cls,text); b.type='button'; b.onclick=fn; return b; };

// where to start: my family on a phone, the whole tree on a bigger screen
function startView(){
  if(!phone.matches){ famShow(false,true); zoomFit(); return; }
  if(me&&data.persons[me]){ famPid=me; famTrail=[]; famShow(true); return; }
  famShow(false);
  askMe();
}
// not on top of a page opened from a direct link: ask once that is closed
function askMe(){
  setTimeout(()=>{ if(phone.matches&&data&&!document.body.classList.contains('locked')&&me!=='-'&&!data.persons[me]&&!sectionOpen()) openPick('me'); });
}
function famShow(on,still){
  if(on&&!(famPid&&data.persons[famPid])) famPid=data.persons[me]?me:null;
  if(on&&!famPid){ openPick('me'); return; }
  const was=famOn; famOn=on; document.body.classList.toggle('fam-on',on);
  $id('m-fam').setAttribute('aria-pressed',on); $id('m-all').setAttribute('aria-pressed',!on);
  hideQuickbar(); markTab();
  if(on) renderFam();
  // the whole tree opens where you were, at a size that can be read
  else if(!still&&phone.matches){ const p=famPid||me; pos[p]?(scale=.6,centreOn(p)):was||showNewest(); }
}
phone.addEventListener('change',()=>{ if(!document.body.classList.contains('locked')&&data) startView(); });
function markTab(){
  const s=sectionUnder(), tab=!s?'albero':s.menu==='bar'?s.id:'altro';
  $id('mnav').querySelectorAll('button').forEach(b=>b.dataset.tab===tab?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));
}
function navTo(tab){
  closeSheet(); closePick();
  const covered=sectionOpen(); if(tab!=='altro'&&tab!=='aggiungi') closePage();
  if(tab==='ricordi') memo.only=null;
  if(findSection(tab)) showSection(tab);
  if(tab==='statistiche') $id('stats').scrollTop=0;
  if(tab==='albero'){
    closeSections();
    if(!covered&&data.persons[me]){ famPid=me; famTrail=[]; famShow(true); $id('fam').scrollTop=0; }
  }
  if(tab==='aggiungi'){
    const p=famPid||(data.persons[me]?me:null), n=p&&data.persons[p].name;
    openSheet('Aggiungi una persona',[
      ...(p?[['Figlio o figlia di '+n,'',()=>openAdd('child',p)],['Partner di '+n,'',()=>openAdd('partner',p)],['Genitore di '+n,'',()=>openAdd('parent',p)],['Fratello o sorella di '+n,'',()=>openAdd('sibling',p)]]:[]),
      ['Scrivi o detta un messaggio','Per esempio: “Anna è la figlia di Marco, nata nel 1990”',openMsg]]);
  }
  if(tab==='altro') openSheet('Altro',[
    ['Aggiungi una persona','Un parente, o un messaggio scritto o a voce',()=>navTo('aggiungi')],
    ['Cerca una persona','',()=>openPick('find')],
    ['Vedi tutto l’albero','Rimpicciolito, per intero',()=>{ closeSections(); famShow(false,true); zoomFit(true); }],
    ...menuSections('altro').map(s=>[s.title,s.hint,()=>showSection(s.id)]),
    ['Crea il PDF','',openPdf],['Condividi il link','',openShare],
    ['Aggiorna l’albero','Vedi le modifiche degli altri',refreshTree],
    ['Cambia persona',data.persons[me]?'Ora sei '+data.persons[me].name:'Scegli chi sei',()=>openPick('me')],
    ['Scarica una copia di sicurezza','',exportJSON],
    ['Dimentica la password','Su questo telefono',forgetDevice]]);
}
function openSheet(title,items){
  $id('sheet-title').textContent=title;
  $id('sheet-list').replaceChildren(...items.map(([t,sub,fn])=>{ const b=bk('button','',t,sub&&bk('small','',sub)); b.onclick=()=>{ closeSheet(); fn(); }; return bk('li','',b); }));
  $id('sheet').classList.add('open'); $id('sheet-list').querySelector('button').focus({preventScroll:true});
}
function closeSheet(){ $id('sheet').classList.remove('open'); }

// ── "Chi sei?" and search share one list ───────────────────────
function openPick(mode){
  pickMode=mode; hideQuickbar();
  $id('pick-title').textContent=mode==='me'?'Chi sei?':mode==='find'?'Cerca una persona':mode==='mem'?'Di chi è il ricordo?':mode==='a'?'La prima persona':'La seconda persona';
  $id('pick-sub').textContent=mode==='me'?'L’albero si aprirà sulla tua famiglia. La scelta resta solo su questo telefono.':'Anche solo una parte del nome.';
  $id('pick-skip').textContent=mode==='me'?(data.persons[me]?'Annulla':'Non mi trovo, fammi solo guardare'):mode==='find'?'Chiudi':'Annulla';
  $id('pick-q').value=''; $id('pick').classList.add('open'); pickList();
  if(mode==='find'||!phone.matches) $id('pick-q').focus();
}
function closePick(){ $id('pick').classList.remove('open'); }
function pickSkip(){
  closePick();
  if(pickMode==='me'&&!data.persons[me]){ me='-'; keep(ME_KEY,me); toast('Puoi scegliere chi sei da Altro, “Cambia persona”'); }
}
// people who may be holding the phone: nobody with a date of death, and only the last generations
function livingLikely(){
  const recent=Object.values(data.persons).filter(p=>yearOf(p.birth)>=1925&&pos[p.id]).map(p=>pos[p.id].y);
  const top=recent.length?Math.min(...recent):-Infinity;
  return Object.values(data.persons).filter(p=>!p.death&&p.alive!==false&&(p.alive||yearOf(p.birth)?p.alive||yearOf(p.birth)>=1925:pos[p.id]&&pos[p.id].y>=top-20));
}
function pickList(){
  const q=words($id('pick-q').value);
  let list=q.length?Object.values(data.persons).filter(p=>{ const n=words(p.name); return q.every(w=>n.some(x=>x.startsWith(w))); }):pickMode==='find'?[]:livingLikely();
  if(pickMode==='a'||pickMode==='b') list=list.filter(p=>p.id!==bond[pickMode==='a'?'b':'a']);
  list=list.sort((a,b)=>a.name.localeCompare(b.name,'it')||(yearOf(a.birth)||9999)-(yearOf(b.birth)||9999));
  $id('pick-list').replaceChildren(...list.map(p=>{
    const more=whoIs(p.id).slice(p.name.length).replace(/^ \(|\)$/g,'');
    const b=bk('button','',avatar(p),bk('span','',bk('b','',p.name),more&&bk('small','',more)));
    b.onclick=()=>picked(p.id); return bk('li','',b);
  }),...(q.length&&!list.length?[bk('li','none','Nessuno con questo nome. Prova solo con il nome di battesimo.')]:[]));
  $id('pick-list').scrollTop=0;
}
function picked(pid){
  closePick();
  if(pickMode==='a'||pickMode==='b'){ bond[pickMode]=pid; renderBond(); return; }
  if(pickMode==='mem'){ memo.pid=pid; drawMemories(); return; }
  closeSections({except:pickMode==='me'?'parentela':null});   // changing who I am leaves that page open
  if(pickMode==='me'){ me=pid; keep(ME_KEY,pid); famTrail=[]; famPid=pid; famShow(true); $id('fam').scrollTop=0; }
  else { if(lineSet&&!lineSet.has(pid)) showLine(null); goToPerson(pid); }
}

// ── One person with the family around them ─────────────────────
function avatar(p){
  if(p.photo){ const i=bk('img','av'); i.src=p.photo; i.alt=''; return i; }
  const e=bk('span','av',p.name.split(/\s+/).filter(w=>/^\p{Lu}/u.test(w)).map(w=>[...w][0]).slice(0,2).join('')||'?'); e.setAttribute('aria-hidden','true'); return e;
}
const lit=i=>living.has(i)?' alive':'';
const lifeSpan=p=>p.birth&&p.death?p.birth+'–'+p.death:p.death?'† '+p.death:p.birth||'';
function kin(pid){
  const up=data.unions.filter(u=>u.children.includes(pid)), mine=unionsWithPartner(pid), uniq=a=>[...new Set(a)].filter(i=>i!==pid&&data.persons[i]);
  const born=a=>a.sort((x,y)=>(yearOf(data.persons[x].birth)||9999)-(yearOf(data.persons[y].birth)||9999));
  return {parents:uniq(up.flatMap(u=>u.partners)),siblings:born(uniq(up.flatMap(u=>u.children))),partners:uniq(mine.flatMap(u=>u.partners)),children:born(uniq(mine.flatMap(u=>u.children)))};
}
function famGo(pid){ if(famPid&&famPid!==pid) famTrail.push(famPid); famPid=pid; famShow(true); $id('fam').scrollTop=0; }
// On your own page: the newest memory about someone else
function lastMemory(p){
  if(p.id!==me) return null;
  const [m]=newestFirst(Object.values(data.persons).filter(q=>q.id!==p.id).flatMap(q=>(q.mem||[]).map(m=>({...m,q}))));
  return m?bk('section','',bk('h3','','L’ultimo ricordo'),memoCard(m.q,m,false,true),mb('Tutti i ricordi','wide plain',()=>navTo('ricordi'))):null;
}
function renderFam(){
  const p=data.persons[famPid];
  if(!p){ famTrail=[]; famPid=null; famShow(!!data.persons[me]); return; }
  const k=kin(famPid), box=$id('fam');
  const tile=i=>{ const x=data.persons[i], b=bk('button','tile'+lit(i),avatar(x),bk('span','',bk('b','',x.name),lifeSpan(x)&&bk('small','',lifeSpan(x)))); b.onclick=()=>famGo(i); return b; };
  const add=(t,rel)=>{ const b=bk('button','tile add','+ '+t); b.onclick=()=>openAdd(rel,p.id); return b; };
  const group=(title,ids,...more)=>bk('section','',bk('h3','',title),bk('div','row',...ids.map(tile),...more));
  const photo=mb(p.photo?'Modifica':'Aggiungi una foto','',()=>p.photo?openEdit(p.id):askPhoto(p.id));
  famTrail=famTrail.filter(i=>data.persons[i]);
  const back=famTrail.length?bk('div','fam-back',mb('← '+data.persons[famTrail.at(-1)].name,'',()=>{ famPid=famTrail.pop(); renderFam(); box.scrollTop=0; }),
    data.persons[me]&&famPid!==me&&famTrail.at(-1)!==me?mb('Torna a me','',()=>{ famPid=me; famTrail=[]; renderFam(); box.scrollTop=0; }):null):null;
  // couple by couple, in the order of the people below them; small, without photos and dates,
  // so that the name of the person in the middle is on the screen from the start
  const couples=ids=>ids.map(i=>kin(i).parents).filter((c,n,all)=>c.length&&all.findIndex(o=>o.join()===c.join())===n);
  const grand=couples(k.parents), great=couples(grand.flat());
  // a name goes to a new line between its words; only a word too long for the tile is divided
  const small=i=>{ const n=data.persons[i].name, b=bk('button','tile'+lit(i),bk('b',/[^\s-]{11}/.test(n)?'long':'',n)); b.onclick=()=>famGo(i); return b; };
  const elders=bk('div','elders',...[['Bisnonni',great],['Nonni',grand]].flatMap(([title,rows])=>rows.length?[bk('h3','',title),bk('div','couples'+(rows.length>1?' two':''),...rows.map(c=>bk('div','couple',...c.map(small)))),bk('div','stem')]:[]));
  box.replaceChildren(...[back,grand.length?elders:null,
    bk('h3','','Genitori'),
    bk('div','row',...k.parents.map(tile),k.parents.length<2?add('Genitore','parent'):null), bk('div','stem'),
    bk('div','hero'+lit(p.id),avatar(p),bk('h2','',p.name),lifeSpan(p)&&bk('p','',lifeSpan(p)),p.note&&bk('p','',p.note),
      bk('div','acts',photo,p.photo?null:mb('Modifica','',()=>openEdit(p.id)),p.id===me?null:mb('Che parentela abbiamo?','',()=>bondFrom(p.id)),mb('Racconta un ricordo','',()=>memOf(p.id,true)),mb('Tutti gli antenati','',()=>{ famShow(false,true); showLine(p.id); scale=.55; centreOn(p.id); panY+=wrap.clientHeight*.25; applyT(); }))),
    ask(),
    p.mem?.length?bk('section','',bk('h3','',p.mem.length===1?'Un ricordo':'Ricordi'),...newestFirst(p.mem).slice(0,2).map(m=>memoCard(p,m)),p.mem.length>2?mb(`Leggi tutti i ${p.mem.length} ricordi`,'wide plain',()=>memOf(p.id)):null):null,
    lastMemory(p),
    group('Partner',k.partners,k.partners.length?null:add('Partner','partner')),
    group('Figli',k.children,add('Figlio/a','child')),
    group('Fratelli e sorelle',k.siblings,k.parents.length?add('Fratello/sorella','sibling'):null)
  ].filter(Boolean));
}

// ── "Aiutaci a completare": one birth year at a time, closest relatives first ──
function nearness(from){
  const d=new Map([[from,0]]), q=[from];
  for(const c of q) data.unions.forEach(u=>{ const all=[...u.partners,...u.children]; if(all.includes(c)) all.forEach(i=>{ if(data.persons[i]&&!d.has(i)){ d.set(i,d.get(c)+1); q.push(i); } }); });
  return d;
}
function nextQuestion(){
  if(!data.persons[me]) return null;
  const out=[];
  nearness(me).forEach((d,i)=>{
    const p=data.persons[i];
    if(d>6) return;                                  // too far away to know
    if(!yearOf(p.birth)&&!skipped.includes('y'+i)) out.push({id:i,kind:'y',d});
  });
  return out.sort((a,b)=>a.d-b.d)[0]||null;
}
function skipAsk(){ skipped.push(askNow.kind+askNow.id); keep(SKIP_KEY,JSON.stringify(skipped)); redrawAsk(); }
function redrawAsk(){ $id('fam').querySelector('.ask')?.replaceWith(ask()||''); }
function ask(){
  if(famPid!==me) return null;
  const all=Object.values(data.persons), known=all.filter(p=>yearOf(p.birth)).length;
  const meter=bk('div','meter',bk('i','')); meter.firstChild.style.width=known/all.length*100+'%';
  const count=bk('p','',`Conosciamo l’anno di nascita di ${known} persone su ${all.length}.`), box=bk('section','ask',bk('h3','','Aiutaci a completare'));
  askNow=nextQuestion();
  if(!askNow){ box.append(bk('p','q','Grazie, per ora è tutto!'),meter,count); if(skipped.some(s=>s[0]==='y')) box.append(mb('Rivedi le domande saltate','',()=>{ skipped=[]; keep(SKIP_KEY,null); redrawAsk(); })); return box; }
  const {id}=askNow, p=data.persons[id], who=id===me?'':whoIs(id).slice(p.name.length).replace(/^ \(|\)$/g,'');
  const f=bk('form',''), i=bk('input',''), err=bk('p','err'), c=bk('input',''), ok=bk('button','mb go','Salva');
  i.type='text'; i.inputMode='numeric'; i.maxLength=4; i.placeholder='Per esempio 1950'; i.setAttribute('aria-label','Anno di nascita di '+p.name); c.type='checkbox'; err.setAttribute('role','alert');
  f.append(i,ok);
  f.onsubmit=async e=>{
    e.preventDefault();
    const y=i.value.trim(), now=new Date().getFullYear(), k=kin(id), py=k.parents.map(x=>yearOf(data.persons[x].birth)).filter(Boolean), cy=k.children.map(x=>yearOf(data.persons[x].birth)).filter(Boolean);
    if(!/^\d{4}$/.test(y)||+y>now||+y<1300){ err.textContent='Scrivi l’anno con quattro cifre, per esempio 1950.'; return; }
    if(py.some(x=>+y<x+12)||cy.some(x=>+y>x-12)){ err.textContent='Questo anno non torna con quello di genitori o figli. Controlla.'; return; }
    ok.disabled=true; ok.textContent='Salvo…';
    await saveAnswer(id,'birth',(c.checked?'circa ':'')+y);
  };
  box.append(bk('p','q',id===me?'In che anno sei nato o nata?':`Qual è l’anno di nascita di ${p.name}?`),who&&bk('p','',who),f,err,bk('label','',c,'Non sono sicuro, è circa'),mb('Non lo so, passa alla prossima','plain wide',skipAsk),meter,count);
  return box;
}
let askPhotoFor=null;
function askPhoto(pid){ askPhotoFor=pid; $id('ask-photo').value=''; $id('ask-photo').click(); }
$id('ask-photo').addEventListener('change',e=>{ const f=e.target.files[0], pid=askPhotoFor; if(f) handlePhotoFile(f,url=>saveAnswer(pid,'photo',url)); });
// An answer goes on top of what the others have saved meanwhile, and is saved at once.
async function takeLatest(){
  try{ if(!dirty&&cloudOn()&&await remoteIsNewer()){ useRemote(await cloudLoad()); dismissUpdateBanner(); } }catch(_){}  // offline: saveTree says so
}
async function saveAnswer(pid,field,value){
  await takeLatest();
  if(treeTooNew(data)){ render(); sayRefused('too_new'); return; }
  const p=data.persons[pid];
  if(!p||(field==='birth'&&yearOf(p.birth))){ render(); toast('Qualcun altro ha già risposto, grazie lo stesso!'); return; }
  p[field]=value; markDirty(); render();
  await saveTree();
}

