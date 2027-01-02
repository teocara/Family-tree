// ════════════════════════════════════════════════════════════════
//  STORAGE
// ════════════════════════════════════════════════════════════════
function clone(o){return JSON.parse(JSON.stringify(o));}
// The format of the saved tree. A page that finds a newer one shows it but never
// saves it: it would not know what it is changing.
const FORMAT=1;
function migrate(d){ if(!d||!d.unions||!d.persons) throw new Error('Albero non valido'); d.format??=1; return d; }
const treeTooNew=d=>!Number.isInteger(d.format)||d.format>FORMAT;   // a format it cannot read is newer too

// ── Supabase REST helpers ──────────────────────────────────────
function sbHeaders(){
  return {
    'apikey': SUPABASE_KEY,
    'Authorization': 'Bearer '+SUPABASE_KEY,
    'Content-Type': 'application/json',
    'Prefer': 'resolution=merge-duplicates,return=minimal',
  };
}
// The database only answers people who know the family password: reading and
// saving both go through functions that check it (supabase/migrations).
// The password is never in this file: each device remembers the one its owner
// typed, and only after the database has accepted it.
// A new number in the name makes every device ask for the password once more.
const PW_KEY=deviceKey('albero_password_2');
let familyPw=null;
try{ localStorage.removeItem('albero_password'); familyPw=localStorage.getItem(PW_KEY); }catch(_){}
function rememberPw(pw){
  familyPw=pw;
  try{ pw===null?localStorage.removeItem(PW_KEY):localStorage.setItem(PW_KEY,pw); }catch(_){}
}
// False once the family was forgotten here, also by another tab
const deviceKnows=()=>{ try{ return localStorage.getItem(PW_KEY)!==null; }catch(_){ return false; } };
// Most functions want the tree and its password. callDb sends only what it is given,
// for those that do not: the database refuses arguments it does not know.
const rpc=(name,args,pw=familyPw)=>callDb(name,{p_id:TREE_ID,p_password:pw||'',...args});
async function callDb(name,args){
  const r=await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`,{method:'POST',headers:sbHeaders(),body:JSON.stringify(args)});
  if(r.ok) return await r.json();
  const t=await r.text();
  if(t.includes('wrong_password')) throw Object.assign(new Error('Password errata'),{wrongPassword:true});
  let code; try{ code=JSON.parse(t).message; }catch(_){}
  throw Object.assign(new Error('HTTP '+r.status+' '+t),{code,status:r.status});
}
const cloudLoad=pw=>rpc('get_tree',{},pw);            // {data, updated_at, name, features, adds, story…}
const cloudUpdatedAt=()=>rpc('get_tree_version',{});
const cloudSave=obj=>rpc('save_tree',{p_data:obj});
let pwDone=null;
function askPw(error){
  const box=document.getElementById('ov-pw'), input=document.getElementById('pw-input');
  document.getElementById('pw-err').textContent=error;
  input.value=''; input.type='password'; document.getElementById('pw-show').checked=false;
  box.classList.add('open'); setTimeout(()=>input.focus(),60);
  return new Promise(res=>{ pwDone=res; });
}
function closePw(value){
  if(!pwDone) return;
  const done=pwDone; pwDone=null;
  document.getElementById('ov-pw').classList.remove('open');
  done(value);
}
function submitPw(){
  const v=document.getElementById('pw-input').value.trim();
  if(v) closePw(v); else document.getElementById('pw-err').textContent='Scrivi la password.';
}
// Returns true if someone else has saved a newer version since we last loaded/saved.
async function remoteIsNewer(){
  if(!cloudOn() || !remoteUpdatedAt) return false;
  try{
    const latest=await cloudUpdatedAt();
    return !!latest && new Date(latest).getTime() > new Date(remoteUpdatedAt).getTime();
  }catch(_){ return false; } // if we can't check, don't block the save
}

// ── Lightweight polling: notice when someone else saved, without a full
//    realtime subscription. Never auto-applies changes — just surfaces a
//    dismissible banner so the user can choose when to refresh. ──
let pollTimer=null;
function startPolling(){
  stopPolling();
  if(!cloudOn()) return;
  pollTimer=setInterval(pollForChanges,20000);
}
function stopPolling(){ if(pollTimer){ clearInterval(pollTimer); pollTimer=null; } }
async function pollForChanges(){
  if(dirty || document.hidden) return; // don't disturb unsaved local edits
  if(await remoteIsNewer()) showUpdateBanner();
}
function showUpdateBanner(){ document.getElementById('update-banner').classList.add('show'); }
function dismissUpdateBanner(){ document.getElementById('update-banner').classList.remove('show'); }

