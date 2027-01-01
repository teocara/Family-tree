const yearOf=s=>{ const m=String(s||'').match(/\b(\d{4})\b/); return m?+m[1]:null; };
const itList=a=>new Intl.ListFormat('it',{type:'conjunction'}).format(a);
const plural=(n,one,many)=>n+' '+(n===1?one:many);
const nameKey=w=>w.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();

function computeStats(){
  const P=data.persons, ids=Object.keys(P);
  const U=data.unions.map(u=>({partners:u.partners.filter(x=>P[x]),children:u.children.filter(x=>P[x])}));
  const parents={}, kids={}, links={};
  ids.forEach(i=>{ parents[i]=new Set(); kids[i]=new Set(); links[i]=[]; });
  const couples=new Set();
  U.forEach(u=>{
    if(u.partners.length===2){
      const [a,b]=u.partners; couples.add([a,b].sort().join());
      links[a].push([b,0]); links[b].push([a,0]);
    }
    u.partners.forEach(p=>u.children.forEach(c=>{
      parents[c].add(p); kids[p].add(c); links[p].push([c,1]); links[c].push([p,-1]);
    }));
  });

  const descendants=start=>{
    const seen=new Set(), queue=[...start];
    while(queue.length) kids[queue.pop()].forEach(c=>{ if(!seen.has(c)){ seen.add(c); queue.push(c); } });
    start.forEach(i=>seen.delete(i));
    return seen;
  };

  // Founding families: parents with no recorded parents of their own. A person
  // who married into a known family isn't a founder. Two unions that share a
  // founder (remarriage) are one family.
  const families=[];
  ids.forEach(c=>{
    const ps=[...parents[c]];
    if(!ps.length || ps.some(p=>parents[p].size)) return;
    const hits=families.filter(f=>ps.some(p=>f.founders.has(p)));
    const f=hits[0]||{founders:new Set()};
    if(!hits.length) families.push(f);
    hits.slice(1).forEach(h=>{ h.founders.forEach(p=>f.founders.add(p)); families.splice(families.indexOf(h),1); });
    ps.forEach(p=>f.founders.add(p));
  });
  // Also someone who married into a known family but gave their surname to a branch
  // (their own parents are unknown, so nobody else stands for that family).
  const founding=new Set(families.flatMap(f=>[...f.founders]));
  ids.forEach(i=>{
    if(parents[i].size||founding.has(i)||!kids[i].size||!surname(P[i].name)) return;
    if([...descendants([i])].some(c=>surname(P[c].name)===surname(P[i].name))) families.push({founders:new Set([i])});
  });
  families.forEach(f=>{
    f.founders=[...f.founders]; f.desc=descendants(f.founders); f.name=familyName(f);
  });
  families.sort((a,b)=>b.desc.size-a.desc.size || a.name.localeCompare(b.name,'it'));

  // Generations: partners share one, children are one below. Starting from the
  // largest connected group means late-born "founders" (a spouse's parents) land
  // beside their contemporaries instead of at the top.
  let main=[], seenAll=new Set();
  ids.forEach(i=>{
    if(seenAll.has(i)) return;
    const gen=new Map([[i,0]]), queue=[i];
    for(const a of queue) for(const [b,d] of links[a]) if(!gen.has(b)){ gen.set(b,gen.get(a)+d); queue.push(b); }
    queue.forEach(x=>seenAll.add(x));
    if(gen.size>main.length) main=[...gen];
  });
  const lowest=main.reduce((m,[,g])=>Math.min(m,g),Infinity), generations=[];
  main.forEach(([i,g])=>{ (generations[g-lowest]=generations[g-lowest]||[]).push(i); });

  const born=ids.filter(i=>yearOf(P[i].birth)), years=born.map(i=>yearOf(P[i].birth));
  const withYear=y=>born.filter(i=>yearOf(P[i].birth)===y);
  const lives=born.filter(i=>yearOf(P[i].death)).map(i=>({id:i,age:yearOf(P[i].death)-yearOf(P[i].birth)}));
  const best=(list,val)=>{ const m=Math.max(0,...list.map(val)); return {value:m,items:m?list.filter(x=>val(x)===m):[]}; };

  const first={};
  ids.forEach(i=>{
    const w=P[i].name.trim().split(/\s+/); if(w.length>1 && /^don$/i.test(w[0])) w.shift();
    if(!P[i].unknown && w[0]) first[w[0]]=(first[w[0]]||0)+1;
  });
  // Top names, never cutting a tie in half: a tier that doesn't fit is dropped.
  let names=Object.entries(first).filter(e=>e[1]>1).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'it'));
  if(names.length>8){ const cut=names[8][1]; names=names.filter(e=>e[1]>cut); }
  return { P, total:ids.length, couples:couples.size, families, generations,
    unlinked:ids.length-main.length, born:born.length,
    oldest:years.length?withYear(Math.min(...years)):[], newest:years.length?withYear(Math.max(...years)):[],
    longest:best(lives,l=>l.age), siblings:best(U,u=>u.children.length),
    roots:best(ids,i=>families.filter(f=>f.desc.has(i)).length),
    names };
}
// The surname most descendants carry; if none does, the founders' own surnames.
function surname(name){ const w=name.trim().split(/\s+/); return w.length>1?nameKey(w.at(-1)):''; }
function familyName(f){
  const words=f.founders.map(i=>data.persons[i].name.trim().split(/\s+/)).filter(w=>w.length>1);
  const lastNames=[...f.desc].map(i=>data.persons[i].name.trim().split(/\s+/)).filter(w=>w.length>1).map(w=>nameKey(w[w.length-1]));
  let name='', top=0;
  words.flat().forEach(w=>{ const n=lastNames.filter(l=>l===nameKey(w)).length; if(n>top){ top=n; name=w; } });
  // A surname can change along the way (da Crema, Cremaschi, Caramaschi): when most
  // descendants carry another one, that is how the family is known.
  const tally={}; lastNames.forEach(n=>tally[n]=(tally[n]||0)+1);
  const [main,n]=Object.entries(tally).sort((a,b)=>b[1]-a[1])[0]||['',0];
  if(n>=5&&n>top*2&&n>lastNames.length/2) return [...f.desc].map(i=>data.persons[i].name.trim().split(/\s+/)).find(w=>w.length>1&&nameKey(w.at(-1))===main).at(-1);
  if(!words.length) return itList(f.founders.map(i=>data.persons[i].name));
  return name || [...new Set(words.map(w=>w[w.length-1]))].join(' · ') || data.persons[f.founders[0]].name;
}

