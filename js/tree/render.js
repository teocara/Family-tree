// ════════════════════════════════════════════════════════════════
//  RENDER
// ════════════════════════════════════════════════════════════════
// Privacy: the page is public, so anyone who may still be living is shown with
// the year of birth only. Runs on every draw, so it covers loading, importing,
// adding and editing, and an exact date never reaches a save.
const MONTHS_RE=/gen|feb|mar|apr|mag|giu|lug|ago|set|ott|nov|dic|jan|may|jun|jul|aug|sep|oct|dec/i;
function birthYearOnly(birth){
  const s=String(birth||''), full=s.match(/\b\d{4}\b/);
  let year=full&&full[0];
  if(!year){                      // 20/06/90
    const short=s.match(/\b\d{1,2}\s*[.\/-]\s*\d{1,2}\s*[.\/-]\s*(\d{2})\b/);
    if(!short) return birth;
    const now=new Date().getFullYear(); year=2000+ +short[1]; if(year>now) year-=100;
  }
  const rest=s.replace(String(year),'');
  if(!/\d/.test(rest)&&!MONTHS_RE.test(rest)) return birth;   // "circa 1955" stays
  return String(year);
}
function hideExactBirths(){
  const oldest=new Date().getFullYear()-110;
  Object.values(data.persons).forEach(p=>{
    if(!p.birth||p.death) return;
    const y=birthYearOnly(p.birth), n=yearOf(y);
    if(y!==p.birth&&n>=oldest) p.birth=y;
  });
}
function render(){
  hideExactBirths();
  computeLayout();
  refreshLine();
  [...inner.children].forEach(el=>{if(el.id!=='svg')el.remove();});
  svg.innerHTML='';

  const xs=Object.values(pos).map(p=>p.x), ys=Object.values(pos).map(p=>p.y);
  // never zero or negative, or the browser draws no lines at all when the whole
  // tree sits left of (or above) the origin
  svg.setAttribute('width',Math.max(400,Math.max(...xs)+400));
  svg.setAttribute('height',Math.max(400,Math.max(...ys)+400));

  // Cards go in FIRST so their real heights can be measured; the SVG stays the
  // first child of #inner, so lines still paint underneath the cards.
  findLiving();
  Object.keys(data.persons).forEach(pid=>{
    if(pos[pid]) placeCard(pid);
  });
  measureCards();

  // lines + partner diamonds, using the measured heights
  drawConnections();
  drawDiamonds();
  box=treeBox(); computeAges(); placeAges();
  if(statsOpen()) renderStats();
  if(famOn) renderFam();
  if(bondOpen()) openBond();
  if(page) PAGES[page].draw();
}

// ── Card heights ────────────────────────────────────────────────
// Cards grow with their content (a wrapped long name, dates, a note, a photo),
// so a single fixed height can't describe them: measured heights in the live
// tree run from ~59px to ~150px. We measure once per render and reuse the
// numbers for every bit of connector/diamond geometry, so lines meet the cards
// where they actually end instead of at a hardcoded guess.
let cardH={};
function measureCards(){
  cardH={};
  wrap.classList.remove('far');                 // always measured at full detail
  inner.querySelectorAll('.node').forEach(node=>{
    const card=node.querySelector('.card');
    if(card) cardH[node.dataset.pid]=card.offsetHeight; // offsetHeight ignores the zoom transform
  });
  inner.querySelectorAll('.node').forEach(node=>{
    const H=cardH[node.dataset.pid], card=node.querySelector('.card');
    card.style.setProperty('--h',H+'px'); card.style.setProperty('--far',farSize(data.persons[node.dataset.pid].name,H)+'px');
  });
  wrap.classList.toggle('far',scale<FAR);
}
// the largest letters that let a name fit its card, a few words per line
function farSize(name,H){
  const ws=name.split(/\s+/).map(w=>w.length);
  for(let f=52;f>18;f-=2){
    const room=(CW-14)/(f*.5); let lines=1, used=0;
    ws.forEach(w=>{ if(used&&used+1+w>room){ lines++; used=w; } else used+=(used?1:0)+w; });
    if(Math.max(...ws)<=room&&lines*f*.95<=H-4) return f;
  }
  return 18;
}
function hOf(pid){ return cardH[pid] || CH; }          // CH is the fallback before the first measure
function bottomOf(pid){ return pos[pid].y + hOf(pid); } // where a single parent's line starts
// A couple's line/diamond hangs midway between the two cards' centres. Partners
// are normally side by side on one row, but any of them can be dragged
// anywhere, so averaging the centres (rather than anchoring to one partner)
// keeps the point sensible whether they are aligned or pulled apart.
function centreY(pid){ return pos[pid].y + hOf(pid)/2; }
function coupleMidY(a,b){ return (centreY(a)+centreY(b))/2; }

