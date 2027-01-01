// ════════════════════════════════════════════════════════════════
//  SEARCH — find a person by name, pan/zoom to them
// ════════════════════════════════════════════════════════════════
function toggleSearch(){
  const panel=document.getElementById('search-panel');
  panel.classList.toggle('open');
  if(panel.classList.contains('open')){
    const inp=document.getElementById('search-input');
    inp.value=''; renderSearchResults('');
    setTimeout(()=>inp.focus(),50);
  }
}
function closeSearch(){ document.getElementById('search-panel').classList.remove('open'); }
function onSearchInput(){ renderSearchResults(document.getElementById('search-input').value.trim()); }
function renderSearchResults(q){
  const box=document.getElementById('search-results');
  box.innerHTML='';
  if(!q || !data) return;
  const qLower=q.toLowerCase();
  const matches=Object.values(data.persons)
    .filter(p=>p.name.toLowerCase().includes(qLower))
    .slice(0,20);
  if(!matches.length){
    const d=document.createElement('div'); d.className='search-empty'; d.textContent='Nessun risultato';
    box.appendChild(d); return;
  }
  matches.forEach((p,i)=>{
    const el=document.createElement('div');
    el.className='search-result'+(i===0?' active':'');
    el.textContent=p.name+(p.birth?' ('+p.birth+')':'');
    el.onclick=()=>goToPerson(p.id);
    box.appendChild(el);
  });
}
function onSearchKeydown(e){
  if(e.key==='Enter'){ const first=document.querySelector('.search-result'); if(first) first.click(); }
  else if(e.key==='Escape'){ closeSearch(); }
}
function goToPerson(pid){
  if(!pos[pid]) return;
  closeSearch();
  if(phone.matches&&famOn){ famGo(pid); return; }
  const p=pos[pid];
  scale=Math.max(scale,.8);
  panX=wrap.clientWidth/2-p.x*scale; panY=wrap.clientHeight/2-p.y*scale;
  applyT();
  const node=[...inner.querySelectorAll('.node')].find(n=>n.dataset.pid===pid);
  if(node) selectPerson(pid,node);
}
document.addEventListener('mousedown',e=>{
  const panel=document.getElementById('search-panel'), fab=document.getElementById('search-fab');
  if(panel.classList.contains('open') && !panel.contains(e.target) && e.target!==fab) closeSearch();
});

