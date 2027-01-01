// ════════════════════════════════════════════════════════════════
//  PAN / ZOOM
// ════════════════════════════════════════════════════════════════
const FAR=.38;                                // below this only names are shown
function applyT(){
  inner.style.transform=`translate(${panX}px,${panY}px) scale(${scale})`;
  wrap.classList.toggle('far',scale<FAR);
  placeAges();
}

// ── Century guides ──────────────────────────────────────────────
// Cards are laid out by generation, not by date, so a century line is a guide:
// it goes in the gap between cards that leaves the fewest people with a known
// birth year on the wrong side. Recomputed on every render and drag.
let ages=[];
function computeAges(){
  const all=Object.keys(pos).map(i=>({top:pos[i].y,bottom:pos[i].y+hOf(i),year:yearOf(data.persons[i].birth)}));
  const dated=all.filter(p=>p.year);
  ages=[];
  document.getElementById('ages').replaceChildren(); document.getElementById('age-tags').replaceChildren();
  if(dated.length<2) return;
  const years=dated.map(p=>p.year), first=Math.ceil((Math.min(...years)+1)/100)*100, last=Math.max(...years);
  const edges=[...new Set(all.flatMap(p=>[p.top,p.bottom]))].sort((a,b)=>a-b);
  const spots=edges.slice(1).map((b,i)=>{
    const y=(edges[i]+b)/2;
    return {y, room:b-edges[i], cuts:all.filter(p=>p.top<y&&p.bottom>y).length};
  });
  let above=-Infinity;
  for(let c=first;c<=last;c+=100){
    let best=null;
    spots.forEach(s=>{
      if(s.y<=above) return;
      const wrong=dated.filter(p=>(p.year<c)!==((p.top+p.bottom)/2<s.y)).length;
      const cost=wrong*10+s.cuts*3-Math.min(s.room,90)/100;
      if(!best||cost<best.cost) best={cost,y:s.y};
    });
    if(!best) break;
    ages.push({year:c,y:best.y}); above=best.y;
  }
  const box=document.getElementById('ages'), tags=document.getElementById('age-tags');
  ages.forEach((a,i)=>{
    if(i%2===0){ a.band=document.createElement('div'); a.band.className='age shade'; box.appendChild(a.band); }
    a.line=document.createElement('div'); a.line.className='age-line';
    box.appendChild(a.line);
    a.tag=document.createElement('div'); a.tag.className='age-tag'; a.tag.textContent=a.year; tags.appendChild(a.tag);
  });
}
function placeAges(){
  const at=y=>panY+y*scale;
  ages.forEach((a,i)=>{
    a.line.style.top=a.tag.style.top=at(a.y)+'px';
    if(a.band){
      const from=Math.max(-10,at(a.y)), to=ages[i+1]?at(ages[i+1].y):wrap.clientHeight+10;
      a.band.style.top=from+'px'; a.band.style.height=Math.max(0,Math.min(to,wrap.clientHeight+10)-from)+'px';
    }
  });
}
// the last ten years' births: aim at the middle one, not at one far edge
function showNewest(){
  if(!data) return;
  const dated=Object.keys(pos).map(i=>({id:i,year:yearOf(data.persons[i].birth)})).filter(p=>p.year);
  if(!dated.length){ zoomFit(); return; }
  const newest=Math.max(...dated.map(p=>p.year)), recent=dated.filter(p=>p.year>newest-10).sort((a,b)=>pos[a.id].x-pos[b.id].x);
  const q=pos[recent[recent.length>>1].id];
  hideQuickbar(); scale=.55;
  panX=wrap.clientWidth/2-q.x*scale; panY=wrap.clientHeight*.62-q.y*scale; applyT();
}
// ── Moving around ──────────────────────────────────────────────
// One finger or the mouse moves the tree, also when it starts on a person. Two
// fingers zoom where they are. A person is moved only after being held down.
const MAX_SCALE=2.5, HOLD_MS=450;
function treeBox(){
  const ids=Object.keys(pos); if(!ids.length) return null;
  const xs=ids.map(i=>pos[i].x);
  return {x0:Math.min(...xs)-CW/2,x1:Math.max(...xs)+CW/2,y0:Math.min(...ids.map(i=>pos[i].y)),y1:Math.max(...ids.map(bottomOf))};
}
// the free part of the screen (on phones the switch at the top covers some of it)
function viewArea(){ const top=phone.matches?70:10; return {x:12,y:top,w:wrap.clientWidth-24,h:wrap.clientHeight-top-74}; }
let box=null;                                   // refreshed at every render
function fitScale(){ const v=viewArea(); return box?Math.min(v.w/(box.x1-box.x0),v.h/(box.y1-box.y0),1):.2; }
const minScale=()=>fitScale()*.85;
// the middle of the screen never leaves the tree, so it cannot get lost
function clampPan(){
  if(!box) return;
  const cx=wrap.clientWidth/2, cy=wrap.clientHeight/2;
  panX=Math.max(cx-box.x1*scale,Math.min(cx-box.x0*scale,panX));
  panY=Math.max(cy-box.y1*scale,Math.min(cy-box.y0*scale,panY));
}
function zoomAt(x,y,factor){
  const ns=Math.max(minScale(),Math.min(MAX_SCALE,scale*factor));
  panX=x-(x-panX)*(ns/scale); panY=y-(y-panY)*(ns/scale); scale=ns;
}
let moveAnim=0;
const calm=matchMedia('(prefers-reduced-motion:reduce)');
function stopMove(){ cancelAnimationFrame(moveAnim); moveAnim=0; }
function glideTo(s,x,y){                        // short animated move to a view
  stopMove(); hideQuickbar();
  const a=[scale,panX,panY], t0=performance.now(), cx=wrap.clientWidth/2, cy=wrap.clientHeight/2;
  if(calm.matches){ scale=s; panX=x; panY=y; applyT(); return; }
  // follow the point in the middle, so the zoom feels straight
  const ax=(cx-a[1])/a[0], ay=(cy-a[2])/a[0], bx=(cx-x)/s, by=(cy-y)/s;
  const step=t=>{
    const p=Math.min(1,Math.max(0,(t-t0)/260)), e=1-(1-p)**3;
    scale=a[0]*(s/a[0])**e; panX=cx-(ax+(bx-ax)*e)*scale; panY=cy-(ay+(by-ay)*e)*scale;
    if(p===1){ scale=s; panX=x; panY=y; moveAnim=0; } else moveAnim=requestAnimationFrame(step);
    applyT();
  };
  moveAnim=requestAnimationFrame(step);
}
function zoomBy(factor,x=wrap.clientWidth/2,y=wrap.clientHeight/2){
  const old=[scale,panX,panY]; zoomAt(x,y,factor); clampPan();
  const to=[scale,panX,panY]; [scale,panX,panY]=old; glideTo(...to);
}
const ptrs=new Map();                           // fingers (or the mouse) on the tree
let trail=[], hold=0, lastTap=null, pinched=false;
const local=e=>{ const r=wrap.getBoundingClientRect(); return {x:e.clientX-r.left,y:e.clientY-r.top}; };
wrap.addEventListener('pointerdown',e=>{
  if(e.target.closest('button,.line-bar')||(e.pointerType==='mouse'&&e.button!==0)) return;
  stopMove(); clearTimeout(hold);
  if(!ptrs.size){ moved=false; pinched=false; }
  const p=local(e); ptrs.set(e.pointerId,{...p,sx:p.x,sy:p.y}); trail=[{...p,t:e.timeStamp}];
  if(ptrs.size>1){ moved=pinched=true; if(dragPid) dropCard(); hideQuickbar(); return; }
  const node=e.target.closest('.node');
  if(node) hold=setTimeout(()=>{ if(!moved&&ptrs.size===1) liftCard(node,p); },HOLD_MS);
});
window.addEventListener('pointermove',e=>{
  const p=ptrs.get(e.pointerId); if(!p) return;
  const q=local(e), dx=q.x-p.x, dy=q.y-p.y;
  if(!moved){
    if(Math.hypot(q.x-p.sx,q.y-p.sy)<(e.pointerType==='mouse'?4:9)) return;
    moved=true; clearTimeout(hold); hideQuickbar(); wrap.classList.add('pan');
    try{ wrap.setPointerCapture(e.pointerId); }catch(_){}
  }
  if(ptrs.size===2){
    const o=[...ptrs.entries()].find(([id])=>id!==e.pointerId)[1];
    const d0=Math.hypot(p.x-o.x,p.y-o.y), d1=Math.hypot(q.x-o.x,q.y-o.y);
    panX+=dx/2; panY+=dy/2;
    if(d0>10&&d1>10) zoomAt((q.x+o.x)/2,(q.y+o.y)/2,d1/d0);
    p.x=q.x; p.y=q.y; clampPan(); applyT(); return;
  }
  p.x=q.x; p.y=q.y;
  if(ptrs.size>2) return;
  if(dragPid){ moveCard(dx,dy); return; }
  trail.push({...q,t:e.timeStamp}); if(trail.length>8) trail.shift();
  panX+=dx; panY+=dy; clampPan(); applyT();
});
function endPointer(e){
  if(!ptrs.delete(e.pointerId)) return;
  clearTimeout(hold);
  if(ptrs.size){ trail=[]; return; }
  wrap.classList.remove('pan');
  if(dragPid){ dropCard(); return; }
  if(e.type==='pointercancel') return;
  if(!moved){                                   // two quick taps on the background zoom in
    const q=local(e), again=lastTap&&e.timeStamp-lastTap.t<320&&Math.hypot(q.x-lastTap.x,q.y-lastTap.y)<30;
    lastTap=again||e.target.closest?.('.node')?null:{...q,t:e.timeStamp};
    if(again) zoomBy(1.8,q.x,q.y);
    return;
  }
  // let go while moving: the tree glides on and slows down
  const last=trail.at(-1), from=trail.find(t=>last.t-t.t<90);
  if(pinched||calm.matches||!from||from===last||e.timeStamp-last.t>60) return;
  let vx=(last.x-from.x)/(last.t-from.t), vy=(last.y-from.y)/(last.t-from.t), t0=performance.now();
  if(Math.hypot(vx,vy)<.15) return;
  const step=t=>{
    const dt=Math.min(40,Math.max(0,t-t0)); t0=t;
    panX+=vx*dt; panY+=vy*dt; const f=Math.exp(-dt/260); vx*=f; vy*=f;
    clampPan(); applyT();
    moveAnim=Math.hypot(vx,vy)>.02?requestAnimationFrame(step):0;
  };
  moveAnim=requestAnimationFrame(step);
}
window.addEventListener('pointerup',endPointer);
window.addEventListener('pointercancel',endPointer);
wrap.addEventListener('contextmenu',e=>{ if(ptrs.size) e.preventDefault(); });
// Two fingers on a trackpad move, pinching zooms; a mouse wheel zooms.
let wheelMouse=false, wheelLast=0;
wrap.addEventListener('wheel',e=>{
  e.preventDefault(); stopMove(); hideQuickbar();
  if(e.timeStamp-wheelLast>250) wheelMouse=e.deltaMode===1||(!e.deltaX&&Math.abs(e.wheelDeltaY)>=120&&e.wheelDeltaY%120===0);
  wheelLast=e.timeStamp;
  const q=local(e);
  if(e.ctrlKey||e.metaKey) zoomAt(q.x,q.y,Math.exp(-Math.max(-60,Math.min(60,e.deltaY))*.01));
  else if(wheelMouse&&!e.shiftKey) zoomAt(q.x,q.y,e.deltaY>0?1/1.18:1.18);
  else { panX-=e.deltaX; panY-=e.deltaY; }
  clampPan(); applyT();
},{passive:false});
// Safari on a Mac reports trackpad pinches in its own way
let gScale=1;
wrap.addEventListener('gesturestart',e=>{ e.preventDefault(); gScale=1; });
wrap.addEventListener('gesturechange',e=>{
  e.preventDefault(); if(ptrs.size) return;     // fingers on a screen are handled above
  const q=local(e); zoomAt(q.x,q.y,e.scale/gScale); gScale=e.scale; clampPan(); applyT();
});
// + − 0 and the arrows, when nothing else is open
document.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||famOn||!data||e.target.closest?.('input,textarea,select,[role=dialog]')) return;
  if(document.querySelector('.overlay.open,.stats.open,.video.open,.pick.open,.sheet.open,body.locked')) return;
  const by={ArrowLeft:[90,0],ArrowRight:[-90,0],ArrowUp:[0,90],ArrowDown:[0,-90]}[e.key];
  if(by){ e.preventDefault(); stopMove(); hideQuickbar(); panX+=by[0]; panY+=by[1]; clampPan(); applyT(); }
  else if(e.key==='+'||e.key==='=') zoomBy(1.6);
  else if(e.key==='-') zoomBy(1/1.6);
  else if(e.key==='0') zoomFit(true);
});

function zoomFit(smooth){
  box=treeBox(); if(!box) return;
  const v=viewArea(), s=fitScale();
  const x=v.x+(v.w-(box.x1-box.x0)*s)/2-box.x0*s, y=v.y+(v.h-(box.y1-box.y0)*s)/2-box.y0*s;
  if(smooth===true) glideTo(s,x,y); else { stopMove(); scale=s; panX=x; panY=y; applyT(); }
}

