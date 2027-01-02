// The whole tree travels as one blob on every load and save, so warn once it
// gets heavy enough to be felt on a phone connection (photos are the only
// realistic way to get there).
const TREE_WARN_BYTES=2*1024*1024;
let sizeWarned=false;
function checkTreeSize(json){
  if(sizeWarned || json.length<=TREE_WARN_BYTES) return;
  sizeWarned=true;
  toast('Attenzione: l’albero pesa '+Math.round(json.length/1024/1024*10)/10+' MB — le foto rallentano il caricamento per tutti','err');
}

// ── Two people, one tree: a save adds this device's changes to the latest tree ──
// base = the tree both started from. What only one side touched is taken from
// that side; if both changed the same detail, the one being saved now wins.
function mergeTree(base,mine,theirs){
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b), byId=l=>Object.fromEntries(l.map(x=>[x.id,x]));
  mine=clone(mine); const out=clone(theirs), moved={};
  out.nextP=Math.max(mine.nextP||1,theirs.nextP||1); out.nextU=Math.max(mine.nextU||1,theirs.nextU||1);
  // both added someone under the same number: ours gets a new one
  for(const id of Object.keys(mine.persons)) if(!base.persons[id]&&theirs.persons[id]) moved[id]='p'+out.nextP++;
  const nu=i=>moved[i]||i;
  mine.persons=Object.fromEntries(Object.values(mine.persons).map(p=>[nu(p.id),{...p,id:nu(p.id)}]));
  const wasU=byId(base.unions), theirU=byId(theirs.unions);
  mine.unions.forEach(u=>{ if(!wasU[u.id]&&theirU[u.id]) u.id='u'+out.nextU++; for(const k of ['partners','children']) if(u[k]) u[k]=u[k].map(nu); });
  const list=(b=[],m=[],t=[])=>[...t.filter(x=>m.includes(x)||!b.includes(x)),...m.filter(x=>!b.includes(x)&&!t.includes(x))];
  const items=(b=[],m=[],t=[])=>{                                              // memories
    const B=byId(b),M=byId(m),T=byId(t);
    return [...t.filter(x=>M[x.id]||!B[x.id]).map(x=>M[x.id]&&!same(M[x.id],B[x.id])?M[x.id]:x), ...m.filter(x=>!T[x.id]&&(!B[x.id]||!same(x,B[x.id])))];
  };
  const record=(b,m,t)=>{
    const o={...t};
    for(const k of new Set([...Object.keys(b),...Object.keys(m)])){
      if(same(b[k],m[k])) continue;
      const v=k==='mem'?items(b[k],m[k],t[k]):k==='partners'||k==='children'?list(b[k],m[k],t[k]):m[k];
      if(v===undefined||(k==='mem'&&!v.length)) delete o[k]; else o[k]=v;
    }
    return o;
  };
  for(const id of Object.keys(base.persons)) if(!mine.persons[id]) delete out.persons[id];
  for(const [id,p] of Object.entries(mine.persons)){
    const b=base.persons[id], t=theirs.persons[id];
    if(!b) out.persons[id]=p; else if(t) out.persons[id]=record(b,p,t);         // gone on their side: stays gone
  }
  // the rest of the tree, also what this page knows nothing about
  for(const k of new Set([...Object.keys(base),...Object.keys(mine)])){
    if(['persons','unions','nextP','nextU'].includes(k)||same(base[k],mine[k])) continue;
    if(mine[k]===undefined) delete out[k]; else out[k]=mine[k];
  }
  const mineU=byId(mine.unions);
  out.unions=[...out.unions.filter(u=>mineU[u.id]||!wasU[u.id]).map(u=>mineU[u.id]&&wasU[u.id]?record(wasU[u.id],mineU[u.id],u):u),
    ...mine.unions.filter(u=>!wasU[u.id])];
  // no links to people who are no longer there
  out.unions=out.unions.filter(u=>{
    const n=u.partners.length+u.children.length;
    u.partners=u.partners.filter(i=>out.persons[i]); u.children=u.children.filter(i=>out.persons[i]);
    const left=u.partners.length+u.children.length; return left===n||left>1;
  });
  return {tree:out,moved};
}
