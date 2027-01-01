// ════════════════════════════════════════════════════════════════
//  AUTO-LAYOUT
//  1. Assign a generation (depth) to every person via the unions graph
//  2. Order people left→right within each generation, keeping couples
//     and siblings together; place children under their parents.
// ════════════════════════════════════════════════════════════════
function computeLayout(){
  pos={};
  const persons=data.persons;
  const allIds=Object.keys(persons);

  // ---- 1. Classify unions & people ----
  // birthUnion: the union where a person is a child
  const birthUnion={};
  data.unions.forEach(u=>u.children.forEach(c=>{ birthUnion[c]=u; }));

  // For each union, the "anchor" partner is the one who belongs to this
  // family line by blood; the other is "married-in". We treat partner[0]
  // as the anchor (bloodline) and partner[1] as married-in by convention,
  // EXCEPT when partner[1] is the one with a birthUnion and partner[0] isn't.
  function anchorIndex(u){
    const [a,b]=u.partners;
    const aBlood=!!birthUnion[a], bBlood=!!birthUnion[b];
    // Prefer the partner who is a child within THIS tree as anchor only
    // when the other isn't; default to index 0.
    if(b && !aBlood && bBlood) return 1;
    return 0;
  }

  // ownChildUnion(pid): the union (if any) where pid is a partner AND that
  // union has children or is the family this person heads. A person is the
  // "head" of a union if they're the anchor partner.
  function headedUnion(pid){
    return data.unions.find(u=>{
      const ai=anchorIndex(u);
      return u.partners[ai]===pid;
    }) || null;
  }

  // ---- 2. Assign generations (depth) ----
  // STRICT RULE: the oldest generation is at the top (depth 0); every child
  // sits exactly ONE row below their parents; spouses share the same row.
  // A person's depth is driven by their BLOODLINE position — a married-in
  // spouse is pulled DOWN to their partner's generation and can never float
  // to the top. We relax depths iteratively until stable so the result does
  // not depend on the declaration order of unions/persons.
  const depth={};
  // Seed: people who are not a child of any union (true ancestors) start at 0.
  const roots=allIds.filter(id=>!birthUnion[id]);
  allIds.forEach(id=>{ depth[id] = birthUnion[id] ? null : 0; });

  let changed=true, guard=0;
  while(changed && guard++<10000){
    changed=false;
    data.unions.forEach(u=>{
      const known = u.partners.map(p=>depth[p]).filter(d=>d!=null);
      // Partners share the deepest known generation among the couple.
      if(known.length){
        const coupleD=Math.max(...known);
        u.partners.forEach(p=>{
          if(depth[p]==null || depth[p]<coupleD){ depth[p]=coupleD; changed=true; }
        });
        // Children sit exactly one row below the couple.
        u.children.forEach(ch=>{
          if(depth[ch]==null || depth[ch]<coupleD+1){ depth[ch]=coupleD+1; changed=true; }
        });
      }
    });
  }
  // Anyone still unresolved (isolated / married-in with no in-tree partner) → 0.
  allIds.forEach(id=>{ if(depth[id]==null) depth[id]=0; });

  // ---- 3. Tidy-tree x-placement (bottom-up, collision-free) ----
  // We lay out "family blocks". A block is led by an anchor person; it
  // contains the couple (anchor + married-in spouse) and, below, the blocks
  // of their children laid side by side. Returns the subtree's x-extent.
  let nextFreeX=0;           // running left edge for leaf placement
  const placed={};
  const SIB_GAP=GAP;         // gap between sibling subtrees
  const FAM_GAP=GAP*2.2;     // gap between top-level families

  function setPos(pid,cx,d){
    if(!persons[pid]) return;
    // Vertical row is ALWAYS the person's true generation (global depth),
    // so the eldest stay on top and each generation is exactly one row below,
    // regardless of how the layout recursion descends.
    const gen = depth[pid]!=null ? depth[pid] : d;
    pos[pid]={x:cx,y:gen*ROW,depth:gen};
    placed[pid]=true;
  }

  // A person is "married-in elsewhere" if they are a child in birthUnion
  // but also appear as the married-in spouse (non-anchor) of another union.
  // Such people are laid out beside their spouse, NOT under their birth family.
  function marriedInElsewhere(pid){
    const bu=birthUnion[pid];
    if(!bu) return false;
    return data.unions.some(u=>{
      if(u===bu) return false;
      const ai=anchorIndex(u);
      return u.partners[1-ai]===pid; // pid is the married-in spouse here
    });
  }

  // descendantCount(pid): total number of people in pid's subtree (children,
  // grandchildren, …). Memoized. Used to decide layout order: the busiest
  // branches sit on the OUTER edges so they don't crowd the center.
  const descCache={};
  function descendantCount(pid, guardSet){
    if(descCache[pid]!==undefined) return descCache[pid];
    guardSet = guardSet || new Set();
    if(guardSet.has(pid)) return 0;
    guardSet.add(pid);
    let total=0;
    headedUnionAll(pid).forEach(u=>{
      u.children.forEach(ch=>{
        if(!persons[ch]||marriedInElsewhere(ch)) return;
        total += 1 + descendantCount(ch, guardSet);
      });
    });
    descCache[pid]=total;
    return total;
  }
  function headedUnionAll(pid){
    return data.unions.filter(u=>{
      const ai=anchorIndex(u);
      return u.partners[ai]===pid;
    });
  }

  // arrangeOutermost(list): reorder so the highest-weight items are on the
  // far left/right ends and the lowest in the middle. Weight = descendants.
  // e.g. weights [5,1,3,2,4] → [4,2,1,3,5] (big · small middle · big).
  function arrangeOutermost(list){
    const sorted=[...list].sort((a,b)=>descendantCount(a)-descendantCount(b)); // ascending
    const leftHalf=[], rightHalf=[];
    // Deal largest→smallest, alternating to the two outer ends working inward.
    for(let i=sorted.length-1, side=0; i>=0; i--, side^=1){
      if(side===0) leftHalf.push(sorted[i]);   // grows the left edge inward
      else         rightHalf.push(sorted[i]);  // grows the right edge inward
    }
    return [...leftHalf, ...rightHalf.reverse()];
  }

  // returns {left,right,center}
  function layoutBlock(anchorPid, d){
    if(placed[anchorPid] && pos[anchorPid]) {
      return {left:pos[anchorPid].x,right:pos[anchorPid].x,center:pos[anchorPid].x};
    }
    const u=headedUnion(anchorPid);
    const spouse = u ? u.partners[1-anchorIndex(u)] : null;
    const hasSpouse = spouse && persons[spouse];
    const coupleW = hasSpouse ? (CW+GAP+CW) : CW;

    // children of this union — but skip those who married into another family
    // (they get drawn beside their spouse instead). Keep natural declared
    // order so siblings read left→right as entered.
    const kids = u
      ? u.children.filter(c=>persons[c] && !marriedInElsewhere(c))
      : [];

    if(kids.length===0){
      const left=nextFreeX;
      const center=left+coupleW/2;
      if(hasSpouse){
        setPos(anchorPid, center-(GAP/2)-CW/2, d);
        setPos(spouse,    center+(GAP/2)+CW/2, d);
      } else {
        setPos(anchorPid, center, d);
      }
      nextFreeX = left+coupleW+SIB_GAP;
      return {left,right:left+coupleW,center};
    }

    let cl=Infinity, cr=-Infinity;
    const kidCenters=[];
    kids.forEach(k=>{
      const r=layoutBlock(k,d+1);
      kidCenters.push(r.center);
      cl=Math.min(cl,r.left); cr=Math.max(cr,r.right);
    });
    const center=(kidCenters[0]+kidCenters[kidCenters.length-1])/2;
    if(hasSpouse){
      setPos(anchorPid, center-(GAP/2)-CW/2, d);
      setPos(spouse,    center+(GAP/2)+CW/2, d);
    } else {
      setPos(anchorPid, center, d);
    }
    const left=Math.min(cl, center-coupleW/2);
    const right=Math.max(cr, center+coupleW/2);
    nextFreeX=Math.max(nextFreeX, right+SIB_GAP);
    return {left,right,center};
  }

  // ---- 4. Order & lay out top-level family blocks ----
  // Top anchors = root bloodline people who head a union (or standalone roots).
  // Keep declared order in data.unions for determinism.
  const topAnchors=[];
  const seen=new Set();
  data.unions.forEach(u=>{
    const ai=anchorIndex(u);
    const a=u.partners[ai];
    if(a && depth[a]===0 && !birthUnion[a] && !seen.has(a)){ topAnchors.push(a); seen.add(a); }
  });
  // A person is a "spouse somewhere" if they appear as the non-anchor partner
  // in any union. Such people are placed BESIDE their partner by that partner's
  // block — they must NOT be added as standalone roots, or they'd be torn away
  // from their couple (a wife was being separated from her husband).
  function isSpouseSomewhere(pid){
    return data.unions.some(u=>{
      const ai=anchorIndex(u);
      return u.partners[1-ai]===pid;
    });
  }
  // standalone roots (no union, not a spouse) at depth 0
  roots.forEach(r=>{
    if(!seen.has(r) && depth[r]===0 && !isSpouseSomewhere(r)){ topAnchors.push(r); seen.add(r); }
  });

  topAnchors.forEach(a=>{
    if(!placed[a]){ layoutBlock(a,0); nextFreeX+=FAM_GAP; }
  });
  // any unplaced (married-in roots, isolated) — place as leaves
  allIds.forEach(id=>{
    if(!placed[id]){
      setPos(id, nextFreeX+CW/2, depth[id]);
      nextFreeX+=CW+SIB_GAP;
    }
  });

  // ---- 5. Compact each generation row as tightly as possible ----
  // The block recursion fixes the left→right ORDER (siblings contiguous,
  // couples adjacent). Here we pull everyone as close together as allowed:
  // each card snaps to the minimum distance from its left neighbour, closing
  // the wide gaps the subtree reservation leaves behind. Couples stay at the
  // tight partner gap; everyone else at SEP_DIST. Connector lines stretch.
  const SEP_DIST = CW + GAP;               // tight gap between neighbours
  function arePartners(a,b){
    return data.unions.some(u=>u.partners.includes(a)&&u.partners.includes(b));
  }
  const rows = {};
  Object.keys(pos).forEach(id=>{
    const d = pos[id].depth;
    (rows[d] = rows[d] || []).push(id);
  });
  Object.keys(rows).forEach(d=>{
    const row = rows[d].sort((a,b)=>pos[a].x-pos[b].x);
    for(let i=1;i<row.length;i++){
      const prev=row[i-1], cur=row[i];
      // collapse every neighbour to the tight distance — pulls siblings,
      // couples and cousins as close together as possible without overlap
      pos[cur].x = pos[prev].x + SEP_DIST;
    }
  });

  // ---- 5c. Centre parents over the middle of their children ----
  // Work the rows from the BOTTOM up. For each couple/parent that has kids,
  // figure out the children's midpoint, then slide the parent toward it.
  // To keep the row order and avoid overlaps, we move the parent (and its
  // partner) together and push any right-hand neighbours along as a rigid
  // block — never reordering, never colliding. Lines may slant; that's fine.
  const depthsDesc = Object.keys(rows).map(Number).sort((a,b)=>b-a);
  function coupleCentre(anchor,spouse){
    return (spouse&&pos[spouse]&&pos[spouse].depth===pos[anchor].depth)
      ? (pos[anchor].x+pos[spouse].x)/2 : pos[anchor].x;
  }
  depthsDesc.forEach(d=>{
    const row = rows[d].sort((a,b)=>pos[a].x-pos[b].x);
    // unions whose anchor lives on this row, left→right by anchor position
    const us = data.unions
      .filter(u=>{ const a=u.partners[anchorIndex(u)]; return pos[a]&&pos[a].depth===d&&u.children.some(c=>pos[c]); })
      .sort((A,B)=>pos[A.partners[anchorIndex(A)]].x-pos[B.partners[anchorIndex(B)]].x);
    us.forEach(u=>{
      const ai=anchorIndex(u), anchor=u.partners[ai], spouse=u.partners[1-ai];
      const kids=u.children.filter(c=>pos[c]);
      if(!kids.length) return;
      const kidMid=(Math.min(...kids.map(c=>pos[c].x))+Math.max(...kids.map(c=>pos[c].x)))/2;
      const cur=coupleCentre(anchor,spouse);
      const shift=kidMid-cur;
      if(shift<=0) return;                 // only ever slide right
      // slide the anchor, its partner, and everyone to their right rigidly
      const startIdx=row.indexOf(anchor);
      const partnerIdx=spouse?row.indexOf(spouse):-1;
      const from=Math.min(...[startIdx,partnerIdx].filter(i=>i>=0));
      for(let i=from;i<row.length;i++) pos[row[i]].x+=shift;
    });
  });

  // ---- 6. Center the whole tree around x=0 for a tidy initial view ----
  const allX = Object.values(pos).map(p=>p.x);
  if(allX.length){
    const mid = (Math.min(...allX) + Math.max(...allX)) / 2;
    Object.values(pos).forEach(p=>{ p.x -= mid; });
  }

  // ---- 7. Apply manual drag overrides (always win over auto-layout) ----
  allIds.forEach(id=>{
    const p=persons[id];
    if(p && p.mx!==undefined && p.my!==undefined && pos[id]){
      pos[id].x=p.mx; pos[id].y=p.my; pos[id].manual=true;
    }
  });
}

