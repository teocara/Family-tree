// ════════════════════════════════════════════════════════════════
//  EDIT / DELETE
// ════════════════════════════════════════════════════════════════
function openEditSel(){ const id=selId; hideQuickbar(); openEdit(id); }
function openEdit(pid){
  editId=pid;const p=data.persons[pid];
  document.getElementById('edit-sub').textContent=p.name;
  document.getElementById('ef-name').value=p.name;
  document.getElementById('ef-birth').value=p.birth||'';
  document.getElementById('ef-death').value=p.death||'';
  document.getElementById('ef-note').value=p.note||'';
  $id('ef-alive').value=p.alive===true?'1':p.alive===false?'0':'';
  editPhotoData=p.photo||null; editPhotoChanged=false;
  document.getElementById('ef-photo-file').value='';
  const efPrev=document.getElementById('ef-photo-preview'), efRm=document.getElementById('ef-photo-remove');
  if(p.photo){ efPrev.src=p.photo; efPrev.style.display='inline-block'; efRm.style.display='inline-block'; }
  else { efPrev.style.display='none'; efRm.style.display='none'; }
  document.getElementById('ov-edit').classList.add('open');
  setTimeout(()=>document.getElementById('ef-name').focus(),60);
}
function closeEdit(){document.getElementById('ov-edit').classList.remove('open');editId=null;}
function savePerson(){
  const name=document.getElementById('ef-name').value.trim();
  if(!name){toast('Il nome è obbligatorio','err');return;}
  const p=data.persons[editId];
  p.name=name;
  const b=document.getElementById('ef-birth').value.trim();
  const d=document.getElementById('ef-death').value.trim();
  const n=document.getElementById('ef-note').value.trim();
  b?p.birth=b:delete p.birth; d?p.death=d:delete p.death; n?p.note=n:delete p.note;
  const alive=$id('ef-alive').value; alive&&!d?p.alive=alive==='1':delete p.alive;
  if(editPhotoChanged){ editPhotoData?p.photo=editPhotoData:delete p.photo; }
  delete p.unknown;
  markDirty();closeEdit();render();
}
function delSel(){ const id=selId; hideQuickbar(); doDelete(id); }

// Counts every descendant reachable from pid through the unions graph — used
// to warn before a delete that would orphan a whole branch of the tree.
function countDescendants(pid){
  const seen=new Set();
  function rec(id,visiting){
    if(visiting.has(id)) return 0;
    visiting=new Set(visiting); visiting.add(id);
    let total=0;
    data.unions.forEach(u=>{
      if(!u.partners.includes(id)) return;
      u.children.forEach(ch=>{
        if(seen.has(ch)) return;
        seen.add(ch);
        total+=1+rec(ch,visiting);
      });
    });
    return total;
  }
  return rec(pid,new Set());
}

function doDelete(pid){
  const person=data.persons[pid];
  const descCount=countDescendants(pid);
  const msg = descCount>0
    ? `Eliminare ${person.name}? ${descCount} discendenti resteranno nell'albero ma perderanno il collegamento con questa persona.`
    : `Eliminare ${person.name}?`;
  if(!confirm(msg))return;

  const mark=reloads, snapshot=clone(data); // kept for the "Annulla" undo action below

  delete data.persons[pid];
  data.unions.forEach(u=>{
    u.children=u.children.filter(c=>c!==pid);
    u.partners=u.partners.filter(p=>p!==pid);
  });
  // remove empty unions
  data.unions=data.unions.filter(u=>u.partners.length||u.children.length);
  markDirty();render();
  toastAction('"'+person.name+'" eliminato/a','Annulla',()=>{
    if(mark!==reloads){ toast('Non si può più annullare: intanto l’albero è stato aggiornato'); return; }
    data=snapshot; markDirty(); render(); setTimeout(zoomFit,60); toast('Eliminazione annullata','ok');
  },'ok');
}

