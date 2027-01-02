// ════════════════════════════════════════════════════════════════
//  PDF — a booklet laid out for paper; the browser's own print window saves it
// ════════════════════════════════════════════════════════════════
function openPdf(){
  hideQuickbar();
  const ua=navigator.userAgent, ios=/iPhone|iPad|iPod/.test(ua)||(/Mac/.test(ua)&&navigator.maxTouchPoints>1);
  const steps=ios?['Premi “Crea il PDF”: si apre la finestra di stampa.','Tocca il simbolo di condivisione.','Scegli “Salva su File” oppure invialo a chi vuoi.']
    :/Android/.test(ua)?['Premi “Crea il PDF”: si apre la finestra di stampa.','In alto, come stampante, scegli “Salva come PDF”.','Tocca il pulsante PDF e scegli dove salvarlo.']
    :['Premi “Crea il PDF”: si apre la finestra di stampa.','Come destinazione scegli “Salva come PDF”.','Se vedi data e indirizzo ai bordi, togli “Intestazioni e piè di pagina”.'];
  document.getElementById('pdf-steps').replaceChildren(...steps.map(s=>bk('li','',s)));
  document.getElementById('ov-pdf').classList.add('open'); document.getElementById('pdf-go').focus();
}
function closePdf(){ document.getElementById('ov-pdf').classList.remove('open'); }
let printSeen=false;
function makePdf(){
  closePdf(); buildBook(); printSeen=false;
  const help=()=>toast('Qui la stampa non è disponibile. Apri il sito in Safari o Chrome e riprova','err');
  if(typeof window.print!=='function'){ help(); return; }
  // leave a moment for the fonts used only in the booklet
  document.fonts.ready.then(()=>setTimeout(()=>{ window.print(); setTimeout(()=>{ if(!printSeen) help(); },1500); },80));
}
// Ctrl+P gives the booklet too, always with the current data
window.addEventListener('beforeprint',()=>{ printSeen=true; if(data&&!document.body.classList.contains('locked')) buildBook(); });

