let base=null, reloads=0;   // the tree as last loaded or saved; how often it was replaced (an older "Annulla" no longer fits)
// Saves on top of whatever the others have saved. Returns null if the person gives up.
// keepCopy writes the copy on this device: again after a password was typed, unless it is refused.
async function cloudSaveMerged(keepCopy){
  let added=false, typed=false;
  for(;;){
    try{
      let latest, refused=false;
      try{ latest=await cloudUpdatedAt(); }
      catch(e){ refused=e.wrongPassword; throw e; }
      finally{ if(typed&&!refused) keepCopy(); typed=false; }
      if(latest&&(!remoteUpdatedAt||new Date(latest)>new Date(remoteUpdatedAt))){
        const remote=await cloudLoad(); migrate(remote.data);
        if(treeTooNew(remote.data)) throw Object.assign(new Error('newer format'),{code:'too_new'});
        if(base&&remoteUpdatedAt){
          const {tree,moved}=mergeTree(base,data,remote.data), nu=i=>moved[i]||i;
          data=tree; famPid=nu(famPid); famTrail=famTrail.map(nu); memo.pid=nu(memo.pid); memo.only=nu(memo.only); selId=nu(selId); added=true;
        }else if(!confirm('Sei partito da una copia salvata su questo dispositivo, che potrebbe essere vecchia.\n\nPremi OK per salvarla comunque al posto di quella di tutti.\nPremi Annulla per lasciare tutto com’è.')) return {cancelled:true};
        base=clone(remote.data); remoteUpdatedAt=remote.updated_at; reloads++;
      }
      const sent=clone(data), at=await cloudSave(sent);
      base=sent; return {at,added,later:JSON.stringify(sent)!==JSON.stringify(data)};
    }catch(e){
      if(!e.wrongPassword) throw e;
      const again=familyPw!==null;
      rememberPw(null);
      const pw=await askPw(again?'Password errata. Riprova: contano anche maiuscole e minuscole.':'');
      if(pw===null) return null;
      rememberPw(pw); typed=true;
    }
  }
}

// Why the database, or this page, refused a save
const REFUSED={
  tree_too_big:"L'albero è troppo pesante: togli qualche foto e salva di nuovo.",
  too_new:"Ricarica la pagina: l'app è stata aggiornata.",
};
const ONLY_HERE='Le modifiche sono solo in questa pagina aperta: non chiuderla.';
// The copy on this device could not be written (its space is shared by every family
// opened here): what is in this page is all there is. With nothing changed here,
// nothing can be lost.
function sayOnlyHere(why){ setS('Non salvato'); if(!dirty) toast(why,'err'); else toastAction(why+' '+ONLY_HERE,'Scarica una copia di sicurezza',exportJSON,'err',30000); }
function sayRefused(code,kept=true){
  if(!kept&&dirty){ sayOnlyHere(code==='too_new'?"L'app è stata aggiornata, ma non ricaricare ancora.":REFUSED[code]); return; }
  setS('Non salvato');
  // reloading would drop what was changed here
  if(code==='too_new'&&dirty) toastAction(REFUSED[code],'Scarica una copia di sicurezza',exportJSON,'err',30000);
  else toastAction(REFUSED[code],null,null,'err',8000);
}
let saving=false, holding=null;
// Runs `work`, which changes the password or deletes the tree, when no save is under way;
// a save asked meanwhile waits for it. Otherwise it would find its password refused.
// A save that does not end is not waited for: then only `stuck` runs.
async function withoutSaving(work,stuck){
  for(const from=Date.now();saving;await new Promise(ok=>setTimeout(ok,50))) if(Date.now()-from>10000) return stuck();
  holding=work();
  try{ return await holding; } finally{ holding=null; }
}
async function saveTree(){
  if(saving||document.body.classList.contains('locked')) return;           // e.g. Ctrl+S while the password box is open
  saving=true;
  try{
    await holding?.catch(()=>{});
    if(!document.body.classList.contains('locked')) await saveTreeNow();
  } finally{ saving=false; }
}
async function saveTreeNow(){
  setS('Salvataggio…');
  const json=JSON.stringify(data);
  checkTreeSize(json);
  // Always keep a local backup copy too. But a device that has forgotten another family,
  // maybe from another tab, could not open the copy, and nobody would take it away.
  let kept=false;
  const keepCopy=()=>{ kept=false; if(TREE_ID===HOME_TREE||!cloudOn()||deviceKnows()) try{ localStorage.setItem(STORAGE_KEY,JSON.stringify(data)); kept=true; }catch(_){} };
  keepCopy();

  if(treeTooNew(data)){ sayRefused('too_new',kept); return; }
  if(cloudOn()){
    const before=reloads;
    try{
      const saved=await cloudSaveMerged(keepCopy);
      if(saved?.cancelled){ if(!kept){ sayOnlyHere('Non salvato.'); return; } setS('Salvataggio annullato'); toast('Non salvato: le tue modifiche sono solo su questo dispositivo'); return; }
      if(saved===null){ if(reloads!==before) render(); setS('Non salvato'); toast('Non salvato: serve la password di famiglia. Le modifiche sono ancora qui, premi 💾 Salva per riprovare','err'); return; }
      remoteUpdatedAt=saved.at; ownSave(saved.at);
      if(saved.added) render();
      if(saved.later){ setS('Modifiche non salvate'); toast('Salvato, ma hai cambiato ancora qualcosa: premi 💾 Salva'); return; }
      markSaved(); setS('Salvato nel cloud ✓ – '+new Date().toLocaleTimeString('it'));
      toast(saved.added?'Salvato, insieme alle ultime modifiche degli altri':'Salvato — ora lo vedono tutti','ok');
      dismissUpdateBanner();
    }catch(e){
      if(reloads!==before) render();                                            // already merged with the others' changes
      if(Object.hasOwn(REFUSED,e.code)){ sayRefused(e.code,kept); return; }
      if(!kept){ sayOnlyHere('Errore nel salvataggio cloud.'); return; }
      setS('Errore cloud');
      toast('Errore nel salvataggio cloud — copia locale conservata','err');
    }
  } else {
    let ok=false;
    if(window.storage){ try{ await window.storage.set(STORAGE_KEY,json,true); ok=true; }catch(_){} }
    try{ localStorage.setItem(STORAGE_KEY,json); ok=true; }catch(_){}
    if(ok){ markSaved(); setS('Salvato (solo qui) ✓'); toast('Salvato su questo dispositivo','ok'); }
    else { setS('Errore'); toast('Impossibile salvare','err'); }
  }
}

