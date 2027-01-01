function redrawLines(){
  svg.innerHTML='';
  drawConnections();
  document.querySelectorAll('.diamond').forEach(d=>d.remove());
  drawDiamonds();
}

// ── Curved connections ───────────────────────────────────────────
function path(d,color,dashed,w=1.6,fade=1){
  const e=document.createElementNS('http://www.w3.org/2000/svg','path');
  e.setAttribute('d',d);e.setAttribute('stroke',color);e.setAttribute('stroke-width',w);
  e.setAttribute('fill','none');if(dashed)e.setAttribute('stroke-dasharray','6,5');
  if(fade<1)e.setAttribute('opacity',fade);
  else if(lineSet)e.setAttribute('vector-effect','non-scaling-stroke'); // stays visible when zoomed out
  svg.appendChild(e);
}
function sCurve(x1,y1,x2,y2,color='#5a4c30',dashed=false,w=1.7,fade=1){
  const m=(y1+y2)/2;
  path(`M${x1},${y1} C${x1},${m} ${x2},${m} ${x2},${y2}`,color,dashed,w,fade);
}

// ── La mia linea ────────────────────────────────────────────────
// One person plus every recorded ancestor, on all sides of the family.
let linePid=null, lineSet=null;
function ancestorsOf(pid){
  const depth=new Map([[pid,0]]), queue=[pid];
  for(const c of queue) data.unions.filter(u=>u.children.includes(c)).forEach(u=>u.partners.forEach(p=>{
    if(data.persons[p]&&!depth.has(p)){ depth.set(p,depth.get(c)+1); queue.push(p); }
  }));
  return depth;
}
// a child's line belongs to the highlighted path when the child is on it
function lineStyle(child,w){ return !lineSet?[w,1]:lineSet.has(child)?[w*2,1]:[w,.15]; }
function refreshLine(){           // data may have changed since the last draw
  if(linePid&&!data.persons[linePid]) linePid=null;
  const depth=linePid?ancestorsOf(linePid):null;
  lineSet=depth?new Set(depth.keys()):null;
  document.getElementById('line-bar').classList.toggle('show',!!depth);
  if(!depth) return;
  const n=depth.size-1, gens=Math.max(...depth.values())+1, name=document.createElement('b');
  name.textContent=data.persons[linePid].name;
  document.getElementById('line-text').replaceChildren(name,n?` · ${plural(n,'antenato','antenati')} in ${gens} generazioni`:' · nessun antenato inserito finora');
}
function showLine(pid){
  const from=linePid;
  hideQuickbar(); linePid=pid; render();
  if(!pid){ if(from&&pos[from]) centreOn(from); return; }
  const on=[...lineSet].filter(i=>pos[i]);
  if(on.length>1) fitCards(on);
}
function centreOn(pid){
  scale=Math.max(scale,.6);
  panX=wrap.clientWidth/2-pos[pid].x*scale; panY=wrap.clientHeight/2-pos[pid].y*scale; applyT();
}
function fitCards(ids){
  const xs=ids.map(i=>pos[i].x), top=Math.min(...ids.map(i=>pos[i].y)), bottom=Math.max(...ids.map(bottomOf));
  const minX=Math.min(...xs)-CW/2, maxX=Math.max(...xs)+CW/2, ww=wrap.clientWidth, hh=wrap.clientHeight, head=innerWidth<=640?130:80, foot=70;
  scale=Math.min((ww-90)/(maxX-minX),(hh-head-foot)/(bottom-top),1);
  panX=70+(ww-90-(maxX-minX)*scale)/2-minX*scale; panY=head+(hh-head-foot-(bottom-top)*scale)/2-top*scale;
  applyT();
}

function drawConnections(){
  data.unions.forEach(u=>{
    const parts=u.partners.filter(p=>pos[p]);
    if(!parts.length)return;
    // origin point: midpoint of partners at bottom of card
    let ox, oy;
    if(parts.length>=2){
      ox=(pos[parts[0]].x+pos[parts[1]].x)/2; oy=coupleMidY(parts[0],parts[1]);
      // marriage curve connecting the two partners (subtle)
    } else {
      ox=pos[parts[0]].x; oy=bottomOf(parts[0]);
    }
    // child connections (skip married-in children — they get a dashed arc)
    u.children.forEach(ch=>{
      if(!pos[ch])return;
      if(data.persons[ch] && data.persons[ch].bridge) return;
      const c=pos[ch];
      const [w,fade]=lineStyle(ch,1.7);
      sCurve(ox, oy, c.x, c.y, fade===1&&lineSet?'#8b6914':'#5a4c30', false, w, fade);
    });
  });

  // Dashed "origin family" arcs for bridge people (married-in)
  Object.keys(data.persons).forEach(pid=>{
    const p=data.persons[pid];
    if(!p.bridge||!pos[pid])return;
    const birthU=unionAsChild(pid);
    if(!birthU)return;
    const parts=birthU.partners.filter(x=>pos[x]);
    if(!parts.length)return;
    let ox,oy;
    if(parts.length>=2){ox=(pos[parts[0]].x+pos[parts[1]].x)/2;oy=coupleMidY(parts[0],parts[1]);}
    else{ox=pos[parts[0]].x;oy=bottomOf(parts[0]);}
    const c=pos[pid];
    const [w,fade]=lineStyle(pid,1.5);
    sCurve(ox,oy,c.x,c.y,'#8a6a28',true,w,fade);
  });
}

