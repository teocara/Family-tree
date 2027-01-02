// The family video. The file on the site is encrypted: the database gives its
// key only to people who know the family password.
const VIDEO_HINT=TREE_ID===HOME_TREE?'Sei secoli in quattro minuti':'';   // true of the first family's video only
$id('video-card-hint').textContent=VIDEO_HINT&&VIDEO_HINT+', con musica';
let videoUrl=null, videoLoading=false;
const videoEl=id=>document.getElementById(id);
function videoOpen(){ return videoEl('video').classList.contains('open'); }
addSection({id:'video',title:'Guarda il video della famiglia',hint:VIDEO_HINT,feature:'video',menu:'altro',overlay:true,
  isOpen:videoOpen,
  open(){ videoEl('video').classList.add('open'); videoEl('video-close').focus(); if(videoUrl) playVideo(); else loadVideo(); },
  close(){ videoEl('video').classList.remove('open'); videoEl('video-el').pause(); }});
const openVideo=()=>showSection('video'), closeVideo=()=>closeSection('video');
// phones may refuse to start by themselves: the play button is there anyway
function playVideo(){ if(videoOpen()) videoEl('video-el').play().catch(()=>{}); }
// the first 12 bytes of an encrypted file are its IV
async function unlockFile(file,k){
  const key=await crypto.subtle.importKey('raw',Uint8Array.from(atob(k),c=>c.charCodeAt(0)),'AES-GCM',false,['decrypt']);
  return crypto.subtle.decrypt({name:'AES-GCM',iv:file.subarray(0,12)},key,file.subarray(12));
}
async function loadVideo(){
  if(videoLoading) return;
  videoLoading=true;
  const say=t=>{ videoEl('video-text').textContent=t; };
  videoEl('video-retry').hidden=true; say('Carico il video…');
  try{
    const info=await rpc('get_video',{});
    const res=await fetch(info.file);
    if(!res.ok) throw new Error('HTTP '+res.status);
    const total=+res.headers.get('content-length'), parts=[], reader=res.body.getReader();
    for(let got=0;;){
      const {done,value}=await reader.read(); if(done) break;
      parts.push(value); got+=value.length;
      if(total) say('Carico il video… '+Math.min(100,Math.round(got/total*100))+'%');
    }
    const file=new Uint8Array(await new Blob(parts).arrayBuffer());
    const mp4=await unlockFile(file,info.key);
    videoUrl=URL.createObjectURL(new Blob([mp4],{type:'video/mp4'}));
    videoEl('video-el').src=videoEl('video-save').href=videoUrl;
    videoEl('video-el').hidden=videoEl('video-save').hidden=false; videoEl('video-msg').hidden=true;
    playVideo();
  }catch(e){
    say(e.wrongPassword?'La password è cambiata. Ricarica la pagina e scrivi quella nuova.':'Non riesco a caricare il video. Controlla la connessione e riprova.');
    videoEl('video-retry').hidden=!!e.wrongPassword;
  }finally{ videoLoading=false; }
}
