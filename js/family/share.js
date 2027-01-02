// ════════════════════════════════════════════════════════════════
//  SHARE
// ════════════════════════════════════════════════════════════════
// the page open now, but never the one to manage the tree
const shareLink=()=>familyUrl(location.hash==='#gestisci'?'':location.hash);
function openShare(){
  document.getElementById('share-url').textContent=shareLink();
  const cloud=cloudOn();
  document.getElementById('share-steps-cloud').style.display = cloud?'block':'none';
  document.getElementById('share-steps-local').style.display = cloud?'none':'block';
  document.getElementById('share-sub').textContent = cloud
    ? 'Tutti coloro che aprono questo link vedono e modificano lo stesso albero. Le modifiche salvate sono condivise.'
    : 'Questo link apre l\u2019albero, ma il salvataggio è ancora solo locale. Attiva il cloud per la condivisione completa.';
  document.getElementById('ov-share').classList.add('open');
}
function closeShare(){document.getElementById('ov-share').classList.remove('open');}
function copyLink(){
  const url=shareLink();
  navigator.clipboard?.writeText(url).then(
    ()=>toast('Link copiato negli appunti','ok'),
    ()=>fallbackCopy(url)
  );
  if(!navigator.clipboard) fallbackCopy(url);
}
// for browsers without the clipboard, or that refuse it
function oldCopy(text){
  const t=document.createElement('textarea');t.value=text;document.body.appendChild(t);t.select();
  let ok=false; try{ok=document.execCommand('copy');}catch(_){}
  t.remove(); return ok;
}
function fallbackCopy(text){
  if(oldCopy(text)) toast('Link copiato','ok'); else toast('Copia manualmente il link','err');
}

