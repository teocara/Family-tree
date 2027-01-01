// ════════════════════════════════════════════════════════════════
//  KEYBOARD
// ════════════════════════════════════════════════════════════════
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&findSection(sectionOpen())?.overlay){closeSection(sectionOpen());return;}
  if(e.key==='Escape'&&$id('pick').classList.contains('open')){closePick();return;}
  if(e.key==='Escape'){closeSheet();closeSections();closeAdd();closeEdit();closeShare();hideQuickbar();closeSearch();closeMsg();closePw(null);closePdf();}
  if((e.ctrlKey||e.metaKey)&&e.key==='s'){e.preventDefault();saveTree();}
});
window.addEventListener('beforeunload',e=>{if(dirty||rec.mr||rec.blob){e.preventDefault();e.returnValue='';}});
// allow Enter to submit add modal
document.getElementById('f-note').addEventListener('keydown',e=>{if(e.key==='Enter')submitAdd();});
// iPhones push the whole page up for the keyboard and sometimes leave it there when
// the keyboard closes: the top slides away and a gap stays under the menu. Put it back.
(function(){
  const vv=window.visualViewport; let timers=[];
  const settle=()=>{
    let a=document.activeElement;
    const field=a&&a.matches('textarea,select,[contenteditable],input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=button])');
    if(field){ if(a.getClientRects().length) return; a.blur(); } // a hidden field would keep the keyboard
    if(vv&&vv.scale>1.01) return;                                // zoomed in on purpose
    if(window.scrollY>0||(vv&&vv.offsetTop>0)){ window.scrollTo(0,1); window.scrollTo(0,0); }
  };
  const soon=()=>{ timers.forEach(clearTimeout); timers=[60,350,800].map(ms=>setTimeout(settle,ms)); };
  ['focusout','click'].forEach(e=>document.addEventListener(e,soon));
  ['scroll','pageshow','orientationchange'].forEach(e=>window.addEventListener(e,soon));
  document.addEventListener('visibilitychange',soon);
  if(vv) ['resize','scroll'].forEach(e=>vv.addEventListener(e,soon));
})();
document.getElementById('f-name').addEventListener('keydown',e=>{if(e.key==='Enter')document.getElementById('f-birth').focus();});

