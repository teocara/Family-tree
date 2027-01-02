// ════════════════════════════════════════════════════════════════
//  SHARE
// ════════════════════════════════════════════════════════════════
function openShare(){
  document.getElementById('share-url').textContent=familyUrl(location.hash);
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
  const url=familyUrl(location.hash);
  navigator.clipboard?.writeText(url).then(
    ()=>toast('Link copiato negli appunti','ok'),
    ()=>fallbackCopy(url)
  );
  if(!navigator.clipboard) fallbackCopy(url);
}
function fallbackCopy(text){
  const t=document.createElement('textarea');t.value=text;document.body.appendChild(t);t.select();
  try{document.execCommand('copy');toast('Link copiato','ok');}catch(e){toast('Copia manualmente il link',true);}
  document.body.removeChild(t);
}

