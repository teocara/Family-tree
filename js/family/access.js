// ── Lock screen ─────────────────────────────────────────────────
const lockEl=id=>document.getElementById(id);
function showLock(error=''){
  document.body.classList.add('locked');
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
  if(Array.isArray(remote.places)) places=remote.places;
  newsAt=remote.news_at||null; newsDot();
  document.getElementById('story-body').innerHTML=remote.story||'<h2>La nostra storia</h2><p class="intro">La storia non è disponibile in questo momento.</p>';
}
function unlock(){
  lockEl('lock-input').value='';
  document.body.classList.remove('locked'); setInert(false);
  render(); setTimeout(startView,90); startPolling();
  if(location.hash===STATS_HASH) openStats();
  if(location.hash===STORY_HASH) openStory();
  if(location.hash===VIDEO_HASH) openVideo();
  if(location.hash===BOND_HASH) openBond();
  if(PAGES[location.hash.slice(1)]) openPage(location.hash.slice(1));
}
// for a borrowed or shared device
function forgetDevice(){
  if(!confirm((dirty?'Hai modifiche non salvate, che andranno perse.\n\n':'')+'Vuoi dimenticare la password su questo dispositivo? Per rivedere l’albero dovrai scriverla di nuovo.')) return;
  dirty=false; wipeDevice(); location.reload();
}
function wipeDevice(){ rememberPw(null); try{ localStorage.removeItem(STORAGE_KEY); localStorage.removeItem(ME_KEY); localStorage.removeItem(SKIP_KEY); localStorage.removeItem(SEEN_KEY); }catch(_){} }

async function loadTree(){
  setS('Caricamento…'); setInert(true);
  let saved=null; try{ saved=localStorage.getItem(STORAGE_KEY); }catch(_){}
  if(!cloudOn()){                 // local-only fallback
    if(window.storage){ try{ const r=await window.storage.get(STORAGE_KEY,true); if(r&&r.value) saved=r.value; }catch(_){} }
    data=saved?migrate(JSON.parse(saved)):clone(DEFAULT);
    setS(saved?'Caricato (solo qui)':'Albero nuovo'); unlock(); return;
  }
  if(familyPw===null){ showLock(); return; }
  try{ useRemote(await cloudLoad()); setS('Caricato dal cloud ✓'); }
  catch(e){
    if(e.wrongPassword){ wipeDevice(); showLock('La password è cambiata. Scrivi quella nuova.'); return; }
    // offline: this device was let in before, so its own copy may be shown
    if(!saved){ showLock('Non riesco a collegarmi. Controlla la connessione e riprova.'); return; }
    try{ useRemote({data:JSON.parse(saved),updated_at:null}); }
    catch(_){ showLock('Non riesco a collegarmi. Controlla la connessione e riprova.'); return; }
    setS('Cloud non raggiungibile – copia locale');
    toast('Cloud non raggiungibile, uso la copia salvata su questo dispositivo','err');
  }
  unlock();
}

