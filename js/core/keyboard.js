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
  const vv=window.visualViewport, root=document.documentElement; let timers=[], typed=false, tall=0;
  // the page is exactly as tall as the screen, so it needs a little room to be scrolled at all
  const nudge=()=>{ root.style.minHeight='calc(100% + 2px)'; window.scrollTo(0,1); window.scrollTo(0,0); root.style.minHeight=''; };
  const settle=()=>{
    const a=document.activeElement;
    let field=a&&a.matches('textarea,select,[contenteditable],input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=button])');
    if(field&&!a.getClientRects().length){ a.blur(); field=false; } // a hidden field would keep the keyboard
    if(!field) tall=window.innerHeight;                              // Android shortens the page instead
    if(field&&(!vv||Math.max(tall,window.innerHeight)-vv.height>120)){ typed=true; return; } // still typing
    if(vv&&vv.scale>1.01) return;                                // zoomed in on purpose
    // after typing, once more even if the phone reports that all is well
    if(window.scrollY>0||(vv&&vv.offsetTop>0)||(typed&&!field)){ typed=false; nudge(); }
  };
  document.addEventListener('focusin',e=>{ if(e.target.matches('input,textarea,select')) typed=true; });
  tall=window.innerHeight;
  const soon=()=>{ timers.forEach(clearTimeout); timers=[60,350,800].map(ms=>setTimeout(settle,ms)); };
  ['focusout','click'].forEach(e=>document.addEventListener(e,soon));
  ['scroll','pageshow','orientationchange'].forEach(e=>window.addEventListener(e,soon));
  document.addEventListener('visibilitychange',soon);
  if(vv) ['resize','scroll'].forEach(e=>vv.addEventListener(e,soon));
})();
document.getElementById('f-name').addEventListener('keydown',e=>{if(e.key==='Enter')document.getElementById('f-birth').focus();});

