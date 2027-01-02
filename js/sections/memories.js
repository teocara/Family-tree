// ── Ricordi: short stories kept with the person they are about ──
addSection({id:'ricordi',title:'Ricordi',menu:'bar',open:()=>drawMemories(),close:()=>recStop()});
const memo={pid:null,only:null,open:false,text:'',by:null,edit:null,share:true,busy:false};   // share: may the family hear the recording?
const newestFirst=a=>[...a].sort((x,y)=>String(y.at).localeCompare(String(x.at)));
const memoBy=m=>[m.by&&'Raccontato da '+m.by,m.at&&new Date(m.at).toLocaleDateString('it',{day:'numeric',month:'long',year:'numeric'})].filter(Boolean).join(', ');
const canRecord=()=>adds.has('voice')||adds.has('film');
function memOf(pid,write){
  memo.only=pid; if(memo.pid!==pid&&!memo.text) memo.pid=pid;
  memo.open=!!write||!data.persons[pid].mem?.length||!!memo.text;
  openPage('ricordi');
}
// A recording kept with a memory: an encrypted file on the site, its key in the tree
const voices={};
function memoVoice(m){
  const src=m.a&&(typeof m.a.v==='string'?m.a.v:typeof m.a.s==='string'?m.a.s:/^[\w-]+\.bin$/.test(m.a.f)?m.a.f:null);
  const film=m.a?.m==='video';
  if(!src||m.a.h||!can(film?'film':'voice')) return null;   // h: whoever told it shares only the text
  const label=film?'▶ Guarda il video':'▶ Ascolta la voce';
  const box=bk('div','voice'), show=(url,play)=>{
    const a=bk(film?'video':'audio',''); a.controls=true; a.playsInline=true; a.src=url;
    a.onerror=()=>box.replaceChildren(bk('p','err',film?'Questo dispositivo non riesce ancora a mostrare il video. Riprova domani: ne verrà preparata una versione adatta a tutti.':'Questo telefono non riesce a riprodurre la registrazione.')); a.setAttribute('aria-label',film?'Il video del ricordo':'La registrazione del ricordo');
    box.replaceChildren(a); if(play) a.play().catch(()=>{});
  };
  if(voices[src]){ show(voices[src]); return box; }
  const err=bk('p','err'), go=mb(label,'go',async()=>{
    go.disabled=true; go.textContent='Carico…'; err.textContent='';
    try{
      if(m.a.s){ show((await filmApi({action:'watch',film:src})).url,true); return; }   // streamed; the link expires, so it is not kept
      let blob;
      if(m.a.v){
        const got=await rpc('get_voice',{p_voice:src}); if(!got) throw new Error('missing');
        blob=new Blob([Uint8Array.from(atob(got.audio),c=>c.charCodeAt(0))],{type:got.mime});
      }else{
        const res=await fetch(src); if(!res.ok) throw new Error('HTTP '+res.status);
        blob=new Blob([await unlockFile(new Uint8Array(await res.arrayBuffer()),m.a.k)],{type:film?'video/mp4':'audio/mp4'});
      }
      show(voices[src]=URL.createObjectURL(blob),true);
    }catch(e){ go.disabled=false; go.textContent=label; err.textContent=e.code==='not_in_plan'?'In questo albero le registrazioni non sono disponibili.':'Non riesco a caricare la registrazione. Controlla la connessione e riprova.'; }
  });
  err.setAttribute('role','alert'); box.append(go,err); return box;
}
// A spoken memory gets its transcript (tr) later, prepared outside the site
const memoText=m=>m.t||m.tr||'';
function memoCard(p,m,full,named){
  const text=memoText(m); let more=null;
  if(m.t&&m.tr){ more=bk('details','',bk('summary','','Leggi la trascrizione'),bk('blockquote','',m.tr)); }
  return bk('article','memo',full||named?pageTile(p.id,lifeSpan(p)):null,text?bk('blockquote','',text):null,memoVoice(m),more,
    (m.a?.v||m.a?.s)&&m.tr===undefined?bk('p','soon','La trascrizione arriverà nei prossimi giorni.'):!m.t&&m.tr?bk('p','soon','Trascritto dalla registrazione: può contenere errori.'):null,
    m.a?.h&&!text&&m.tr!==undefined?bk('p','soon','Nella registrazione non ho trovato parole da trascrivere.'):null,bk('p','',memoBy(m)),
    full?bk('div','acts',mb('Correggi','plain',()=>{ Object.assign(memo,{pid:p.id,open:true,text:memoText(m),by:m.by||'',edit:m.id,share:!m.a?.h}); drawMemories(); $id('extra').scrollTop=0; }),mb('Elimina','plain',()=>dropMemory(p.id,m.id))):null);
}
function drawMemories(){
  const P=data.persons, box=$id('extra-body');
  if(!P[memo.pid]) memo.pid=null; if(!P[memo.only]) memo.only=null;
  const all=newestFirst(Object.values(P).filter(p=>!memo.only||p.id===memo.only).flatMap(p=>(p.mem||[]).map(m=>({...m,p}))));
  const out=[bk('h2','',memo.only?'Ricordi di '+P[memo.only].name:'I ricordi di famiglia'),bk('p','lead','Un aneddoto, una ricetta, un soprannome: quello che le date non raccontano. '+(adds.has('voice')?adds.has('film')?'Puoi scriverlo, raccontarlo a voce o aggiungere un video.':'Puoi scriverlo o raccontarlo a voce.':adds.has('film')?'Puoi scriverlo o aggiungere un video.':'Scrivilo qui, per tutti.'))];
  out.push(memo.open?memoForm():bk('div','acts',adds.has('voice')?mb('🎤 Registra la voce','go',()=>{ memo.open=true; memo.pid=memo.pid||memo.only; recStart(); }):null,adds.has('film')?mb('🎬 Aggiungi un video','',pickFilm):null,mb('Scrivi un ricordo',canRecord()?'':'go',()=>{ memo.open=true; memo.pid=memo.pid||memo.only; drawMemories(); })));
  if(memo.only) out.push(bk('div','acts',mb('Vedi i ricordi di tutti','',()=>{ memo.only=null; drawMemories(); })));
  out.push(...all.map(m=>memoCard(m.p,m,true)));
  if(!all.length) out.push(bk('p','gone',memo.only?'Nessuno ha ancora raccontato qualcosa.':'Ancora nessun ricordo. Comincia tu, anche con due righe: gli altri ti seguiranno.'));
  box.replaceChildren(...out.filter(Boolean));
}
// ── Filmed memories: the "film" function checks the password and hands out one link ──
const FILM_BYTES=50e6;
async function filmApi(args){
  const r=await fetch(`${SUPABASE_URL}/functions/v1/film`,{method:'POST',headers:sbHeaders(),body:JSON.stringify({p_id:TREE_ID,p_password:familyPw||'',...args})});
  const j=await r.json().catch(()=>({}));
  if(!r.ok) throw Object.assign(new Error(j.message||'HTTP '+r.status),{wrongPassword:j.message==='wrong_password',full:j.message==='films_full',code:j.message});
  return j;
}
async function sendFilm(blob){
  const type=blob.type, {film,url}=await filmApi({action:'upload',mime:type,size:blob.size});
  await new Promise((ok,no)=>{
    const x=new XMLHttpRequest(); x.open('PUT',url);
    x.setRequestHeader('Content-Type',type==='video/quicktime'?'video/mp4':type);   // same container; browsers only trust the second name
    x.upload.onprogress=e=>{ rec.sent=e.lengthComputable?Math.round(e.loaded/e.total*100):0; const b=$id('memo-save'); if(b) b.textContent=`Carico il video… ${rec.sent}%`; };
    x.onload=()=>x.status<300?ok():no(new Error('HTTP '+x.status)); x.onerror=x.ontimeout=()=>no(new Error('network'));
    x.send(blob);
  });
  return film;
}
function pickFilm(){
  const f=bk('input',''); f.type='file'; f.accept='video/*'; f.hidden=true; document.body.append(f);
  f.onchange=()=>{
    const x=f.files[0]; f.remove(); if(!x) return;
    const ext=(x.name.match(/\.(\w+)$/)||[])[1]?.toLowerCase(), type={mp4:'video/mp4',m4v:'video/mp4',mov:'video/quicktime',webm:'video/webm','3gp':'video/3gpp'}[ext]||x.type;
    recDrop(); memo.open=true; memo.pid=memo.pid||memo.only;
    if(!/^video\/(mp4|quicktime|webm|3gpp)$/.test(type)) rec.err='Questo non è un video che il sito sa mostrare. Scegline uno girato con il telefono.';
    else if(x.size>FILM_BYTES) rec.err=`Il video pesa ${Math.round(x.size/1e6)} MB, il massimo è ${FILM_BYTES/1e6}. Accorcialo nell’app delle foto e riprova.`;
    else if(!x.size) rec.err='Il video è vuoto. Riprova.';
    else Object.assign(rec,{blob:x.type===type?x:new Blob([x],{type}),film:true,url:URL.createObjectURL(x)});
    recRedraw();
  };
  f.addEventListener('cancel',()=>f.remove());
  f.click();
}
// ── Recording a memory: kept in the family's private database, not in the tree ──
const REC_MAX=300, REC_BYTES=8e6, rec={mr:null,stream:null,blob:null,url:null,id:null,sec:0,timer:0,err:'',asking:false,film:false,sent:0};
const clock=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
const recRedraw=()=>{ if(page==='ricordi') drawMemories(); };
const toBase64=b=>new Promise((ok,no)=>{ const f=new FileReader(); f.onload=()=>ok(f.result.slice(f.result.indexOf(',')+1)); f.onerror=no; f.readAsDataURL(b); });
function recDrop(){ recStop(true); if(rec.url) URL.revokeObjectURL(rec.url); Object.assign(rec,{blob:null,url:null,id:null,err:'',film:false}); }
function recKeep(blob){
  if(/m4a|aac/.test(blob.type)) blob=new Blob([blob],{type:'audio/mp4'});
  if(blob.size>REC_BYTES){ rec.err='La registrazione è troppo lunga: prova con una più breve.'; return; }
  if(!blob.size){ rec.err='Non ho registrato nulla. Riprova.'; return; }
  Object.assign(rec,{blob,url:URL.createObjectURL(blob),id:null,err:'',film:false});
}
async function recStart(){
  if(rec.mr||rec.asking) return;
  recDrop();
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){ rec.err='Qui non si può registrare. Puoi scegliere un file audio, per esempio un memo vocale.'; recRedraw(); return; }
  rec.asking=true; recRedraw();
  try{ rec.stream=await navigator.mediaDevices.getUserMedia({audio:true}); }
  catch(e){ rec.err=e.name==='NotAllowedError'?'Il microfono non è autorizzato: consentilo nelle impostazioni del telefono, oppure scegli un file audio.':'Non trovo il microfono. Puoi scegliere un file audio.'; return; }
  finally{ rec.asking=false; if(!rec.stream) recRedraw(); }
  if(page!=='ricordi'||!memo.open){ rec.stream.getTracks().forEach(t=>t.stop()); rec.stream=null; return; }
  try{
    // mp4 first: every phone can play it back
    const type=['audio/mp4;codecs=mp4a.40.2','audio/mp4','audio/webm;codecs=opus','audio/webm'].find(t=>MediaRecorder.isTypeSupported(t));
    const mr=new MediaRecorder(rec.stream,{...(type&&{mimeType:type}),audioBitsPerSecond:48000}), parts=[], began=Date.now();
    mr.ondataavailable=e=>{ if(e.data.size) parts.push(e.data); };
    mr.onstop=()=>{
      clearInterval(rec.timer); mr.stream.getTracks().forEach(t=>t.stop()); rec.mr=rec.stream=null;
      if(!mr.dropped) recKeep(new Blob(parts,{type:(mr.mimeType||type||'audio/mp4').split(';')[0]}));
      recRedraw();
    };
    mr.start(1000); rec.mr=mr; rec.sec=0;
    rec.timer=setInterval(()=>{ rec.sec=(Date.now()-began)/1000; const c=$id('rec-time'); if(c) c.textContent=clock(rec.sec); if(rec.sec>=REC_MAX) recStop(); },250);
  }catch(_){ rec.stream?.getTracks().forEach(t=>t.stop()); rec.stream=rec.mr=null; rec.err='Non riesco a registrare. Puoi scegliere un file audio.'; }
  recRedraw();
}
function recStop(drop){ if(rec.mr){ rec.mr.dropped=!!drop; if(rec.mr.state!=='inactive') rec.mr.stop(); } }
function recBox(){
  const box=bk('div','rec'+(rec.mr?' on':''));
  if(rec.mr){
    const c=bk('b','',clock(rec.sec)); c.id='rec-time';
    box.append(bk('p','live',bk('i',''),'Sto registrando ',c),bk('p','','Parla con calma, fino a 5 minuti.'),mb('■ Ferma','go',()=>recStop()));
  }else if(rec.blob){
    const a=bk(rec.film?'video':'audio',''); a.controls=true; a.playsInline=true; a.src=rec.url; a.setAttribute('aria-label',rec.film?'Il tuo video':'La tua registrazione');
    if(rec.film) a.onerror=()=>a.replaceWith(bk('p','','Qui non riesco a mostrare l’anteprima, ma puoi salvarlo lo stesso.'));
    box.append(bk('p','',rec.film?'Il tuo video. Riguardalo prima di salvare.':'La tua registrazione. Riascoltala prima di salvare.'),a,
      // refused meanwhile: taking it away leaves the text, which can still be saved
      !adds.has(rec.film?'film':'voice')?mb(rec.film?'Togli il video':'Togli la registrazione','',()=>{ recDrop(); drawMemories(); }):rec.film?mb('Scegline un altro','',pickFilm):mb('Rifai','',()=>{ if(confirm('Buttare via questa registrazione e rifarla?')) recStart(); }));
  }else{
    const voice=adds.has('voice'), film=adds.has('film');
    const f=bk('input',''); f.type='file'; f.accept='audio/*,.m4a,.mp3,.ogg,.opus'; f.hidden=true;
    f.onchange=()=>{ const x=f.files[0]; if(!x) return; if(!/^audio\//.test(x.type)&&!/\.(m4a|mp3|ogg|opus|wav|aac)$/i.test(x.name)) rec.err='Questo non è un file audio.'; else recKeep(/^audio\//.test(x.type)?x:new Blob([x],{type:'audio/mp4'})); recRedraw(); };
    const go=mb(rec.asking?'Aspetto il microfono…':'🎤 Registra la voce','go',recStart); go.disabled=rec.asking;
    box.append(bk('p','',`Raccontalo ${[voice&&'a voce',film&&'con un video fino a 50 MB'].filter(Boolean).join(' o ')}: il testo verrà scritto dopo.`),
      ...(voice?[go]:[]),...(film?[mb('🎬 Aggiungi un video',voice?'':'go',pickFilm)]:[]),...(voice?[mb('Scegli un file audio','plain',()=>f.click()),f]:[]));
  }
  if(rec.err){ const e=bk('p','err',rec.err); e.setAttribute('role','alert'); box.append(e); }
  return box;
}
function memoForm(){
  const p=data.persons[memo.pid], f=bk('form','memo-form'), who=p?pageTile(p.id,'Cambia',()=>openPick('mem')):bk('button','tile add','Scegli la persona');
  if(!p){ who.type='button'; who.onclick=()=>openPick('mem'); }
  if(memo.by===null) memo.by=data.persons[me]?.name||'';
  const t=bk('textarea',''), by=bk('input',''), err=bk('p','err'), ok=bk('button','mb go',memo.busy?'Salvo…':'Salva il ricordo');
  t.id='memo-text'; t.maxLength=3000; t.value=memo.text; t.placeholder='Per esempio: la domenica faceva i tortelli per tutti e…'; t.oninput=()=>memo.text=t.value;
  by.id='memo-by'; by.type='text'; by.maxLength=60; by.value=memo.by; by.oninput=()=>memo.by=by.value;
  err.setAttribute('role','alert'); ok.disabled=memo.busy; ok.id='memo-save';
  const lt=bk('label','','Il ricordo'), lb=bk('label','','Chi racconta'); lt.htmlFor=t.id; lb.htmlFor=by.id;
  const records=!memo.edit&&(canRecord()||!!(rec.blob||rec.mr));
  if(records){ lt.textContent=rec.blob||rec.mr?'Due parole per presentarlo (se vuoi)':'Oppure scrivilo'; }
  const kept=memo.edit?Object.values(data.persons).flatMap(q=>q.mem||[]).find(m=>m.id===memo.edit)?.a:null, heard=!!(memo.edit?kept:rec.blob||rec.mr);
  let share=null;
  if(heard){
    const c=bk('input',''); c.type='checkbox'; c.id='memo-share'; c.checked=memo.share; c.onchange=()=>memo.share=c.checked;
    share=bk('label','share',c,bk('span','',bk('b','',(memo.edit?kept?.m==='video':rec.film)?'Fai vedere il video alla famiglia':'Fai ascoltare la voce alla famiglia'),bk('small','','Se togli la spunta, sul sito si legge solo il testo. Puoi cambiare idea con Correggi.')));
  }
  const quit=mb('Annulla','plain',()=>{ if(memo.busy) return; if(rec.blob&&!confirm(rec.film?'Lasciar perdere questo video?':'Buttare via la registrazione?')) return; recDrop(); Object.assign(memo,{open:false,text:'',edit:null,share:true}); drawMemories(); });
  f.append(...[bk('label','','Di chi parla'),who,records?recBox():null,share,lt,t,lb,by,err,bk('div','acts',ok,quit)].filter(Boolean));
  f.onsubmit=async e=>{
    e.preventDefault();
    if(memo.busy) return;
    if(!data.persons[memo.pid]){ err.textContent='Scegli prima di chi parla il ricordo.'; return; }
    if(rec.mr){ err.textContent='Prima ferma la registrazione.'; return; }
    if(!memo.text.trim()&&!heard){ err.textContent=records?'Registra o scrivi il ricordo.':'Scrivi il ricordo.'; return; }
    memo.busy=true; ok.disabled=true; ok.textContent='Salvo…';
    try{ await saveMemory(); } finally{ memo.busy=false; if(page==='ricordi') drawMemories(); }
  };
  return f;
}
// The tree now belongs to a newer app: the form stays as it is, to be taken away first
function memoryTooNew(){
  if(!treeTooNew(data)) return false;
  render(); setS('Non salvato');
  const more=rec.blob?' Prima scarica la registrazione e copia il testo: sono solo qui.':' Prima copia il testo del ricordo: è solo qui.';
  toastAction(REFUSED.too_new+more,rec.blob&&(rec.film?'Scarica il video':'Scarica la registrazione'),()=>{
    const a=document.createElement('a'); a.href=rec.url; a.download='ricordo.'+({'video/quicktime':'mov','video/3gpp':'3gp','audio/mp4':'m4a','audio/mpeg':'mp3'}[rec.blob.type]||rec.blob.type.split(/[/;]/)[1]); a.click();
  },'err',30000);
  return true;
}
async function saveMemory(){
  const before=reloads;
  await takeLatest();
  if(memoryTooNew()) return;                     // before sending a recording nobody could find
  if(reloads!==before) render();                 // the recording may not get through
  let voice=null;
  if(rec.blob&&!memo.edit){
    const film=rec.film;
    try{ rec.id=rec.id||(film?await sendFilm(rec.blob):await rpc('save_voice',{p_mime:rec.blob.type.split(';')[0],p_audio:await toBase64(rec.blob)})); }
    catch(e){ if(e.code==='not_in_plan'){ adds.delete(film?'film':'voice'); toastAction(film?'In questo albero non si possono aggiungere video. Togli il video per salvare il testo.':'In questo albero non si possono aggiungere registrazioni. Togli la registrazione per salvare il testo.',null,null,'err',8000); return; } if(film&&e.full){ toast('Non c’è più spazio per altri video: avvisa chi cura il sito','err'); return; } if(film&&!e.wrongPassword){ toast('Video non caricato: controlla la connessione e riprova. È ancora qui.','err'); return; } toast(e.wrongPassword?'La password è cambiata: ricarica la pagina':'Registrazione non salvata: controlla la connessione e riprova. È ancora qui.','err'); return; }
    voice=film?{s:rec.id,m:'video'}:{v:rec.id}; voices[rec.id]=rec.url;
  }
  await takeLatest();
  if(memoryTooNew()) return;
  const P=data.persons, p=P[memo.pid], t=memo.text.trim(), by=memo.by.trim();
  if(!p){ render(); toast('Questa persona non è più nell’albero','err'); return; }
  let old=null;
  if(memo.edit) Object.values(P).forEach(q=>{ const m=q.mem?.find(x=>x.id===memo.edit); if(m){ old=m; q.mem=q.mem.filter(x=>x!==m); if(!q.mem.length) delete q.mem; } });
  const a=voice||old?.a?{...(voice||old.a)}:null; if(a){ delete a.h; if(!memo.share) a.h=true; }
  const same=old&&!old.t&&old.tr!==undefined&&t===old.tr;   // untouched transcript: stays marked as one
  (p.mem=p.mem||[]).push({id:old?old.id:Date.now().toString(36)+Math.random().toString(36).slice(2,6),t:same?'':t,...(by&&{by}),...(a&&{a}),...(old?.tr!==undefined&&{tr:old.t||same?old.tr:''}),at:old?old.at:new Date().toISOString()});
  if(voice) Object.assign(rec,{blob:null,url:null,id:null,film:false});
  if(page) $id('extra').scrollTop=0;
  Object.assign(memo,{open:false,text:'',edit:null,share:true,only:memo.only&&p.id});
  markDirty(); render(); await saveTree();
}
async function dropMemory(pid,id){
  if(!confirm('Eliminare questo ricordo per tutti?')) return;
  await takeLatest();
  if(treeTooNew(data)){ render(); sayRefused('too_new'); return; }
  const p=data.persons[pid]; if(!p?.mem?.some(m=>m.id===id)){ render(); return; }
  p.mem=p.mem.filter(m=>m.id!==id); if(!p.mem.length) delete p.mem;
  markDirty(); render(); await saveTree();
}

