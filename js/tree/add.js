// ════════════════════════════════════════════════════════════════
//  ADD FLOWS
// ════════════════════════════════════════════════════════════════
const REL_LABELS={
  child:'figlio/a di', partner:'partner di', parent:'genitore di', sibling:'fratello/sorella di', root:''
};
function quickAdd(rel){
  const target=selId;
  hideQuickbar();
  openAdd(rel, target);
}
function openAddRoot(){ openAdd('root', null); }

function openAdd(rel, targetId){
  addCtx={rel, targetId};
  const tName=targetId?data.persons[targetId]?.name:'';
  document.getElementById('add-title').textContent=
    rel==='root'?'Nuova Persona':'Aggiungi '+({child:'Figlio/a',partner:'Partner',parent:'Genitore',sibling:'Fratello/Sorella'}[rel]);
  document.getElementById('add-sub').textContent=
    rel==='root'?'Verrà aggiunta come nuovo capostipite.':REL_LABELS[rel]+' '+tName;
  ['f-name','f-birth','f-death','f-note'].forEach(id=>document.getElementById(id).value='');
  addPhotoData=null;
  document.getElementById('f-photo-file').value='';
  document.getElementById('f-photo-preview').style.display='none';
  document.getElementById('ov-add').classList.add('open');
  setTimeout(()=>document.getElementById('f-name').focus(),60);
}
function closeAdd(){document.getElementById('ov-add').classList.remove('open');}

function newPerson(){
  const name=document.getElementById('f-name').value.trim();
  if(!name){toast('Inserisci un nome','err');return null;}
  const pid='p'+data.nextP++;
  data.persons[pid]={id:pid,name,
    birth:document.getElementById('f-birth').value.trim()||undefined,
    death:document.getElementById('f-death').value.trim()||undefined,
    note:document.getElementById('f-note').value.trim()||undefined,
    photo:addPhotoData||undefined};
  // strip undefineds
  Object.keys(data.persons[pid]).forEach(k=>data.persons[pid][k]===undefined&&delete data.persons[pid][k]);
  addPhotoData=null;
  return pid;
}
function newUnionId(){return 'u'+(data.nextU++);}

// In a tree arranged by hand, automatic positions fall far from the family, so a
// new person starts next to their relatives, in the nearest free spot.
function placeNear(pid,rel,targetId,otherId){
  const P=data.persons, set=x=>P[x]&&P[x].mx!==undefined, t=P[targetId];
  if(rel==='root'||!set(targetId)) return;
  const DY=170, side=CW+GAP;
  let x=t.mx, y=t.my;
  if(rel==='child'){
    const mate=otherId||partnerOf(targetId);
    if(set(mate)) x=(t.mx+P[mate].mx)/2;
    const sibs=unionsWithPartner(targetId).flatMap(u=>u.children).filter(set);
    y=sibs.length?sibs.reduce((a,c)=>a+P[c].my,0)/sibs.length:Math.max(t.my,set(mate)?P[mate].my:t.my)+DY;
  } else if(rel==='parent'){
    const other=(unionAsChild(targetId)?.partners||[]).find(set);
    if(other){ x=P[other].mx+side; y=P[other].my; } else y=t.my-DY;
  } else x=t.mx+side;
  const taken=Object.keys(P).filter(i=>i!==pid&&set(i));
  const free=(cx,cy)=>!taken.some(i=>Math.abs(P[i].mx-cx)<CW+8 && Math.abs(P[i].my-cy)<110);
  // children may only slip further down and parents further up; sideways moves
  // are cheaper than vertical ones, so rows stay as level as possible
  let best=null;
  for(let dy=-480;dy<=480;dy+=40){
    if((rel==='child'&&dy<0)||(rel==='parent'&&dy>0)) continue;
    for(let dx=-2400;dx<=2400;dx+=30){
      const cost=Math.abs(dx)+Math.abs(dy)*2.5;
      if((!best||cost<best.cost) && free(x+dx,y+dy)) best={cost,dx,dy};
    }
  }
  if(best){ x+=best.dx; y+=best.dy; }
  P[pid].mx=Math.round(x); P[pid].my=Math.round(y);
}

// Attach a new person to the tree as `rel` of targetId (otherId: a child's second parent)
function linkPerson(pid,rel,targetId,otherId){
  placeNear(pid,rel,targetId,otherId);
  if(rel==='root'){
    // standalone person, no union yet
  }
  else if(rel==='child'){
    // add as child of target's union (create one if target has none with a partner)
    let u=unionsWithPartner(targetId)[0];
    if(otherId){
      // both parents named: use exactly that couple, completing a lone parent's union if need be
      u=data.unions.find(x=>x.partners.includes(targetId)&&x.partners.includes(otherId));
      if(!u && (u=unionsWithPartner(targetId).find(x=>x.partners.length===1))) u.partners.push(otherId);
      if(!u){ u={id:newUnionId(),partners:[targetId,otherId],children:[]}; data.unions.push(u); }
    }
    if(!u){ u={id:newUnionId(),partners:[targetId],children:[]}; data.unions.push(u); }
    u.children.push(pid);
  }
  else if(rel==='partner'){
    // find target's existing solo union or create a couple union
    let u=unionsWithPartner(targetId).find(u=>u.partners.length===1);
    if(u){ u.partners.push(pid); }
    else { data.unions.push({id:newUnionId(),partners:[targetId,pid],children:[]}); }
  }
  else if(rel==='parent'){
    // target becomes child of a new union headed by the new person
    const birthU=unionAsChild(targetId);
    if(birthU){
      // add new person as a partner in the existing parent union (if room)
      if(birthU.partners.length<2 && !birthU.partners.includes(pid)) birthU.partners.push(pid);
      else { /* already two parents; attach as additional parent union */
        data.unions.push({id:newUnionId(),partners:[pid],children:[targetId]});
      }
    } else {
      data.unions.push({id:newUnionId(),partners:[pid],children:[targetId]});
    }
  }
  else if(rel==='sibling'){
    const birthU=unionAsChild(targetId);
    if(birthU){ birthU.children.push(pid); }
    else {
      // no known parents — create a placeholder parent union with both as children
      data.unions.push({id:newUnionId(),partners:[],children:[targetId,pid]});
    }
  }
}

function submitAdd(){
  const {rel,targetId}=addCtx;
  const pid=newPerson();
  if(!pid)return;

  linkPerson(pid,rel,targetId);

  markDirty(); closeAdd(); render();
  toast('"'+data.persons[pid].name+'" aggiunto/a','ok');
}

