// La nostra storia: fixed text, with names that lead to the person in the tree
const STORY_HASH='#storia';
function storyOpen(){ return document.getElementById('story').classList.contains('open'); }
function openStory(){
  hideQuickbar(); closeSearch();
  const box=document.getElementById('story');
  box.classList.add('open'); box.scrollTop=0; markTab();
  if(location.hash!==STORY_HASH) location.hash=STORY_HASH;
  document.getElementById('story-close').focus();
}
function closeStory(){
  if(!storyOpen()) return;
  document.getElementById('story').classList.remove('open'); markTab(); askMe();
  if(location.hash===STORY_HASH) history.replaceState(null,'',location.pathname+location.search);
}
document.getElementById('story-body').addEventListener('click',e=>{
  const who=e.target.closest('.who'); if(!who) return;
  if(!data||!pos[who.dataset.p]){ toast('Questa persona non è più nell’albero'); return; }
  closeStory();
  if(lineSet&&!lineSet.has(who.dataset.p)) showLine(null);
  goToPerson(who.dataset.p);
});
