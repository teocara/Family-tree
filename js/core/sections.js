// ════════════════════════════════════════════════════════════════
//  SECTIONS — the one list of the pages that open over the tree
// ════════════════════════════════════════════════════════════════
// A section presents itself once, in its own file, with addSection(). Its link
// (#id), the phone menu, opening, closing and the back button follow from here.
//   id, title    the link, and the name people read
//   hint         a second line under the title, in the "Altro" menu
//   feature      shown only to families that have this feature (null: to everyone)
//   menu         'altro': listed in "Altro", in the order of the <script> tags.
//                'bar': has its own button in the phone bar (#mnav in index.html)
//   overlay      opens on top of another section, and closing goes back to it
//   open(box), close()   show and clear away the section
//   isOpen()     only for a section with a window of its own in index.html, which it
//                shows and hides by itself. Without it the section draws in `box`,
//                inside the shared window, and only has to clean up in close().
//   draw(box)    the tree changed while the section was open; without it, a section
//                in the shared window is opened again
const sections=[];
function addSection({id,title,hint='',feature=null,menu=null,overlay=false,open,close=()=>{},isOpen=null,draw=null}){
  const shared=!isOpen;
  sections.push({id,title,hint,feature,menu,overlay,shared,open,close,isOpen:isOpen||(()=>page===id),draw:draw||(shared?open:()=>{})});
}

// What this family may use. Hiding a button protects nothing: the database has the same rule.
// `features` is what it may see, `adds` what it may still add to: after a plan has
// expired the first stays and the second does not.
const ALL_FEATURES=['story','places','video','voice','film'];
const features=new Set(), adds=new Set();
function setPlan(see,add){
  // a database without plans: everything for the first family, nothing for the others
  if(!Array.isArray(see)) see=add=TREE_ID===HOME_TREE?ALL_FEATURES:[];
  features.clear(); see.forEach(f=>features.add(f));
  adds.clear(); (add||[]).forEach(f=>adds.add(f));
}
setPlan();
const can=feature=>!feature||features.has(feature);
function applyFeatures(){
  document.querySelectorAll('[data-feature]').forEach(e=>{ e.hidden=!can(e.dataset.feature); });
  sections.forEach(s=>{ if(!can(s.feature)) closeSection(s.id); });
}

const findSection=id=>sections.find(s=>s.id===id);
const menuSections=menu=>sections.filter(s=>s.menu===menu&&can(s.feature));
const sectionUnder=()=>sections.find(s=>!s.overlay&&s.isOpen());             // the one under an overlay
const sectionOpen=()=>(sections.find(s=>s.overlay&&s.isOpen())||sectionUnder())?.id??null;

function showSection(id){
  const s=findSection(id); if(!s||!can(s.feature)) return;
  hideQuickbar(); closeSearch();
  // from one page of the shared window to another, the back button returns to the first
  if(!s.overlay) closeSections({except:id,keepLink:o=>o.shared&&s.shared});
  if(location.hash!=='#'+id) location.hash=id;
  if(s.shared) openShared(s); else s.open();
  markTab();
}
function closeSection(id,keepLink=false){
  const s=findSection(id); if(!s?.isOpen()) return;
  s.close();
  if(s.shared){ page=null; $id('extra').classList.remove('open'); }
  markTab(); askMe();
  if(!keepLink&&location.hash==='#'+id) setLink(sectionOpen());                  // back to the page underneath
}
// overlays first, so that each one hands the link back to the page below it
function closeSections({except=null,keepLink=()=>false}={}){
  [...sections].sort((a,b)=>b.overlay-a.overlay).forEach(s=>{ if(s.id!==except) closeSection(s.id,keepLink(s)); });
}
const setLink=id=>history.replaceState(null,'',location.pathname+location.search+(id?'#'+id:''));

// The address decides what is open: a direct link, and the browser's back and forward
function followLink(){
  const id=location.hash.slice(1), s=findSection(id), allowed=s&&can(s.feature);
  if(s&&!allowed) setLink(null);                                                 // not for this family: the tree
  if(!(allowed&&s.overlay)) closeSections({except:allowed?id:null});
  if(allowed&&!s.isOpen()) showSection(id);
}
window.addEventListener('hashchange',()=>{ if(!document.body.classList.contains('locked')) followLink(); });

// ── The shared window ───────────────────────────────────────────
function openShared(s){
  const win=$id('extra'), box=$id('extra-body');
  page=s.id; win.classList.add('open'); win.setAttribute('aria-label',s.title);
  box.classList.remove('wide-page');
  s.open(box); win.scrollTop=0; $id('extra-close').focus({preventScroll:true});
}
const openPage=id=>showSection(id);
const closePage=()=>closeSection(page);
function goFromPage(i){ closePage(); if(lineSet&&!lineSet.has(i)) showLine(null); goToPerson(i); }
function pageTile(i,small,fn){
  const p=data.persons[i], b=bk('button','tile'+lit(i),avatar(p),bk('span','',bk('b','',p.name),small&&bk('small','',small))); b.type='button'; b.onclick=fn||(()=>goFromPage(i)); return b;
}
// the tree was drawn again: so are the sections that show it
const redrawSections=()=>sections.forEach(s=>{ if(!s.isOpen()) return; if(s.shared) s.draw($id('extra-body')); else s.draw(); });