// textContent throughout: names and notes come from the shared tree
function bk(tag,cls,...kids){ const e=document.createElement(tag); if(cls)e.className=cls; e.append(...kids.filter(k=>k!=null&&k!=='')); return e; }
// wording that only makes sense on the screen
function forPaper(box){
  const w=document.createTreeWalker(box,NodeFilter.SHOW_TEXT);
  while(w.nextNode()) w.currentNode.data=w.currentNode.data.replace(/\s*Tocca un nome per trovarlo nell[’']albero\./,'').replace(/torna all[’']albero, tocca/i,m=>(m[0]==='T'?'A':'a')+'pri l’albero online, tocca');
  return box;
}
function buildBook(){
  const P=data.persons, U=data.unions, ids=Object.keys(P), S=computeStats();
  const dates=i=>[P[i].birth,P[i].death&&'† '+P[i].death].filter(Boolean).join(' · ');
  const who=i=>[bk('b','',P[i].name),' ',bk('span','d',dates(i))];
  const ref=i=>P[i].name+(yearOf(P[i].birth)?' ('+yearOf(P[i].birth)+')':'');
  const own=i=>U.filter(u=>u.partners.includes(i));
  const mates=i=>own(i).flatMap(u=>u.partners).filter(q=>q!==i&&P[q]);
  const kids=i=>own(i).flatMap(u=>u.children).filter(c=>P[c]);
  const part=(title,cap,...rest)=>bk('section','part',bk('h2','',title),bk('p','cap',cap),...rest);
  const out=[], toc=[];

  // the story and statistics are the same as on their pages
  if(can('story')){
    toc.push('La nostra storia');
    const story=document.getElementById('story-body').cloneNode(true); story.removeAttribute('id'); story.classList.add('part');
    story.querySelectorAll('.who').forEach(b=>b.replaceWith(b.textContent));
    out.push(forPaper(story));
  }

  // from the oldest ancestor: a single line while there is one child, then every branch
  const seen=new Set();
  let head=S.families.length?S.families[0].founders[0]:ids[0];
  const line=[];
  while(head&&!seen.has(head)){ seen.add(head); line.push(head); const k=kids(head); if(k.length!==1) break; head=k[0]; }
  if(line.length>2){
    toc.push('La linea più antica');
    out.push(part('La linea più antica','Da '+P[line[0]].name+' a '+P[line[line.length-1]].name+', una generazione dopo l’altra.',
      bk('ol','chain',...line.map(i=>bk('li','',...who(i),...mates(i).flatMap(m=>[bk('br'),'con ',P[m].name+' ',bk('span','d',dates(m))]),P[i].note?bk('span','n',' — '+P[i].note):null)))));
  }
  const last=line.length>2?line[line.length-1]:line[0];

  // drawings
  toc.push('L’albero disegnato');
  const shown=ids.filter(i=>pos[i]), xs=shown.map(i=>pos[i].x), X0=Math.min(...xs)-CW/2-15, X1=Math.max(...xs)+CW/2+15;
  const Y0=Math.min(...shown.map(i=>pos[i].y))-15, Y1=Math.max(...shown.map(bottomOf))+15;
  const whole=bk('section','draw',bk('h2','','L’albero intero'),bk('p','cap','Nelle pagine seguenti è ingrandito. Sullo schermo si può ingrandire anche questo.'));
  whole.append(bookDrawing(shown,X0,X1,Y0,Y1)); out.push(whole);
  const top=line.length>2&&pos[last]?pos[last].y-15:Y0, n=Math.ceil((X1-X0)/1500), step=(X1-X0)/n;
  if(n>1) for(let k=0;k<n;k++){
    const a=X0+k*step-(k?110:0), b=X0+(k+1)*step+(k<n-1?110:0);
    const d=bk('section','draw',bk('h3','','L’albero ingrandito, parte '+(k+1)+' di '+n+' (da sinistra a destra)'));
    d.append(bookDrawing(shown,a,b,top,Y1)); out.push(d);
  }

  // every branch
  const done=new Set();
  const branch=i=>{
    done.add(i);
    const li=bk('li','',...who(i));
    own(i).forEach(u=>{
      const m=u.partners.filter(q=>q!==i&&P[q]);
      if(m.length) li.append(' con ',...m.flatMap((q,k)=>[k?' e ':'',P[q].name+' ',bk('span','d',dates(q))]));
      const c=u.children.filter(x=>P[x]&&!done.has(x));
      if(c.length) li.append(bk('ul','',...c.map(branch)));
    });
    return li;
  };
  if(kids(last).length){
    toc.push('Da '+P[last].name+' a oggi');
    out.push(part('Da '+P[last].name+' a oggi','Ogni rientro è una generazione.',bk('ul','out',branch(last))));
  }

  // everyone
  toc.push('Tutte le persone');
  const dir=bk('div','dir'); let letter='';
  ids.sort((a,b)=>P[a].name.localeCompare(P[b].name,'it')||(yearOf(P[a].birth)||9999)-(yearOf(P[b].birth)||9999)).forEach(i=>{
    const l=nameKey(P[i].name.trim()).charAt(0).toUpperCase();
    if(l!==letter){ letter=l; dir.append(bk('h3','',l)); }
    const row=(t,a)=>a.length?bk('div','',t+a.map(ref).join(', ')):null, k=kids(i), par=unionAsChild(i);
    dir.append(bk('div','',...who(i),row('Genitori: ',par?par.partners.filter(q=>P[q]):[]),row('Con: ',mates(i)),row(k.length>1?'Figli: ':'Figlio/a: ',k),P[i].note?bk('div','n',P[i].note):null));
  });
  out.push(part('Tutte le persone','In ordine alfabetico di nome. Per chi può essere in vita c’è solo l’anno di nascita.',dir));

  const told=ids.filter(i=>P[i].mem?.length);
  if(told.length){ toc.push('Ricordi'); out.push(part('Ricordi','Raccontati dalla famiglia.',...told.flatMap(i=>[bk('h3','',P[i].name),...newestFirst(P[i].mem).map(m=>bk('div','memo',bk('blockquote','',memoText(m)||(m.a?.h?'Un ricordo registrato a voce, ancora da trascrivere.':m.a?.m==='video'?'Un ricordo in video, da guardare sul sito.':'Un ricordo registrato a voce, da ascoltare sul sito.')),bk('p','',memoBy(m))))]))); }

  toc.push('Statistiche della famiglia');
  renderStats();
  const st=document.getElementById('stats-body').cloneNode(true); st.removeAttribute('id'); st.classList.add('part'); out.push(forPaper(st));

  const cover=bk('section','cover');
  cover.append(document.querySelector('.lock .tree').cloneNode(true),bk('h1','',familyTitle),
    bk('p','',plural(S.total,'persona','persone')+' e '+plural(S.generations.length,'generazione','generazioni')),
    bk('p','d',new Date().toLocaleDateString('it',{day:'numeric',month:'long',year:'numeric'})),bk('ul','',...toc.map(t=>bk('li','',t))));
  document.getElementById('book').replaceChildren(cover,...out);
  document.body.classList.add('has-book');
}
// A slice of the tree as plain SVG, so it stays sharp and prints everywhere
function bookDrawing(ids,x0,x1,y0,y1){
  const NS='http://www.w3.org/2000/svg';
  const mk=(t,a,txt)=>{ const e=document.createElementNS(NS,t); for(const k in a)e.setAttribute(k,a[k]); if(txt!=null)e.textContent=txt; return e; };
  const s=mk('svg',{viewBox:[x0,y0,x1-x0,y1-y0].map(Math.round).join(' '),width:Math.round(x1-x0),height:Math.round(y1-y0)});
  data.unions.forEach(u=>{
    const p=u.partners.filter(i=>pos[i]); if(!p.length) return;
    const ox=p.length>1?(pos[p[0]].x+pos[p[1]].x)/2:pos[p[0]].x, oy=p.length>1?coupleMidY(p[0],p[1]):bottomOf(p[0]);
    u.children.filter(c=>pos[c]).forEach(c=>{
      const {x,y}=pos[c], m=(oy+y)/2;
      if(Math.max(ox,x)<x0||Math.min(ox,x)>x1||Math.max(oy,y)<y0) return;
      s.append(mk('path',{d:`M${ox},${oy} C${ox},${m} ${x},${m} ${x},${y}`,fill:'none',stroke:'#8b6914','stroke-width':2.4}));
    });
  });
  ids.forEach(i=>{
    const {x,y}=pos[i], h=Math.max(bottomOf(i)-y,60);
    if(x+CW/2<x0||x-CW/2>x1||y+h<y0) return;
    const p=data.persons[i], lines=[];
    p.name.split(/\s+/).forEach(w=>{ const l=lines[lines.length-1]; if(l!=null&&(l+' '+w).length<=16) lines[lines.length-1]=l+' '+w; else lines.push(w); });
    const when=[yearOf(p.birth)||p.birth,p.death&&'† '+(yearOf(p.death)||p.death)].filter(Boolean).join(' · ');
    const size=Math.min(25,(h-8)/(lines.length+(when?.9:0))), total=size*(lines.length+(when?.85:0));
    s.append(mk('rect',{x:x-CW/2,y,width:CW,height:h,rx:9,fill:'#fffdf8',stroke:'#c4a55a','stroke-width':2}));
    let ty=y+(h-total)/2+size*.78;
    const text=(t,fs,extra)=>{ const long=t.length*fs*.5>CW-12; s.append(mk('text',{x,y:ty,'text-anchor':'middle','font-family':"'EB Garamond',serif",'font-size':fs,fill:'#2c2416',...extra,...(long?{textLength:CW-14,lengthAdjust:'spacingAndGlyphs'}:{})},t)); };
    lines.forEach(t=>{ text(t,size,{'font-weight':600}); ty+=size; });
    if(when) text(when,size*.8,{fill:'#6b5d42'});
  });
  return s;
}

