// ════════════════════════════════════════════════════════════════
//  STATISTICHE — everything here is computed from the current tree
// ════════════════════════════════════════════════════════════════
const STATS_HASH='#statistiche';
function statsOpen(){ return document.getElementById('stats').classList.contains('open'); }
function openStats(){
  hideQuickbar(); closeSearch();
  document.getElementById('stats').classList.add('open');
  if(location.hash!==STATS_HASH) location.hash=STATS_HASH;
  renderStats(); markTab();
  document.getElementById('stats-close').focus();
}
function closeStats(){
  if(!statsOpen()) return;
  document.getElementById('stats').classList.remove('open'); markTab(); askMe();
  if(location.hash===STATS_HASH) history.replaceState(null,'',location.pathname+location.search);
}
