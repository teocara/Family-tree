// ════════════════════════════════════════════════════════════════
//  CHE PARENTELA ABBIAMO?
// ════════════════════════════════════════════════════════════════
const BOND_HASH='#parentela';
const bond={a:null,b:null};
function bondOpen(){ return $id('bond').classList.contains('open'); }
function openBond(){
  hideQuickbar(); closeSearch(); closeStory(); closeStats(); closePage();
  ['a','b'].forEach(k=>{ if(!data.persons[bond[k]]) bond[k]=null; });
  if(!bond.a&&data.persons[me]&&bond.b!==me) bond.a=me;
  $id('bond').classList.add('open'); $id('bond').scrollTop=0;
  if(location.hash!==BOND_HASH) location.hash=BOND_HASH;
  renderBond(); markTab(); $id('bond-close').focus({preventScroll:true});
}
function closeBond(){
  if(!bondOpen()) return;
  $id('bond').classList.remove('open'); markTab(); askMe();
  if(location.hash===BOND_HASH) history.replaceState(null,'',location.pathname+location.search);
}
// from a person's card: compared with me, or with someone still to choose
function bondFrom(pid){
  if(data.persons[me]&&me!==pid){ bond.a=me; bond.b=pid; } else { bond.a=pid; bond.b=null; }
  openBond(); if(!bond.b) openPick('b');
}
// Nearest ancestor(s) in common: da and db are the generations up from a and from b
function blood(a,b){
  const A=ancestorsOf(a), B=ancestorsOf(b); let best=null;
  A.forEach((da,i)=>{ const db=B.get(i); if(db!==undefined&&(!best||da+db<best.da+best.db)) best={id:i,da,db}; });
  if(!best) return null;
  const mate=data.unions.filter(u=>u.partners.includes(best.id)).flatMap(u=>u.partners).find(i=>i!==best.id&&A.get(i)===best.da&&B.get(i)===best.db);
  const up=p=>{                                  // the people from p up to the one below the ancestor
    const out=[p]; let c=p;
    while(c!==best.id){ c=kin(c).parents.find(x=>{ const d=ancestorsOf(x).get(best.id); return d!==undefined&&d===ancestorsOf(c).get(best.id)-1; }); out.push(c); }
    return out.slice(0,-1);
  };
  return {...best,a,b,common:mate?[best.id,mate]:[best.id],ups:[up(a),up(b)]};
}
const GRADE=['','','primo','secondo','terzo','quarto','quinto','sesto','settimo','ottavo'];
const cousins=n=>GRADE[n]?`di ${GRADE[n]} grado`:`alla lontana (${n}ª generazione)`;
const elder=n=>['','genitore','nonno/a','bisnonno/a','trisnonno/a'][n]||null;
const younger=n=>['','figlio/a','nipote','bisnipote','trisnipote'][n]||null;
// "X è … di Y", or a word for both when it works both ways
function bloodWords(r){
  const {da,db}=r, X=data.persons[r.a].name, Y=data.persons[r.b].name;
  const says=(w,x=X,y=Y)=>({title:`${x} è ${w} di ${y}`});
  if(da===0) return says(elder(db)||`antenato/a, ${db} generazioni prima,`);
  if(db===0) return elder(da)?says(younger(da)):says(`antenato/a, ${da} generazioni prima,`,Y,X);
  if(da===1&&db===1){
    return {title:`${X} e ${Y} sono fratelli o sorelle`};
  }
  if(da===1||db===1){
    const n=Math.max(da,db), [o,y]=da===1?[X,Y]:[Y,X];
    return says(['','','zio/a','prozio/a'][n]||`fratello o sorella di un antenato, ${n-1} generazioni prima,`,o,y);
  }
  if(da===db) return {title:`${X} e ${Y} sono cugini ${cousins(da)}`,more:da<5?`Hanno ${r.common.length>1?'due':'uno dei'} ${['','','nonni','bisnonni','trisnonni'][da]} in comune.`:''};
  const n=Math.min(da,db), gap=Math.abs(da-db), [o,y]=da<db?[X,Y]:[Y,X];
  return {title:`${o} è cugino/a ${cousins(n)} di ${['','un genitore','un nonno o una nonna','un bisnonno o una bisnonna'][gap]||`un antenato, ${gap} generazioni prima,`} di ${y}`};
}
// Shortest way between two people through parents, children and partners
function walkTo(a,b){
  const from=new Map([[a,null]]), q=[a];
  for(const c of q){
    if(c===b) break;
    const k=kin(c), go=(i,w)=>{ if(!from.has(i)){ from.set(i,{c,w}); q.push(i); } };
    k.partners.forEach(i=>go(i,'partner di')); k.parents.forEach(i=>go(i,'figlio/a di')); k.children.forEach(i=>go(i,'genitore di'));
  }
  if(!from.has(b)) return null;
  const out=[]; for(let i=b;i;i=from.get(i)?.c) out.unshift({id:i,w:from.get(i)?.w}); return out;
}
function findBond(a,b){
  const N=i=>data.persons[i].name, r=blood(a,b);
  if(r) return {...bloodWords(r),blood:r};
  const way=walkTo(a,b);
  if(!way) return {title:'Non c’è ancora un legame nell’albero',more:'Forse manca qualche persona nel mezzo. La conosci? Aggiungila tu.'};
  if(kin(a).partners.includes(b)) return {title:`${N(a)} e ${N(b)} sono una coppia`};
  // through one partner: (partner of x) related to y
  let best=null;
  [[a,b],[b,a]].forEach(([x,y])=>kin(x).partners.forEach(p=>{ const s=blood(p,y); if(s&&(!best||s.da+s.db<best.s.da+best.s.db)) best={x,y,p,s}; }));
  if(best){
    const {x,y,p,s}=best, key=s.da+','+s.db, w={'0,1':'partner del genitore','1,0':'genero o nuora','1,1':'cognato/a','1,2':'zio/a acquisito/a','2,1':'nipote acquisito/a'}[key];
    if(key==='1,0') return {title:`${N(x)} è ${w} di ${N(y)}`,more:`${N(y)} è suocero/a di ${N(x)}.`,way};
    if(w) return {title:key==='1,1'?`${N(a)} e ${N(b)} sono cognati`:`${N(x)} è ${w} di ${N(y)}`,more:`${N(x)} è partner di ${N(p)}.`,way};
    return {title:'Parenti acquisiti',more:`${N(x)} è partner di ${N(p)}. ${bloodWords(s).title}.`,way};
  }
  return {title:'Non sono parenti, ma la famiglia li unisce',more:`Bastano ${way.length-1} passaggi per andare dall’uno all’altro.`,way};
}
function surprise(){
  const all=livingLikely().map(p=>p.id), a=data.persons[me]?me:bond.a||all[Math.random()*all.length|0];
  const pool=all.filter(i=>i!==a&&i!==bond.b&&walkTo(a,i)); if(!pool.length) return;
  bond.a=a; bond.b=pool[Math.random()*pool.length|0]; renderBond();
}
function bondTile(i,cls=''){
  const p=data.persons[i], b=bk('button','tile '+cls+lit(i),avatar(p),bk('span','',bk('b','',p.name),lifeSpan(p)&&bk('small','',lifeSpan(p)))); b.type='button';
  b.onclick=()=>{ closeBond(); if(lineSet&&!lineSet.has(i)) showLine(null); goToPerson(i); }; return b;
}
function renderBond(){
  const box=$id('bond-body');
  const slot=k=>{ const p=data.persons[bond[k]], b=p?bk('button','tile chosen'+lit(p.id),avatar(p),bk('span','',bk('b','',p.name),bk('small','','Cambia'))):bk('button','tile add',k==='a'?'Scegli la prima persona':'Scegli la seconda persona'); b.type='button'; b.onclick=()=>openPick(k); return b; };
  const out=[bk('h2','','Che parentela abbiamo?'),bk('div','who2',slot('a'),slot('b')),bk('div','acts',mb('Sorprendimi con due persone','',surprise))];
  if(bond.a&&bond.b){
    const r=findBond(bond.a,bond.b), ans=bk('div','answer',bk('h3','',r.title),r.more&&bk('p','',r.more),mb('Invia il risultato','',()=>sendBond(r))); ans.setAttribute('role','status'); out.push(ans);
    const stem=()=>bk('div','stem');
    if(r.blood){
      const {common,ups}=r.blood, sides=ups.map(u=>[...u].reverse()).filter(u=>u.length);
      const column=u=>{ const long=u.length>7, shown=long?[...u.slice(0,3),null,...u.slice(-3)]:u;
        return bk('div','',...shown.flatMap((i,n)=>[n?stem():null,i?bondTile(i,i===bond.a||i===bond.b?'chosen':''):bk('p','more',`altre ${u.length-6} generazioni`)]).filter(Boolean)); };
      const direct=sides.length<2;
      if(!direct) out.push(bk('h4','',common.length>1?'Antenati in comune':'Antenato/a in comune'));
      out.push(bk('div','top',...(direct?[common.find(i=>i===bond.a||i===bond.b)]:common).map(i=>bondTile(i,i===bond.a||i===bond.b?'chosen':''))),
        direct?stem():bk('div','fork'),bk('div','branches'+(direct?' one':''),...sides.map(column)));
    } else if(r.way) out.push(bk('div','chain',...r.way.flatMap((s,n)=>[n?bk('p','link',s.w):null,bondTile(s.id,n===0||n===r.way.length-1?'chosen':'')]).filter(Boolean)));
  }
  box.replaceChildren(...out);
}
async function sendBond(r){
  const url=location.origin==='null'?location.href:location.origin+location.pathname+BOND_HASH, text=`👥 ${r.title}!${r.more?' '+r.more:''}\nE tu, che parentela hai? Scoprilo qui: ${url}`;
  if(navigator.share){ try{ await navigator.share({text}); return; }catch(e){ if(e.name==='AbortError') return; } }
  try{ await navigator.clipboard.writeText(text); toast('Copiato: ora incollalo in un messaggio','ok'); }catch(_){ fallbackCopy(text); }
}

