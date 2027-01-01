// ════════════════════════════════════════════════════════════════
//  STATISTICHE — everything here is computed from the current tree
// ════════════════════════════════════════════════════════════════
addSection({id:'statistiche',title:'Statistiche',menu:'bar',
  isOpen:()=>$id('stats').classList.contains('open'),
  open(){ $id('stats').classList.add('open'); renderStats(); $id('stats-close').focus(); },
  close(){ $id('stats').classList.remove('open'); },
  draw:()=>renderStats()});
const openStats=()=>showSection('statistiche'), closeStats=()=>closeSection('statistiche');
