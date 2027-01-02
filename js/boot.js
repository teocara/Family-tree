// ════════════════════════════════════════════════════════════════
//  BOOT
// ════════════════════════════════════════════════════════════════
// A file of the app is missing (see the top of index.html): nothing starts.
if(!window.fileMissing){
  // hide cloud-only refresh button when running local-only
  if(!cloudOn()){ const rb=document.getElementById('refresh-btn'); if(rb) rb.style.display='none'; }
  // On phones, start with the top bar collapsed for maximum tree space (the ≡
  // button brings it back). Desktop always shows the bar.
  if(window.matchMedia('(max-width:640px), (max-height:500px) and (orientation:landscape)').matches){
    document.body.classList.add('bar-hidden');
  }
  if(INVITE===null) loadTree(); else startCreate(INVITE);
}