// Manual refresh to pull others' latest changes from the cloud
async function refreshTree(){
  if(!cloudOn()){ toast('Cloud non configurato'); return; }
  if(dirty && !confirm('Hai modifiche non salvate. Ricaricare dal cloud e perderle?')) return;
  setS('Aggiornamento…');
  try{
    const remote=await cloudLoad();
    if(document.body.classList.contains('locked')) return;                       // deleted meanwhile
    if(remote){ useRemote(remote); markSaved(); render(); if(!famOn) setTimeout(startView,60); setS('Aggiornato ✓'); toast('Albero aggiornato','ok'); dismissUpdateBanner(); }
    else toast('Nessun dato nel cloud');
  }catch(e){ setS('Errore'); toast('Aggiornamento fallito','err'); }
}
function importJSON(){
  const input=document.createElement('input');
  input.type='file'; input.accept='.json,application/json';
  input.onchange=e=>{
    const file=e.target.files[0]; if(!file) return;
    const reader=new FileReader();
    reader.onload=ev=>{
      try{
        const imported=JSON.parse(ev.target.result);
        if(!imported.unions||!imported.persons) throw new Error('Formato non valido');
        data=migrate(imported); markDirty();
        render(); setTimeout(zoomFit,80);
        toast('Albero importato — premi 💾 Salva per conservarlo','ok');
        setS('Importato – non salvato');
      }catch(err){ toast('File non valido: '+err.message,'err'); }
    };
    reader.readAsText(file);
  };
  input.click();
}
function exportJSON(){
  const b=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const a=document.createElement('a');a.href=URL.createObjectURL(b);
  a.download='albero-famiglia.json';a.click();
  toast('Backup scaricato','ok');
}
function setS(m){document.getElementById('status').textContent=m;}
function markDirty(){
  dirty=true;
  const b=document.getElementById('save-btn');
  if(b) b.classList.add('dirty');
  const f=document.getElementById('save-fab');
  if(f) f.classList.add('dirty');
  setS('Modifiche non salvate');
}
function markSaved(){
  dirty=false;
  const b=document.getElementById('save-btn');
  if(b) b.classList.remove('dirty');
  const f=document.getElementById('save-fab');
  if(f) f.classList.remove('dirty');
}
function toggleHint(){
  document.getElementById('hint').classList.toggle('hidden');
}
// Show/hide the whole top bar (header + toolbar) to give the tree the full screen.
function toggleBar(){
  document.body.classList.toggle('bar-hidden');
  // the tree area resizes, so refit after the layout settles
  setTimeout(zoomFit,60);
}
let toastTimer=null;
function toast(m,type){ toastAction(m,null,null,type); }
function toastAction(m,actionLabel,onAction,type,ms){
  const el=document.getElementById('toast');
  clearTimeout(toastTimer);
  el.innerHTML='';
  el.appendChild(document.createTextNode(m));
  if(actionLabel && onAction){
    const btn=document.createElement('button');
    btn.type='button'; btn.className='toast-action'; btn.textContent=actionLabel;
    btn.onclick=e=>{ e.stopPropagation(); el.className='toast'; onAction(); };
    el.appendChild(btn);
  }
  el.className='toast show'+(type==='err'?' err':type==='ok'?' ok':'');
  const duration=ms||(actionLabel?8000:3200);
  toastTimer=setTimeout(()=>el.className='toast',duration);
}

