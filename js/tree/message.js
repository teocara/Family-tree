// ════════════════════════════════════════════════════════════════
//  AGGIUNGI CON UN MESSAGGIO — typed, pasted or dictated Italian text
//  The text is read by simple rules here in the page (no AI service, no key),
//  so every result goes through an editable preview before it is added.
// ════════════════════════════════════════════════════════════════
const MSG_REL={
  child:'figli[oae]?|bambin[oaie]|bimb[oaie]|maschietto|femminuccia|primogenit[oa]|secondogenit[oa]',
  partner:'mogli[e]?|marito|compagn[oa]|partner|coniuge|fidanzat[oa]|spos[oa]',
  parent:'padre|madre|papà|papa|mamma|babbo|genitor[ei]',
  sibling:'fratell[oi]|sorell[ae]|gemell[oaie]',
};
const MSG_ANYREL=Object.values(MSG_REL).join('|');
const MSG_MONTHS=['gennaio','febbraio','marzo','aprile','maggio','giugno','luglio','agosto','settembre','ottobre','novembre','dicembre'];
const MSG_WED="ha sposato|hanno sposato|(?:si è |è |si e' )?spos(?:ato|ata|ati|ate) (?:con|a)|(?:è )?fidanzat[oa] con|convive con|sta con";
const relOf=w=>Object.keys(MSG_REL).find(k=>new RegExp('^(?:'+MSG_REL[k]+')$','i').test(w));
const reI=s=>new RegExp(s,'i');
const words=s=>nameKey(s).split(/[^\p{L}\d]+/u).filter(Boolean);

