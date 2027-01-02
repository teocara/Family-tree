// ── The name of the family ──────────────────────────────────────
// Always written as text: it is whatever the family typed.
const cleanFamilyName=s=>String(s??'').trim().replace(/^famiglia\s+/i,'');
let familyTitle='', givenName='';   // the name as it was given, for who has to write it again
function setFamily(name){
  givenName=cleanFamilyName(name);
  const n=givenName.replace(/^famiglia$/i,'');   // named just "Famiglia": not twice
  familyTitle=n?'Albero della Famiglia '+n:'Albero di famiglia';
  document.title=n?'Albero Genealogico – Famiglia '+n:familyTitle;
  document.querySelectorAll('.lock h1,header h1').forEach(h=>{ h.textContent=familyTitle; });
  document.getElementById('video-save').download='Video-Famiglia'+(n&&'-'+n.replace(/[^\p{L}\p{M}\p{N}]+/gu,'-').replace(/^-|-$/g,''))+'.mp4';
}
// The other families' name and plan, kept with their copy for when there is no
// connection. Nobody sees the name before the password has been accepted here.
const FAMILY_KEY=deviceKey('albero_famiglia');
function knownFamily(){ try{ return JSON.parse(localStorage.getItem(FAMILY_KEY))||{}; }catch(_){ return {}; } }
// Set while the family asks to delete the tree (js/family/manage.js), until the answer is known
const ENDING_KEY=deviceKey('albero_cancellazione');
const hideFamily=()=>setFamily(TREE_ID===HOME_TREE&&INVITE===null?HOME_NAME:'');
hideFamily();

// ── Lock screen ─────────────────────────────────────────────────
const lockEl=id=>document.getElementById(id);
// the form for who forgot the password (js/family/manage.js) goes away with what was typed
function closeRecover(){ lockEl('lock').classList.remove('recovering'); lockEl('lock').querySelector('.recover')?.remove(); }
function showLock(error=''){
  closeRecover();
  document.body.classList.add('locked'); hideFamily();
  lockEl('lock').classList.remove('waiting');
  lockEl('lock-say').textContent='Scrivi la password per vedere l’albero. Su questo dispositivo la chiederemo una volta sola.';
  lockEl('lock-err').textContent=error;
  lockEl('lock-go').disabled=false; lockEl('lock-go').textContent='Entra';
  setInert(true); lockEl('lock-input').focus();
}
// keep the keyboard and screen readers out of the page behind the lock
function setInert(on){ [...document.body.children].forEach(e=>{ if(e.id!=='lock'&&e.tagName!=='SCRIPT') e.inert=on; }); }
async function submitLock(){
  const pw=lockEl('lock-input').value.trim();
  if(!pw){ lockEl('lock-err').textContent='Scrivi la password.'; return; }
  lockEl('lock-go').disabled=true; lockEl('lock-go').textContent='Controllo…'; lockEl('lock-err').textContent='';
  try{ const remote=await cloudLoad(pw); useRemote(remote); rememberPw(pw); }
  catch(e){
    showLock(e.wrongPassword?'Password errata. Contano anche maiuscole e minuscole.':'Non riesco a collegarmi. Controlla la connessione e riprova.');
    return;
  }
  setS('Caricato dal cloud ✓'); unlock();
}
function useRemote(remote){
  if(!remote) throw new Error('Nessun albero');
  data=migrate(remote.data); remoteUpdatedAt=remote.updated_at; base=remote.updated_at?clone(data):null; reloads++;
  const {name,features:see,adds:add}=remote;
  setFamily(name||(TREE_ID===HOME_TREE?HOME_NAME:'')); setPlan(see,add); applyFeatures();
  if(TREE_ID!==HOME_TREE&&remote.updated_at) keep(FAMILY_KEY,JSON.stringify({name,features:see,adds:add}));
  places=Array.isArray(remote.places)?remote.places:null;
  newsAt=remote.news_at||null; newsDot();
  document.getElementById('story-body').innerHTML=remote.story||'<h2>La nostra storia</h2><p class="intro">La storia non è disponibile in questo momento.</p>';
}
function unlock(){
  lockEl('lock-input').value='';
  document.body.classList.remove('locked'); setInert(false);
  render(); setTimeout(startView,90); startPolling();
  applyFeatures(); followLink();
}
// for a borrowed or shared device
function forgetDevice(){
  const code=pendingOf(TREE_ID).some(p=>p.code)?'Non hai ancora confermato di aver salvato il codice di recupero: da qui andrà perso, e nessuno può ridartelo. Per rivederlo, apri di nuovo l’invito prima di continuare.\n\n':'';
  if(!confirm(code+(dirty?'Hai modifiche non salvate, che andranno perse.\n\n':'')+'Vuoi dimenticare la password su questo dispositivo? Per rivedere l’albero dovrai scriverla di nuovo.')) return;
  dirty=false; wipeDevice(); location.reload();
}
function wipeDevice(){ rememberPw(null); pendingOf(TREE_ID).forEach(p=>keep(p.key,null)); try{ localStorage.removeItem(STORAGE_KEY); localStorage.removeItem(ME_KEY); localStorage.removeItem(SKIP_KEY); localStorage.removeItem(SEEN_KEY); localStorage.removeItem(FAMILY_KEY); localStorage.removeItem(ENDING_KEY); }catch(_){} }

async function loadTree(){
  if(TREE_ID===null){                // still "waiting": there is nothing to type
    setInert(true); lockEl('lock-say').textContent="Il link non è completo. Chiedi a chi te l'ha mandato di inviarlo di nuovo."; return;
  }
  setS('Caricamento…'); setInert(true);
  let saved=null; try{ saved=localStorage.getItem(STORAGE_KEY); }catch(_){}
  if(!cloudOn()){                 // local-only fallback
    if(window.storage){ try{ const r=await window.storage.get(STORAGE_KEY,true); if(r&&r.value) saved=r.value; }catch(_){} }
    data=saved?migrate(JSON.parse(saved)):clone(DEFAULT);
    setS(saved?'Caricato (solo qui)':'Albero nuovo'); unlock(); return;
  }
  if(familyPw===null){ showLock(); return; }
  if(TREE_ID!==HOME_TREE) setFamily(knownFamily().name);     // this device was let in before
  try{ useRemote(await cloudLoad()); keep(ENDING_KEY,null); setS('Caricato dal cloud ✓'); }
  catch(e){
    if(e.wrongPassword){
      let ending=null; try{ ending=localStorage.getItem(ENDING_KEY); }catch(_){}
      wipeDevice();
      showLock(ending?'Avevi chiesto di cancellare questo albero, e ora non si apre più: quasi certamente è stato cancellato, e puoi chiudere la pagina. Se invece qualcuno ha cambiato la password, scrivi quella nuova.':'La password è cambiata. Scrivi quella nuova.'); return;
    }
    // offline: this device was let in before, so its own copy may be shown
    if(!saved){ showLock('Non riesco a collegarmi. Controlla la connessione e riprova.'); return; }
    try{ useRemote({...knownFamily(),data:JSON.parse(saved),updated_at:null}); }
    catch(_){ showLock('Non riesco a collegarmi. Controlla la connessione e riprova.'); return; }
    setS('Cloud non raggiungibile – copia locale');
    toast('Cloud non raggiungibile, uso la copia salvata su questo dispositivo','err');
  }
  unlock();
}

