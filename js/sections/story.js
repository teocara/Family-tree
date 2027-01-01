// La nostra storia: fixed text, with names that lead to the person in the tree
addSection({id:'storia',title:'Storia',feature:'story',menu:'bar',
  isOpen:()=>$id('story').classList.contains('open'),
  open(){ const box=$id('story'); box.classList.add('open'); box.scrollTop=0; $id('story-close').focus(); },
  close(){ $id('story').classList.remove('open'); }});
const openStory=()=>showSection('storia'), closeStory=()=>closeSection('storia');
document.getElementById('story-body').addEventListener('click',e=>{
  const who=e.target.closest('.who'); if(!who) return;
  if(!data||!pos[who.dataset.p]){ toast('Questa persona non è più nell’albero'); return; }
  closeStory();
  if(lineSet&&!lineSet.has(who.dataset.p)) showLine(null);
  goToPerson(who.dataset.p);
});