function drawDiamonds(){
  data.unions.forEach(u=>{
    if(u.partners.length>=2 && u.partners.every(p=>pos[p])){
      const [a,b]=u.partners;
      if(Math.abs(pos[a].y-pos[b].y)<2){
        const dm=document.createElement('div');dm.className='diamond';
        dm.style.cssText=`left:${(pos[a].x+pos[b].x)/2-6}px;top:${coupleMidY(a,b)-6}px;`;
        inner.appendChild(dm);
      }
    }
  });
}

// Who is shown as living: what the family says, or else no death and born in the last
// 95 years. Without a year, only generations where people were born from 1945 on:
// for their parents' generation it would be a guess.
let living=new Set();
function findLiving(){
  const all=Object.values(data.persons), since=new Date().getFullYear()-95;
  const top=Math.min(...all.filter(p=>yearOf(p.birth)>=1945&&pos[p.id]).map(p=>pos[p.id].y));
  living=new Set(all.filter(p=>!p.death&&p.alive!==false&&(p.alive||(yearOf(p.birth)?yearOf(p.birth)>=since:pos[p.id]?.y>=top-20))).map(p=>p.id));
}
function placeCard(pid){
  const p=data.persons[pid], pt=pos[pid];
  const node=document.createElement('div');
  node.className='node';
  node.style.cssText=`left:${pt.x-CW/2}px;top:${pt.y}px;`;
  node.dataset.pid=pid;

  const card=document.createElement('div');
  card.className='card'+(living.has(pid)?' alive':'')+(p.bridge?' bridge':'')+(p.unknown?' unknown':'')+(pid===selId?' sel':'')+(pt.manual?' moved':'')
    +(lineSet?(lineSet.has(pid)?' on-line':' off-line'):'');
  card.onclick=e=>{e.stopPropagation(); if(!moved) selectPerson(pid, node);};

  if(p.bridge){const ft=document.createElement('div');ft.className='ftag';ft.textContent='↑ '+p.bridge;card.appendChild(ft);}
  if(p.photo){
    const row=document.createElement('div');row.className='cname-row';
    const ph=document.createElement('img');ph.className='cphoto';ph.src=p.photo;ph.alt='';
    const nm=document.createElement('div');nm.className='cname';nm.textContent=p.name;
    row.appendChild(ph);row.appendChild(nm);card.appendChild(row);
  } else {
    const nm=document.createElement('div');nm.className='cname';nm.textContent=p.name;card.appendChild(nm);
  }
  if(p.birth||p.death){const dt=document.createElement('div');dt.className='cdates';dt.textContent=[p.birth,p.death?'† '+p.death:''].filter(Boolean).join(' · ');card.appendChild(dt);}
  if(p.note){const nt=document.createElement('div');nt.className='cnote';nt.textContent=p.note;card.appendChild(nt);}

  node.appendChild(card);inner.appendChild(node);
}

// ════════════════════════════════════════════════════════════════
//  DRAG & DROP
// ════════════════════════════════════════════════════════════════
// A person is lifted by holding them down (see "Moving around"), so that moving
// around the tree never rearranges it by accident.
let dragPid=null, dragNode=null, dragMoved=false;
function liftCard(node){
  dragPid=node.dataset.pid; dragNode=node; dragMoved=false; hideQuickbar();
  node.style.zIndex=3; node.querySelector('.card').classList.add('lifted');
  navigator.vibrate?.(15);
}
function moveCard(dx,dy){
  const p=pos[dragPid]; p.x+=dx/scale; p.y+=dy/scale; dragMoved=true;
  dragNode.style.left=(p.x-CW/2)+'px'; dragNode.style.top=p.y+'px';
  redrawLines();
}
function dropCard(){
  const pid=dragPid; dragNode.querySelector('.card').classList.remove('lifted'); dragNode.style.zIndex='';
  dragPid=null; dragNode=null;
  if(!dragMoved) return;
  const p=data.persons[pid];
  p.mx=Math.round(pos[pid].x); p.my=Math.round(pos[pid].y); pos[pid].manual=true;
  markDirty(); render(); applyT();
}

// Redraw only the SVG lines (used during drag for performance).
// Card heights can't change mid-drag, so the cached measurements are reused —
// no re-measuring, which would force a layout on every pointermove.
