// ════════════════════════════════════════════════════════════════
//  NOVITÀ, RICORDI, MAPPA DEI LUOGHI — three pages in one window
// ════════════════════════════════════════════════════════════════
const PAGES={novita:{title:'Novità',draw:()=>drawNews()},ricordi:{title:'Ricordi',draw:()=>drawMemories()},mappa:{title:'Mappa dei luoghi',draw:()=>drawMap()}};
function openPage(k){
  hideQuickbar(); closeSearch(); closeStory(); closeStats(); closeBond();
  if(k==='novita') news=null;
  page=k; const box=$id('extra');
  box.classList.add('open'); box.setAttribute('aria-label',PAGES[k].title);
  $id('extra-body').classList.toggle('wide-page',k==='mappa');
  if(location.hash!=='#'+k) location.hash=k;
  PAGES[k].draw(); box.scrollTop=0; markTab(); $id('extra-close').focus({preventScroll:true});
}
function closePage(){
  if(!page) return;
  if(page==='ricordi') recStop();
  const was='#'+page; page=null; $id('extra').classList.remove('open'); markTab(); askMe();
  if(location.hash===was) history.replaceState(null,'',location.pathname+location.search);
}
function goFromPage(i){ closePage(); if(lineSet&&!lineSet.has(i)) showLine(null); goToPerson(i); }
function pageTile(i,small,fn){
  const p=data.persons[i], b=bk('button','tile'+lit(i),avatar(p),bk('span','',bk('b','',p.name),small&&bk('small','',small))); b.type='button'; b.onclick=fn||(()=>goFromPage(i)); return b;
}

