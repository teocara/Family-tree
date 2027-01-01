// ════════════════════════════════════════════════════════════════
//  SELECTION + QUICK-ADD TOOLBAR
// ════════════════════════════════════════════════════════════════
function selectPerson(pid, node){
  selId=pid;
  document.querySelectorAll('.card.sel').forEach(c=>c.classList.remove('sel'));
  node.querySelector('.card').classList.add('sel');
  document.getElementById('qb-name').textContent=data.persons[pid].name;
  // position quickbar under the card (screen coords), kept on-screen
  const rect=node.querySelector('.card').getBoundingClientRect();
  quickbar.classList.add('show'); // show first to measure
  const qw=quickbar.offsetWidth||190, qh=quickbar.offsetHeight||160;
  let left=rect.left+rect.width/2-qw/2;
  let top=rect.bottom+8;
  left=Math.max(8, Math.min(left, window.innerWidth-qw-8));
  if(top+qh>window.innerHeight-8) top=rect.top-qh-8; // flip above if no room
  quickbar.style.left=left+'px';
  quickbar.style.top=top+'px';
}
function hideQuickbar(){quickbar.classList.remove('show');selId&&document.querySelectorAll('.card.sel').forEach(c=>c.classList.remove('sel'));selId=null;}
wrap.addEventListener('pointerdown',()=>{ if(quickbar.classList.contains('show')) hideQuickbar(); });

// ════════════════════════════════════════════════════════════════
//  PHOTO HANDLING — downscale a chosen file client-side so the shared
//  tree data (synced through Supabase / localStorage) stays small.
// ════════════════════════════════════════════════════════════════
let addPhotoData=null, editPhotoData=null, editPhotoChanged=false;

function readFileAsDataURL(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(file);
  });
}
// Photos live inside the one shared JSON blob, so every photo is re-downloaded
// by every relative on every load and re-uploaded on every save — and the daily
// backup Action commits them into git permanently. They are therefore squeezed
// hard: a small avatar is all the card ever displays (34px, so 160px covers
// retina), and anything still too big is re-encoded at lower quality until it
// fits PHOTO_MAX_BYTES rather than being silently accepted.
const PHOTO_DIM=160, PHOTO_MAX_BYTES=40*1024;
const dataUrlBytes=u=>Math.round((u.length-(u.indexOf(',')+1))*3/4);

function resizePhoto(dataUrl,maxDim=PHOTO_DIM,quality=.72){
  return new Promise((resolve,reject)=>{
    const img=new Image();
    img.onload=()=>{
      let w=img.width,h=img.height;
      if(w>h){ if(w>maxDim){ h=Math.round(h*maxDim/w); w=maxDim; } }
      else if(h>maxDim){ w=Math.round(w*maxDim/h); h=maxDim; }
      const canvas=document.createElement('canvas');
      canvas.width=w; canvas.height=h;
      canvas.getContext('2d').drawImage(img,0,0,w,h);
      // step the quality down until the encoded photo fits the budget
      let out=canvas.toDataURL('image/jpeg',quality);
      for(let q=quality-.15; dataUrlBytes(out)>PHOTO_MAX_BYTES && q>=.3; q-=.15){
        out=canvas.toDataURL('image/jpeg',q);
      }
      dataUrlBytes(out)>PHOTO_MAX_BYTES ? reject(new Error('troppo grande')) : resolve(out);
    };
    img.onerror=()=>reject(new Error('Immagine non valida'));
    img.src=dataUrl;
  });
}
async function handlePhotoFile(file,onDone){
  try{ onDone(await resizePhoto(await readFileAsDataURL(file))); }
  catch(e){
    toast(e.message==='troppo grande'
      ? 'Foto troppo pesante — provane una più piccola'
      : 'Impossibile leggere la foto','err');
  }
}
document.getElementById('f-photo-file').addEventListener('change',e=>{
  const file=e.target.files[0]; if(!file) return;
  handlePhotoFile(file, dataUrl=>{
    addPhotoData=dataUrl;
    const prev=document.getElementById('f-photo-preview');
    prev.src=dataUrl; prev.style.display='inline-block';
  });
});
document.getElementById('ef-photo-file').addEventListener('change',e=>{
  const file=e.target.files[0]; if(!file) return;
  handlePhotoFile(file, dataUrl=>{
    editPhotoData=dataUrl; editPhotoChanged=true;
    const prev=document.getElementById('ef-photo-preview');
    prev.src=dataUrl; prev.style.display='inline-block';
    document.getElementById('ef-photo-remove').style.display='inline-block';
  });
});
function removeEditPhoto(){
  editPhotoData=null; editPhotoChanged=true;
  document.getElementById('ef-photo-file').value='';
  document.getElementById('ef-photo-preview').style.display='none';
  document.getElementById('ef-photo-remove').style.display='none';
}