function renderStats(){
  const box=document.getElementById('stats-body');
  if(!data){ box.textContent='Caricamento…'; return; }
  const s=computeStats(), nm=i=>s.P[i].name;
  // textContent throughout: names come from the shared tree and are untrusted
  const el=(tag,cls,...kids)=>{ const e=document.createElement(tag); if(cls)e.className=cls; e.append(...kids.filter(k=>k!=null&&k!=='')); return e; };
  const row=(name,sub,n,max)=>{
    const fill=el('div','st-fill'); fill.style.setProperty('--v',max?n/max:0);
    return el('div','st-row', el('div','',el('div','st-name',name),sub?el('div','st-sub',sub):null), el('div','st-track',fill,el('span','st-num',String(n))));
  };
  const section=(title,lede,...rows)=>el('section','',el('h3','',title),el('p','st-lede',lede),...rows);
  const out=[el('h2','','Statistiche della famiglia')];

  out.push(el('div','st-tiles',...[[s.total,'persone'],[s.couples,'coppie'],[s.generations.length,'generazioni'],[s.families.length,'famiglie di origine']]
    .map(([n,l])=>el('div','',el('b','',String(n)),el('span','',l)))));

  if(s.families.length){
    const max=s.families[0].desc.size;
    out.push(section('Le grandi famiglie','Quanti discendenti ha nell’albero ogni famiglia di origine, cioè i capostipiti di cui non conosciamo i genitori. Chi discende da più famiglie è contato in ognuna.',
      ...s.families.map(f=>row(f.name,(f.founders.length===1?'Capostipite: ':'')+itList(f.founders.map(nm)),f.desc.size,max))));
  }
  if(s.generations.length>1){
    const max=Math.max(...s.generations.map(g=>g.length));
    out.push(section('Le generazioni','Quante persone conosciamo per ogni generazione, dalla più antica alla più giovane. I partner sono nella stessa generazione.'
      +(s.unlinked?' '+(s.unlinked===1?'Una persona non ancora collegata al resto dell’albero è esclusa.':s.unlinked+' persone non ancora collegate al resto dell’albero sono escluse.'):''),
      ...s.generations.map((g,i)=>{
        const y=g.map(p=>yearOf(s.P[p].birth)).filter(Boolean), a=Math.min(...y), b=Math.max(...y);
        return row((i+1)+'ª generazione', y.length?(a===b?'anno di nascita noto: '+a:'anni di nascita noti: '+a+'–'+b):'', g.length, max);
      })));
  }
  const facts=[], fact=(t,v,d)=>facts.push(el('div','',el('dt','',t),el('dd','',v),d?el('dd','',d):null));
  // long ties are summarised rather than listed in full
  const some=a=>a.length>4?itList([...a.slice(0,3),(a.length-3)+' altri']):itList(a);
  if(s.oldest.length) fact('Nascita più antica',some(s.oldest.map(nm)),String(yearOf(s.P[s.oldest[0]].birth)));
  if(s.newest.length) fact('Ultimi arrivi',some(s.newest.map(nm)),String(yearOf(s.P[s.newest[0]].birth)));
  if(s.longest.items.length) fact('Vita più lunga conosciuta',some(s.longest.items.map(l=>nm(l.id))),'circa '+plural(s.longest.value,'anno','anni')+(s.longest.items.length===1?' ('+yearOf(s.P[s.longest.items[0].id].birth)+'–'+yearOf(s.P[s.longest.items[0].id].death)+')':''));
  if(s.siblings.value>1) fact('Più figli',s.siblings.items.slice(0,3).map(u=>u.partners.map(nm).join(' e ')).join('; '),s.siblings.value+' figli'+(s.siblings.items.length>1?' ciascuno':''));
  if(s.roots.value>1) fact('Più radici',some(s.roots.items.map(nm)),'discendenza da '+s.roots.value+' famiglie di origine');
  if(facts.length) out.push(el('section','',el('h3','','Curiosità'),el('p','st-lede','Calcolate solo sulle date e sui legami inseriti finora.'),el('dl','st-facts',...facts)));
  if(s.names.length) out.push(section('I nomi che ritornano','I nomi di battesimo più frequenti nell’albero.',...s.names.map(([n,c])=>row(n,'',c,s.names[0][1]))));
  if(s.born<s.total) out.push(section('Cosa manca',
    (s.born===1?'Conosciamo l’anno di nascita di una sola persona':'Conosciamo l’anno di nascita di '+s.born+' persone')+' su '+s.total+'. Se ne sai altri, torna all’albero, tocca una persona e scegli Modifica.'));
  box.replaceChildren(...out);
}