// A date at the very start of `s` → {value, rest}; null when there isn't one.
function takeDate(s){
  const pre="^[\\s,]*(?:(?:nell'anno|nel|nell'|il|l'|lo|in|del|dell'|di|a)\\s*)?";
  const pad=n=>String(n).padStart(2,'0');
  let m=s.match(reI(pre+"(\\d{1,2})\\s*[/.-]\\s*(\\d{1,2})\\s*[/.-]\\s*(\\d{4})(?!\\d)"));
  if(m && +m[1]>=1 && +m[1]<=31 && +m[2]>=1 && +m[2]<=12) return {value:pad(m[1])+'/'+pad(m[2])+'/'+m[3],rest:s.slice(m[0].length)};
  m=s.match(reI(pre+"(\\d{1,2}|primo)[°º]?\\s+(?:di\\s+)?("+MSG_MONTHS.join('|')+")(?:\\s+(?:del(?:l'anno)?\\s+)?(\\d{4}))?(?![\\p{L}\\d])".replace('\\p{L}','a-zà-ù')));
  if(m && (m[1].toLowerCase()==='primo'||(+m[1]>=1&&+m[1]<=31))){
    const d=m[1].toLowerCase()==='primo'?1:+m[1], mo=MSG_MONTHS.indexOf(m[2].toLowerCase())+1;
    return {value:m[3]?pad(d)+'/'+pad(mo)+'/'+m[3]:d+' '+m[2].toLowerCase(),rest:s.slice(m[0].length)};
  }
  m=s.match(reI(pre+"("+MSG_MONTHS.join('|')+")\\s+(?:del\\s+)?(\\d{4})(?!\\d)"));
  if(m) return {value:pad(MSG_MONTHS.indexOf(m[1].toLowerCase())+1)+'/'+m[2],rest:s.slice(m[0].length)};
  m=s.match(reI(pre+"(1[5-9]\\d\\d|20\\d\\d)(?!\\d)"));
  if(m) return {value:m[1],rest:s.slice(m[0].length)};
  m=s.match(/^[\s,]*(oggi|stamattina|stanotte|stasera|ieri)(?![a-zà-ù])/i);
  if(m){ const d=new Date(); if(/ieri/i.test(m[1])) d.setDate(d.getDate()-1);
    return {value:pad(d.getDate())+'/'+pad(d.getMonth()+1)+'/'+d.getFullYear(),rest:s.slice(m[0].length)}; }
  return null;
}
// "a Mantova", "a Reggio Emilia", or one lowercase word: "a mantova"
function takePlace(s){
  let m=s.match(/^[\s,]*(?:ad?|in|all')\s+(\p{Lu}[\p{L}'-]*(?:\s+(?:(?:di|del|della|nell'|sul)\s+)?\p{Lu}[\p{L}'-]*)*)/u);
  if(!m) m=s.match(/^[\s,]*ad?\s+(\p{Ll}[\p{L}'-]{2,})/u);
  return m?{value:m[1][0].toUpperCase()+m[1].slice(1),rest:s.slice(m[0].length)}:null;
}

// Swap every "nato il … a …" / "morto nel …" for a ⟦n⟧ marker, so what is left
// is only names and relations. Markers are handed to the name they sit next to.
function takeEvents(s,facts){
  s=s.replace(/\(\s*(1[5-9]\d\d|20\d\d)\s*[-–—]\s*(1[5-9]\d\d|20\d\d)?\s*\)/g,(_,b,d)=>{ facts.push({birth:b,death:d}); return ' ⟦'+(facts.length-1)+'⟧ '; });
  const re=/(^|[\s,])(?:(?:che )?(?:è|e'|sono|era) )?(?:(nat)([oaie])|(mort|decedut|scompars|mancat)([oaie])|(venut)([oa]) a mancare)(?=[\s,]|$)/i;
  for(let guard=0,m;guard<12 && (m=s.match(re));guard++){
    const dead=!m[2], end=m[3]||m[5]||m[7], f={shared:/[ie]/i.test(end)};
    let rest=s.slice(m.index+m[0].length);
    for(let i=0;i<3;i++){
      const d=!f.date&&takeDate(rest); if(d){ f.date=d.value; rest=d.rest; continue; }
      const p=!f.place&&takePlace(rest); if(p){ f.place=p.value; rest=p.rest; continue; }
      break;
    }
    if(f.date) f[dead?'death':'birth']=f.date;
    if(f.place) f.note=(dead?'Mort':'Nat')+end.toLowerCase()+' a '+f.place;
    if(!dead && !f.date) facts.wantsBirth=true;
    facts.push(f);
    s=s.slice(0,m.index)+m[1]+' ⟦'+(facts.length-1)+'⟧ '+rest;
  }
  // any date still loose: a birth missing its date ("nel 2024 è nata…") claims it
  for(let i=0;i<s.length;i++){
    if(i && !/[\s,]/.test(s[i-1])) continue;
    const d=/^(?:nel|il|l'|in|del|\d|oggi|ieri|stamattina|stanotte)/i.test(s.slice(i)) && takeDate(s.slice(i));
    if(!d) continue;
    if(facts.wantsBirth){ facts.wantsBirth=false; facts.push({birth:d.value,shared:true}); s=s.slice(0,i)+' ⟦'+(facts.length-1)+'⟧ '+d.rest; }
    else { (facts.unused=facts.unused||[]).push(d.value); s=s.slice(0,i)+' '+d.rest; }
  }
  return s.replace(/\s+/g,' ').trim();
}

// "Luca Rossi ⟦0⟧ e Anna" → [{name:'Luca Rossi',facts:[0]},{name:'Anna',facts:[]}]
function takeNames(s){
  const out=[];
  s.split(/\s*[,;:]\s*|\s+(?:e|ed)\s+/i).forEach(chunk=>{
    const facts=[...chunk.matchAll(/⟦(\d+)⟧/g)].map(m=>+m[1]);
    let n=chunk.replace(/⟦\d+⟧/g,' ').replace(/["«»“”()]/g,' ').replace(/\s+/g,' ').trim(), before;
    do{ before=n;
      n=n.replace(/^(?:ciao|allora|poi|anche|e|ed|è|e'|sono|il|la|lo|l'|un|una|un'|i|le|gli|di|che|si chiama(?:no)?|di nome|chiamat[oaie]|aggiungi(?:amo|ere|mi)?|inserisci|inserire|metti|mettere|vorrei|vogliamo|bisogna|per favore|mio|mia|nostr[oa]|su[oa]|loro|arrivat[oa]|nuov[oa]|piccol[oa]|signor[ae]?)(?=\s|$)\s*/i,'')
           .replace(/\s+(?:è|e'|sono|che|si|e|ed|il|la|un|una|anche|per favore|grazie)$/i,'')
           .replace(/^[^\p{L}]+|[^\p{L}.]+$/gu,'');
    }while(n!==before);
    if(!n){ if(facts.length&&out.length) out[out.length-1].facts.push(...facts); else if(facts.length) out.push({name:'',facts}); return; }
    if(n===n.toLowerCase()) n=n.replace(/(^|[\s'-])(\p{L})/gu,(_,a,b)=>a+b.toUpperCase());
    out.push({name:n,facts});
  });
  // a marker that came before any name belongs to the first one
  if(out.length>1 && !out[0].name){ out[1].facts.unshift(...out[0].facts); out.shift(); }
  return out.filter(x=>x.name);
}
const plausibleName=n=>n && n.split(' ').length<=5 && !/\d/.test(n);

// Who in the tree could this name be? `ids` holds every candidate; `sure` is set
// only when there is exactly one.
function findPerson(name,drafts){
  const q=words(name), pool=[...Object.values(data.persons),...drafts.map((d,i)=>({id:'new:'+i,name:d.name}))];
  if(!q.length) return {ids:[]};
  let hits=pool.filter(p=>{ const w=words(p.name); return q.every(t=>w.includes(t)); });
  const exact=hits.filter(p=>words(p.name).join(' ')===q.join(' '));
  // a full name that matches exactly wins; a bare first name stays ambiguous
  if(q.length>1 && exact.length) hits=exact;
  let maybe=[];
  if(!hits.length){
    // "Mario Rossi" for someone recorded just as "Mario": accept the
    // extra words only if an ancestor carries them, otherwise merely suggest
    maybe=pool.filter(p=>{ const w=words(p.name); return w.length && w.length<q.length && w[0]===q[0] && w.every(t=>q.includes(t)); });
    hits=maybe.filter(p=>{ const w=words(p.name), up=ancestorWords(p.id); return q.every(t=>w.includes(t)||up.has(t)); });
  }
  return {ids:(hits.length?hits:maybe).map(p=>p.id), sure:hits.length===1?hits[0].id:'', known:hits.length>0};
}
function ancestorWords(pid){
  const out=new Set(), seen=new Set(), queue=[pid];
  while(queue.length){ const x=queue.pop();
    data.unions.filter(u=>u.children.includes(x)).forEach(u=>u.partners.forEach(p=>{
      if(!seen.has(p)&&data.persons[p]){ seen.add(p); queue.push(p); words(data.persons[p].name).forEach(w=>out.add(w)); } })); }
  return out;
}

function parseMessage(text){
  const drafts=[], misses=[], notes=[];
  const clean=text.replace(/[’‘`´]/g,"'").replace(/⟦|⟧/g,'')
    .replace(/^\[?\d{1,2}[/.]\d{1,2}[/.]\d{2,4},? \d{1,2}[:.]\d{2}(?:[:.]\d{2})?\]?(?: -)? [^:\n]{1,40}: /gm,'') // pasted WhatsApp headers
    .replace(/\s+punto(?: e a capo)?(?=\s|$)/gi,'.');
  clean.split(/[!?;\n]+|\.(?=\s|$)/).map(x=>x.replace(/\s+/g,' ').trim()).filter(Boolean).forEach(sentence=>{
    const facts=[], n0=drafts.length;
    let s=takeEvents(sentence,facts);
    const give=(d,list)=>list.forEach(i=>{ const f=facts[i]; ['birth','death'].forEach(k=>{ if(f[k]&&!d[k]) d[k]=f[k]; });
      if(f.note) d.note=[d.note,f.note].filter(Boolean).join('. '); });
    const usedFacts=new Set();
    // add new people `names`, each being `rel` of `whoText`
    const add=(names,rel,whoText)=>{
      names=names.filter(n=>plausibleName(n.name)); if(!names.length) return false;
      const who=takeNames(whoText); if(!who.length||!plausibleName(who[0].name)) return false;
      const a=findPerson(who[0].name,drafts), b=rel==='child'&&who[1]&&plausibleName(who[1].name)?findPerson(who[1].name,drafts):null;
      // "Alberto è figlio di Giuseppe Verdi": the known one is the subject, so
      // it is Giuseppe who is new, and the relation turns around
      if(!a.ids.length && names.length===1){
        const me=findPerson(names[0].name,drafts);
        if(me.known){
          const back={child:'parent',parent:'child',partner:'partner',sibling:'sibling'}[rel];
          who.slice(0,rel==='child'?2:1).filter(w=>plausibleName(w.name)).forEach(w=>{ const d={name:w.name,rel:back,ref:me.sure,ids:me.ids,said:names[0].name}; give(d,w.facts); w.facts.forEach(i=>usedFacts.add(i)); drafts.push(d); });
          return true;
        }
      }
      let ref=a.sure||'', other=b?b.sure||'':'';
      if(b && (!ref||!other)){ // the couple can settle which Alberto is meant
        const pairs=[];
        a.ids.forEach(x=>b.ids.forEach(y=>{ if(data.unions.some(u=>u.partners.includes(x)&&u.partners.includes(y))) pairs.push([x,y]); }));
        if(pairs.length===1) [ref,other]=pairs[0];
      }
      if(b && !b.ids.length){ // second parent isn't in the tree yet
        const d={name:who[1].name,rel:'partner',ref,ids:a.ids,said:who[0].name}; drafts.push(d); other='new:'+(drafts.length-1);
      }
      names.forEach(n=>{ const d={name:n.name,rel,ref,ids:a.ids,said:who[0].name};
        if(b){ d.other=other; d.otherIds=b.ids; d.otherSaid=who[1].name; }
        give(d,n.facts); n.facts.forEach(i=>usedFacts.add(i)); drafts.push(d); });
      return true;
    };

    // a marriage tacked onto another statement: "…figlio di Alberto, sposato con Anna"
    let tail=null, m;
    const REL='('+MSG_ANYREL+')', OF="\\s+(?:di|del|della|dell'|d'|a)\\s*";
    if((m=s.match(reI('^(.*(?:^|[\\s,])'+REL+OF+'.+?)[\\s,]+(?:(?:e|ed)\\s+)?(?:'+MSG_WED+')\\s+(.+)$')))){ s=m[1]; tail=m[3]; }

    let ok=false;
    // "la moglie di Andrea si chiama Rebecca"
    if((m=s.match(reI("^(?:(?:il|la|lo|l'|i|le|gli|un|una)\\s*)?(?:\\S+\\s+)?"+REL+OF+"(.+?)\\s*(?:\\s(?:è|e'|sono|si chiama|si chiamano)\\s|:)\\s*(.+)$")))) ok=add(takeNames(m[3]),relOf(m[1]),m[2]);
    // "Sara e Tomas hanno avuto una figlia, Giulia"
    if(!ok && (m=s.match(reI("^(.+?)\\s+(?:ha|hanno)\\s+(?:(?:avuto|adottato)\\s+)?(?:\\S+\\s+){0,2}?"+REL+"(?=[\\s,:])\\s*[,:]?\\s*(.+)$")))) ok=add(takeNames(m[3]),relOf(m[2]),m[1]);
    // "Luca Rossi, figlio di Alberto e Rosa"
    if(!ok && (m=s.match(reI('^(.+?)[\\s,]+'+REL+OF+'(.+)$')))){
      const subj=takeNames(m[1]); ok=add(subj,relOf(m[2]),m[3]);
    }
    // "Michele ha sposato Anna Bianchi" / "Michele e Anna si sono sposati"
    if(!ok && ((m=s.match(reI('^(.+?)[\\s,]+(?:'+MSG_WED+')\\s+(.+)$'))) || (m=s.match(/^(.+?)\s+ed?\s+(.+?)\s+(?:si sono|sono) sposat[ie]/i)))){
      const x=takeNames(m[1]), y=takeNames(m[2]);
      if(x[0]&&y[0]){ const a=findPerson(x[0].name,drafts), b=findPerson(y[0].name,drafts); ok=a.known||!b.known?add(y.slice(0,1),'partner',m[1]):add(x.slice(0,1),'partner',m[2]); }
    }
    if(!ok){
      const far=s.match(/(?:^|[\s,])(nonn[oaie]|nipot[ei]|zi[oaie]|cugin[oaie]|suocer[oaie]|cognat[oaie]|gener[oi]|nuora|bisnonn[oaie])(?=[\s,]|$)/i);
      misses.push({text:sentence,why:far?'non so collegare «'+far[1].toLowerCase()+'»: dimmi di chi è figlio/a, genitore, partner o fratello/sorella':''}); return;
    }
    const subject=drafts.length-1;
    // details not next to a name ("…figlio di Alberto, nato nel 1990") go to the new people
    const made=drafts.slice(n0), main=made.filter(d=>!(d.rel==='partner'&&made.some(x=>x!==d&&x.other==='new:'+drafts.indexOf(d))));
    facts.forEach((f,i)=>{ if(f.shared) main.forEach(d=>give(d,[i])); else if(!usedFacts.has(i)) give(main[main.length-1],[i]); });
    if(tail){ const t=takeNames(tail)[0]; if(t&&plausibleName(t.name)){ const d={name:t.name,rel:'partner',ref:'new:'+subject,ids:[],said:drafts[subject].name}; give(d,t.facts); drafts.push(d); } }
    if(facts.unused) notes.push('Data non usata: '+facts.unused.join(', ')+'. Nell’albero ci sono solo nascita e morte.');
  });
  return {drafts,misses,notes};
}

// ── The window: write or dictate → check → add ──────────────────
let msgDrafts=[], msgRec=null;
const MSG_REL_NAMES={child:'figlio/a di',partner:'partner di',parent:'genitore di',sibling:'fratello/sorella di',root:'nessun legame, per ora'};
const $id=id=>document.getElementById(id);
function openMsg(){
  if(!data) return;
  hideQuickbar(); closeSearch(); msgStep(1); msgError('');
  $id('ov-msg').classList.add('open');
  setTimeout(()=>$id('msg-text').focus(),60);
}
function closeMsg(){ stopDictation(); $id('ov-msg').classList.remove('open'); }
function msgStep(n){ $id('msg-1').hidden=n!==1; $id('msg-2').hidden=n!==2; }
function msgError(t){ $id('msg-err').textContent=t; }

function readMsg(){
  stopDictation();
  const text=$id('msg-text').value.trim();
  if(!text){ msgError('Scrivi o detta prima un messaggio.'); return; }
  const r=parseMessage(text);
  if(!r.drafts.length){
    const why=r.misses.map(m=>m.why).filter(Boolean)[0];
    msgError('Non sono riuscito a capire chi aggiungere'+(why?': '+why+'.':'. Prova con una frase come negli esempi, con il nome di un parente già nell’albero.')); return;
  }
  msgError(''); msgDrafts=r.drafts; renderMsgPreview(r); msgStep(2); $id('ov-msg').querySelector('.modal').scrollTop=0;
}

// Two people called Alberto look the same in a list, so say who they belong to
function whoIs(pid){
  const p=data.persons[pid], bits=[]; if(p.birth) bits.push(p.birth);
  const bu=unionAsChild(pid), par=bu?bu.partners.map(x=>data.persons[x]?.name).filter(Boolean):[], sp=partnerOf(pid);
  if(par.length) bits.push('figlio/a di '+par.join(' e ')); else if(sp&&data.persons[sp]) bits.push('partner di '+data.persons[sp].name);
  return p.name+(bits.length?' ('+bits.join(', ')+')':'');
}
function msgEl(tag,cls,text){ const e=document.createElement(tag); if(cls)e.className=cls; if(text!=null)e.textContent=text; return e; }
function personSelect(i,key,ids,said,label){
  const d=msgDrafts[i], sel=msgEl('select'); sel.setAttribute('aria-label',label);
  const opt=(v,t,parent)=>{ const o=msgEl('option','',t); o.value=v; parent.appendChild(o); };
  opt('',key==='other'?'— nessun altro genitore —':'— scegli la persona —',sel);
  const group=(t,list)=>{ if(!list.length) return; const g=document.createElement('optgroup'); g.label=t; list.forEach(([v,n])=>opt(v,n,g)); sel.appendChild(g); };
  group('Nuove, da questo messaggio',msgDrafts.map((x,k)=>['new:'+k,x.name]).filter((_,k)=>k<i));
  const real=(ids||[]).filter(x=>data.persons[x]);
  group('Possibili per «'+said+'»',real.map(x=>[x,whoIs(x)]));
  group('Tutte le persone',Object.keys(data.persons).filter(x=>!real.includes(x)).map(x=>[x,whoIs(x)]).sort((a,b)=>a[1].localeCompare(b[1],'it')));
  sel.value=d[key]||''; sel.onchange=()=>{ d[key]=sel.value; sel.classList.remove('bad'); refreshMsgWarnings(); };
  return sel;
}
function renderMsgPreview(r){
  const box=$id('msg-cards'); box.replaceChildren();
  msgDrafts.forEach((d,i)=>{
    const c=msgEl('fieldset','msg-card'); c.dataset.i=i;
    const top=msgEl('label','msg-keep'), cb=msgEl('input'); cb.type='checkbox'; cb.checked=!d.skip;
    cb.onchange=()=>{ d.skip=!cb.checked; c.classList.toggle('off',d.skip); refreshMsgWarnings(); };
    top.append(cb,' Aggiungi questa persona'); c.appendChild(top);
    const field=(label,key,wrap)=>{ const f=msgEl('label','msg-f',label), inp=msgEl('input'); inp.type='text'; inp.value=d[key]||''; inp.oninput=()=>{ d[key]=inp.value; if(key==='name') refreshMsgWarnings(); }; f.appendChild(inp); wrap.appendChild(f); };
    field('Nome','name',c);
    const rel=msgEl('label','msg-f','Legame'), rs=msgEl('select');
    Object.entries(MSG_REL_NAMES).forEach(([v,t])=>{ const o=msgEl('option','',t); o.value=v; rs.appendChild(o); });
    rs.value=d.rel; rel.appendChild(rs); c.appendChild(rel);
    const who=msgEl('label','msg-f','Parente'); who.appendChild(personSelect(i,'ref',d.ids,d.said,'Parente')); c.appendChild(who);
    const oth=msgEl('label','msg-f','Altro genitore'); oth.appendChild(personSelect(i,'other',d.otherIds,d.otherSaid||'',  'Altro genitore')); c.appendChild(oth);
    const show=()=>{ who.hidden=d.rel==='root'; oth.hidden=d.rel!=='child'; }; show();
    rs.onchange=()=>{ d.rel=rs.value; show(); refreshMsgWarnings(); };
    const two=msgEl('div','msg-two'); field('Nascita','birth',two); field('Morte','death',two); c.appendChild(two);
    field('Nota','note',c);
    c.appendChild(msgEl('p','msg-warn')); box.appendChild(c);
  });
  const info=$id('msg-info'); info.replaceChildren();
  r.misses.forEach(m=>info.appendChild(msgEl('p','msg-warn','Non ho capito: «'+m.text+'»'+(m.why?' ('+m.why+')':''))));
  r.notes.forEach(n=>info.appendChild(msgEl('p','msg-warn',n)));
  refreshMsgWarnings();
}
function refreshMsgWarnings(){
  document.querySelectorAll('#msg-cards .msg-card').forEach(c=>{
    const d=msgDrafts[+c.dataset.i], w=[];
    if(!d.skip){
      if(d.rel!=='root'&&!d.ref) w.push(d.said&&!(d.ids||[]).length?'«'+d.said+'» non è nell’albero: scegli tu il parente.':'Ci sono più persone possibili: scegli quella giusta.');
      if(d.rel==='child'&&d.otherSaid&&!d.other) w.push('Scegli anche l’altro genitore («'+d.otherSaid+'»).');
      if(d.rel==='partner'&&data.persons[d.ref]&&partnerOf(d.ref)&&data.persons[partnerOf(d.ref)]) w.push(data.persons[d.ref].name+' ha già un partner: '+data.persons[partnerOf(d.ref)].name+'.');
      if(d.rel==='parent'&&data.persons[d.ref]&&(unionAsChild(d.ref)?.partners.length||0)>=2) w.push(data.persons[d.ref].name+' ha già due genitori.');
      const same=Object.values(data.persons).filter(p=>words(p.name).join(' ')===words(d.name||'').join(' '));
      if(same.length) w.push('Nell’albero c’è già '+same.slice(0,3).map(p=>whoIs(p.id)).join('; ')+'. Controlla che non sia la stessa persona.');
    }
    c.lastChild.textContent=w.join(' ');
  });
  const n=msgDrafts.filter(d=>!d.skip).length, b=$id('msg-add');
  b.disabled=!n; b.textContent=n===1?'Aggiungi 1 persona':'Aggiungi '+n+' persone';
}

function applyMsg(){
  const keep=d=>d&&!d.skip, bad=[];
  const okRef=(v,i)=>v.startsWith('new:')?(+v.slice(4)<i&&keep(msgDrafts[+v.slice(4)])):!!data.persons[v];
  msgDrafts.forEach((d,i)=>{ if(!keep(d)) return;
    const c=document.querySelector('.msg-card[data-i="'+i+'"]'), [,who,oth]=[null,...c.querySelectorAll('select')].slice(1);
    if(!(d.name||'').trim()) bad.push(c.querySelector('input[type=text]'));
    if(d.rel!=='root'&&!(d.ref&&okRef(d.ref,i))) bad.push(who);
    if(d.rel==='child'&&d.other&&(!okRef(d.other,i)||d.other===d.ref)) bad.push(oth);
  });
  document.querySelectorAll('#msg-cards .bad').forEach(x=>x.classList.remove('bad'));
  if(bad.length){ bad.forEach(x=>x.classList.add('bad')); bad[0].focus(); bad[0].scrollIntoView({block:'center'}); toast('Completa i campi evidenziati','err'); return; }

  const mark=reloads, snapshot=clone(data), made={}, real=v=>v&&v.startsWith('new:')?made[v.slice(4)]:v;
  msgDrafts.forEach((d,i)=>{ if(!keep(d)) return;
    const pid=made[i]='p'+data.nextP++, p=data.persons[pid]={id:pid,name:d.name.trim()};
    ['birth','death','note'].forEach(k=>{ const v=(d[k]||'').trim(); if(v) p[k]=v; });
    linkPerson(pid,d.rel,real(d.ref),d.rel==='child'?real(d.other):null);
  });
  const ids=Object.values(made);
  markDirty(); closeMsg(); $id('msg-text').value=''; render(); goToPerson(ids[0]);
  toastAction((ids.length===1?'«'+data.persons[ids[0]].name+'» aggiunto/a':ids.length+' persone aggiunte')+'. Premi 💾 Salva per condividere.','Annulla',()=>{
    if(mark!==reloads){ toast('Non si può più annullare: intanto l’albero è stato aggiornato'); return; }
    data=snapshot; hideQuickbar(); markDirty(); render(); toast('Aggiunta annullata','ok');
  },'ok',12000);
}

// ── Dictation, using the browser's own speech recognition ───────
const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
function stopDictation(){ if(msgRec){ const r=msgRec; msgRec=null; r.stop(); } micState(false); }
function micState(on){ const b=$id('msg-mic'); b.classList.toggle('on',on); b.setAttribute('aria-pressed',on); b.textContent=on?'■ Ferma':'🎤 Detta'; }
function toggleDictation(){
  if(msgRec){ stopDictation(); return; }
  const box=$id('msg-text'), base=box.value.trim()?box.value.trimEnd()+'\n':'';
  const r=new Speech(); r.lang='it-IT'; r.continuous=true; r.interimResults=true;
  r.onresult=e=>{ if(msgRec!==r) return;
    const parts=[];
    for(const res of e.results){ const t=res[0].transcript.trim(), last=parts[parts.length-1];
      // Chrome on Android repeats the whole phrase so far in each new result
      if(last && t.toLowerCase().startsWith(last.toLowerCase())) parts[parts.length-1]=t; else if(t) parts.push(t); }
    box.value=base+parts.join(' '); box.scrollTop=box.scrollHeight; };
  r.onerror=e=>{ if(e.error==='aborted') return;
    msgError(e.error==='not-allowed'||e.error==='service-not-allowed'?'Il microfono non è autorizzato: consentilo nelle impostazioni del browser, oppure scrivi il messaggio.'
      :e.error==='no-speech'?'Non ho sentito nulla. Riprova.':'La dettatura non è disponibile adesso. Puoi scrivere il messaggio.'); };
  r.onend=()=>{ if(msgRec===r){ msgRec=null; micState(false); } };
  msgError(''); msgRec=r; micState(true);
  try{ r.start(); }catch(_){ stopDictation(); msgError('La dettatura non è disponibile adesso. Puoi scrivere il messaggio.'); }
}
if(!Speech){ $id('msg-mic').hidden=true; $id('msg-voice').textContent='Per dettare, usa il microfono della tastiera del telefono.'; }

