// ════════════════════════════════════════════════════════════════
//  A NEW FAMILY MAKES ITS TREE, FROM AN INVITATION
// ════════════════════════════════════════════════════════════════
// The recovery code is made here and sent with the rest. Sending the same invitation,
// password and code again gives the same tree, so an answer lost on the way never
// makes a second one. Until the family says it has saved the code, this tab remembers
// it, and after a reload the same password leads back to it.
const making={invite:'',code:'',id:null,saved:false,busy:false,
  unsure:false,       // an earlier call may have made the tree without telling us
  asked:''};          // what that call asked for
const askAgain='Chiedine uno nuovo a chi te l’ha mandato.';
const INVITE_SAYS={
  used:'Questo invito è già stato usato. Se la tua famiglia ha già il suo albero, aprilo dal link della famiglia. Altrimenti chiedi un nuovo invito a chi te l’ha mandato.',
  expired:'Questo invito è scaduto. '+askAgain,
  unknown:'Questo invito non è valido. '+askAgain,
};
const OFFLINE='Non riesco a collegarmi. Controlla la connessione e riprova.';
const TROUBLE='Qualcosa non ha funzionato. Riprova tra qualche minuto.';
const troubleOf=e=>e.status?TROUBLE:OFFLINE;

// ── What this tab remembers ─────────────────────────────────────
const pendingKey=()=>'albero_creazione:'+making.invite;
function readPending(){ try{ return JSON.parse(sessionStorage.getItem(pendingKey()))||{}; }catch(_){ return {}; } }
function keepPending(){
  const {code,id,saved}=making;
  try{ sessionStorage.setItem(pendingKey(),JSON.stringify({...(!saved&&{code}),...(id&&{id})})); }catch(_){}
}
function dropPending(){ try{ sessionStorage.removeItem(pendingKey()); }catch(_){} }

// 32 letters and digits that cannot be mistaken for one another: 5 bits of each random
// byte choose one, all equally likely
function newRecoveryCode(){
  return Array.from(crypto.getRandomValues(new Uint8Array(20)),b=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b&31]).join('');
}
const inGroups=code=>code.match(/.{4}/g).join('-');
// The same rules as the database. Beyond 72 bytes the rest would not count.
function passwordProblem(pw){
  const p=String(pw??'').trim();
  if(!p) return 'Scegli una password.';
  if([...p].length<10) return 'La password deve avere almeno 10 caratteri.';
  if(new TextEncoder().encode(p).length>72) return 'La password è troppo lunga: usane una più corta. Accenti ed emoji occupano più spazio.';
  return '';
}
// Only who has a name. Grandparents: mother's mother and father, father's mother and father.
function firstTree({me:self,mother,father,grandparents=[]}){
  const tree={format:FORMAT,persons:{},unions:[],nextP:1,nextU:1};
  const add=p=>{
    const name=(p?.name||'').trim().replace(/\s+/g,' '), birth=String(p?.birth||'').trim();
    if(!name) return null;
    const id='p'+tree.nextP++; tree.persons[id]={id,name,...(birth&&{birth})}; return id;
  };
  const join=(couple,child)=>{
    const partners=couple.filter(Boolean);
    if(partners.length&&child) tree.unions.push({id:'u'+tree.nextU++,partners,children:[child]});
  };
  const i=add(self), m=add(mother), f=add(father), g=[0,1,2,3].map(n=>add(grandparents[n]));
  join([m,f],i); join([g[0],g[1]],m); join([g[2],g[3]],f);
  return tree;
}

// ── Screens ─────────────────────────────────────────────────────
function createScreen(name,title,...kids){
  const box=$id('lock').querySelector('.create'), h=bk('h1','',title);
  h.id='create-title'; h.tabIndex=-1;
  box.dataset.screen=name; box.replaceChildren(h,...kids.filter(Boolean));
  $id('lock').scrollTop=0; h.focus({preventScroll:true});
}
const sayP=(...text)=>bk('p','say',...text);
const withId=(e,id)=>{ e.id=id; return e; };
const alertP=()=>{ const e=bk('p','err'); e.setAttribute('role','alert'); return e; };
function goButton(text,id){ const b=withId(bk('button','mb go wide',text),id); b.type='submit'; return b; }
function messageScreen(text,...kids){ createScreen('message','Il vostro albero di famiglia',sayP(text),...kids); }

// A labelled field with room for a hint and for its error
function askField(id,label,{type='text',hint='',year=false,...more}={}){
  const input=withId(bk('input',''),id), l=bk('label','',label), err=withId(bk('p','err'),id+'-err'), h=hint&&withId(bk('p','tip',hint),id+'-tip');
  l.htmlFor=id; Object.assign(input,{type,autocomplete:'off',...more});
  if(type==='password') input.spellcheck=false, input.autocapitalize='off', input.setAttribute('autocorrect','off');
  if(year){ input.inputMode='numeric'; input.maxLength=10; }
  input.setAttribute('aria-describedby',err.id+(h?' '+h.id:''));
  const say=text=>{ err.textContent=text; if(text) input.setAttribute('aria-invalid','true'); else input.removeAttribute('aria-invalid'); };
  input.addEventListener('input',()=>say(''));
  return {input,err,say,box:bk('div','ask-field'+(year?' year':''),l,input,h||null,err)};
}
// Writes what is wrong beside each field and goes to the first. True if nothing is.
function tell(problems){
  problems.forEach(([f,text])=>f.say(text));
  const bad=problems.find(([,text])=>text);
  if(bad){ bad[0].input.focus(); bad[0].input.scrollIntoView({block:'center'}); }
  return !bad;
}
function showPasswords(...fields){
  const c=withId(bk('input',''),fields[0].input.id+'-show'); c.type='checkbox';
  c.onchange=()=>fields.forEach(f=>{ f.input.type=c.checked?'text':'password'; });
  return bk('label','check',c,'Mostra la password');
}

// ── Step 1: the family ──────────────────────────────────────────
// Both forms are made once: going back and forth, and every refusal, keep what was typed.
let familyForm=null, peopleForm=null;
function makeFamilyForm(){
  const name=askField('create-name','Nome della famiglia',{placeholder:'per esempio: Rossi'});
  const pw=askField('create-pw','Password',{type:'password',autocomplete:'new-password',hint:'Almeno 10 caratteri. La userà tutta la famiglia: scegline una facile da dettare e difficile da indovinare.'});
  const pw2=askField('create-pw2','Ripeti la password',{type:'password',autocomplete:'new-password'});
  const read=mb('Leggi come trattiamo i dati','plain',openNotice); read.id='create-read';
  const input=withId(bk('input',''),'create-notice'), err=withId(bk('p','err'),'create-notice-err');
  input.type='checkbox'; input.setAttribute('aria-describedby',err.id);
  const notice={input,say:text=>{ err.textContent=text; if(text) input.setAttribute('aria-invalid','true'); else input.removeAttribute('aria-invalid'); }};
  input.onchange=()=>notice.say('');
  const form=bk('form','',name.box,pw.box,pw2.box,showPasswords(pw,pw2),read,bk('label','check',input,'Ho letto come trattiamo i dati'),err,goButton('Avanti','create-next'));
  form.noValidate=true;
  form.onsubmit=e=>{
    e.preventDefault();
    const n=cleanFamilyName(name.input.value), p=pw.input.value.trim(), wrong=passwordProblem(p);
    if(tell([[name,!n?'Scrivi il nome della famiglia.':[...n].length>60?'Il nome può avere al massimo 60 caratteri.':''],
      [pw,wrong],[pw2,!wrong&&pw2.input.value.trim()!==p?'Le due password non sono uguali.':''],
      [notice,input.checked?'':'Leggi la pagina e metti la spunta per andare avanti.']])) showPeople();
  };
  return {form,name,pw,pw2};
}
function showFamily(){
  familyForm??=makeFamilyForm();
  createScreen('family','Il vostro albero di famiglia',bk('p','step','Passo 1 di 2'),sayP('Create un albero privato, da riempire insieme. Lo vede solo chi ha il link e la password.'),familyForm.form);
}

// ── Step 2: the people ──────────────────────────────────────────
const PEOPLE=[['me','Tu'],['mother','Mamma'],['father','Papà'],['gm1','Nonna materna'],['gf1','Nonno materno'],['gm2','Nonna paterna'],['gf2','Nonno paterno']];
const yearProblem=y=>!y||/^\d{4}$/.test(y)&&+y>=1800&&+y<=new Date().getFullYear()?'':'Scrivi quattro cifre, come 1950.';
function makePeopleForm(){
  const who={}, rows={};
  for(const [k,label] of PEOPLE){
    const name=askField('person-'+k,label,{maxLength:120,enterKeyHint:'next'}), birth=askField(`person-${k}-year`,'Nascita',{year:true,placeholder:'anno',enterKeyHint:'next'});
    birth.input.setAttribute('aria-label','Nascita, anno: '+label);
    who[k]={name,birth}; rows[k]=bk('div','person',name.box,birth.box);
  }
  who.me.name.input.placeholder='Nome e cognome';
  const err=alertP(), go=goButton('Crea l’albero','create-go'), back=mb('Indietro','plain',()=>{ if(!making.busy) showFamily(); }); back.id='create-back';
  const nonni=bk('fieldset','',bk('legend','','Nonni, se vuoi'),rows.gm1,rows.gf1,rows.gm2,rows.gf2);
  const form=bk('form','',rows.me,rows.mother,rows.father,nonni,err,go,back);
  form.noValidate=true;
  // the "Go" key of a phone goes to the next field: making a tree needs its button
  form.addEventListener('keydown',e=>{
    if(e.key!=='Enter'||!e.target.matches('input')||e.isComposing) return;
    e.preventDefault();
    const all=[...form.querySelectorAll('input,#create-go')]; all[all.indexOf(e.target)+1].focus();
  });
  form.onsubmit=e=>{ e.preventDefault(); makeTree(); };
  return {form,who,err,go};
}
function showPeople(){
  peopleForm??=makePeopleForm();
  peopleForm.err.textContent='';
  createScreen('people','Chi c’è nell’albero?',bk('p','step','Passo 2 di 2'),sayP('Basta il tuo nome. Gli altri, e tutti quelli che mancano, si possono aggiungere anche dopo.'),peopleForm.form);
}
const readPerson=k=>{ const {name,birth}=peopleForm.who[k]; return {name:name.input.value.trim(),birth:birth.input.value.trim()}; };
function checkPeople(){
  const has=k=>!!readPerson(k).name, of={mother:['gm1','gf1','della mamma','mamma'],father:['gm2','gf2','del papà','papà']};
  return tell(PEOPLE.flatMap(([k])=>{
    const {name,birth}=peopleForm.who[k], p=readPerson(k), [a,b,whose,parent]=of[k]||[];
    const lacks=p.name?'':k==='me'?'Scrivi il tuo nome.'
      :a&&(has(a)||has(b))?`Per aggiungere i genitori ${whose} scrivi anche il suo nome. Se non lo sai, scrivi «${parent[0].toUpperCase()+parent.slice(1)}».`
      :p.birth?'Scrivi anche il nome, oppure togli l’anno.':'';
    return [[name,lacks],[birth,yearProblem(p.birth)]];
  }));
}

// ── Making it ───────────────────────────────────────────────────
// A call that never ends is a lost answer too: trying again is safe
function callSoon(name,args){
  let timer; const late=new Promise((_,no)=>{ timer=setTimeout(()=>no(new Error('no answer')),30000); });
  return Promise.race([callDb(name,args),late]).finally(()=>clearTimeout(timer));
}
const checkInvite=()=>callSoon('check_invite',{p_invite:making.invite});
const DB_REFUSED=['invite_invalid','invalid_password','invalid_family','invalid_tree','tree_too_big'];   // and nothing was made
async function working(button,text,work){
  if(making.busy) return;
  making.busy=true; const was=button.textContent; button.textContent=text; button.setAttribute('aria-disabled','true');
  try{ await work(); } finally{ making.busy=false; button.textContent=was; button.removeAttribute('aria-disabled'); }
}
function makeTree(){
  if(making.busy||!checkPeople()) return;
  const {err,go}=peopleForm, {name,pw}=familyForm;
  return working(go,'Creo l’albero…',async()=>{
    err.textContent='';
    const password=pw.input.value.trim(), p_name=cleanFamilyName(name.input.value);
    const p_data=firstTree({me:readPerson('me'),mother:readPerson('mother'),father:readPerson('father'),grandparents:['gm1','gf1','gm2','gf2'].map(readPerson)});
    const asked=JSON.stringify([p_name,p_data]);
    making.code||=newRecoveryCode(); keepPending();                      // before the call: its answer may be lost
    let id;
    try{ id=await callSoon('create_family',{p_invite:making.invite,p_name,p_password:password,p_recovery:making.code,p_data,p_notice:NOTICE_VERSION}); }
    catch(e){
      if(!DB_REFUSED.includes(e.code)){ making.unsure=true; making.asked||=asked; err.textContent=troubleOf(e); return; }
      if(!making.unsure) dropPending();
      await refused(e.code); return;
    }
    made(id,password,making.asked&&making.asked!==asked);
  });
}
async function refused(code){
  const {err}=peopleForm, back=(field,text)=>{ showFamily(); tell([[field,text]]); };
  if(code==='invalid_password') back(familyForm.pw,'Questa password non va bene. Scegline un’altra, di almeno 10 caratteri.');
  else if(code==='invalid_family') back(familyForm.name,'Questo nome contiene qualcosa che non posso salvare. Riscrivilo a mano, senza incollarlo.');
  else if(code==='tree_too_big') err.textContent='L’albero è troppo pesante: accorcia i nomi e riprova.';
  else if(code==='invite_invalid'){
    let state; try{ state=await checkInvite(); }catch(e){ err.textContent=troubleOf(e); return; }
    if(state==='used'&&making.unsure) showAgain(); else err.textContent=INVITE_SAYS[state]||TROUBLE;
  }
  else err.textContent=TROUBLE;
}
function made(id,password,changed=false){
  making.id=id; keepPending();
  keep(deviceKey('albero_password',id),password); keep(deviceKey('albero_io',id),'p1');   // whoever made the tree is its first person
  familyForm=peopleForm=null;                                            // the passwords typed go with them
  showCode(changed);
}

// The tree was made, but its answer never arrived here: the same password finds it
function showAgain(){
  const pw=askField('create-again','Password',{type:'password',autocomplete:'current-password'}), err=alertP(), go=goButton('Continua','create-find');
  const form=bk('form','',pw.box,showPasswords(pw),err,go); form.noValidate=true;
  form.onsubmit=e=>{
    e.preventDefault(); if(making.busy) return;
    const password=pw.input.value.trim(); err.textContent='';
    if(!tell([[pw,password?'':'Scrivi la password.']])) return;
    working(go,'Cerco l’albero…',async()=>{
      // without a name and a tree, this can only find the one already made
      try{ made(await callSoon('create_family',{p_invite:making.invite,p_name:'',p_password:password,p_recovery:making.code,p_data:{},p_notice:NOTICE_VERSION}),password); }
      catch(x){ if(x.code==='invite_invalid') tell([[pw,'Non è la password scelta per questo albero. Contano anche maiuscole e minuscole.']]); else err.textContent=troubleOf(x); }
    });
  };
  createScreen('again','Il tuo albero è già stato creato',sayP('Manca solo il codice di recupero. Scrivi di nuovo la password che avevi scelto per crearlo.'),form,
    bk('p','foot','Non la ricordi? Chiedi un nuovo invito a chi te l’ha mandato.'));
}

// ── The recovery code, and the way in ───────────────────────────
function openButton(){ const b=mb('Apri l’albero','go wide',()=>{ if(making.saved) location.replace(familyUrl('',making.id)); }); b.id='create-open'; return b; }
function showCode(changed){
  const url=familyUrl('',making.id), code=withId(bk('p','code'),'create-code'), done=withId(bk('p','done'),'create-done'), sent=bk('p','done'), open=openButton();
  inGroups(making.code).split('-').forEach((g,i)=>code.append(...(i?['-',bk('wbr','')]:[]),bk('span','',g)));
  [done,sent].forEach(e=>e.setAttribute('role','status')); open.disabled=true;
  const copy=async(text,said,where)=>{
    let ok=false; try{ await navigator.clipboard.writeText(text); ok=true; }catch(_){ const at=document.activeElement; ok=oldCopy(text); at?.focus(); }
    where.textContent=ok?said:'Non riesco a copiare: tieni premuto sul testo e copialo a mano.';
  };
  const copyCode=mb('Copia il codice','wide',()=>copy(code.textContent,'Codice copiato: ora incollalo dove lo ritroverai.',done)); copyCode.id='create-copy';
  // never the code: with it anybody could delete the tree
  const share=mb('Condividi il link','wide',async()=>{
    if(navigator.share){ try{ await navigator.share({text:'Il nostro albero di famiglia: '+url}); return; }catch(e){ if(e.name==='AbortError') return; } }
    copy(url,'Link copiato: ora incollalo in un messaggio.',sent);
  }); share.id='create-share';
  const saved=withId(bk('input',''),'create-saved'); saved.type='checkbox';
  saved.onchange=()=>{ making.saved=saved.checked; open.disabled=!saved.checked; keepPending(); };
  createScreen('code','L’albero è pronto',
    changed?sayP('L’albero era già stato creato al primo tentativo. Se dopo hai cambiato qualcosa, correggilo quando lo apri.'):null,
    bk('h2','','Il codice di recupero'),code,copyCode,done,
    bk('p','tip','Serve per cambiare la password o cancellare l’albero. Lo vedi solo adesso e nessuno può ridartelo: scrivilo su un foglio o salvalo in un posto sicuro.'),
    bk('h2','','Il link della famiglia'),bk('p','link',url),share,sent,bk('p','tip','Mandalo ai parenti, e dai la password a voce o in un altro messaggio. Il codice di recupero tienilo tu.'),
    bk('label','check',saved,'Ho salvato il codice di recupero'),open);
}
// the code was saved, but the tree not opened yet
function showReady(){
  making.saved=true;
  createScreen('ready','L’albero è pronto',sayP('Hai già salvato il codice di recupero. Non resta che aprire l’albero.'),openButton());
}
window.addEventListener('beforeunload',e=>{ if(making.busy&&making.code||making.id&&!making.saved){ e.preventDefault(); e.returnValue=''; } });

// ── Start ───────────────────────────────────────────────────────
// `invite` is the code of the link, or '' if the link was cut short. No tree is loaded.
async function startCreate(invite){
  const lock=$id('lock'); making.invite=invite;
  setFamily(''); setInert(true);
  document.title='Crea il vostro albero di famiglia';
  lock.classList.remove('waiting'); lock.classList.add('making');
  lock.replaceChildren(bk('div','create'));
  if(!cloudOn()||!CONTACT.name||!CONTACT.email){ messageScreen('Gli inviti non sono ancora attivi.'); return; }
  if(!invite){ messageScreen('Il link non è completo. Chiedi a chi te l’ha mandato di inviarlo di nuovo.'); return; }
  const {code,id}=readPending();
  if(id){ making.id=id; if(code){ making.code=code; showCode(); } else showReady(); return; }
  if(code){ making.code=code; making.unsure=true; }
  messageScreen('Controllo l’invito…'); lock.querySelector('.create').dataset.screen='wait';
  let state;
  try{ state=await checkInvite(); }
  catch(e){ const again=mb('Riprova','go wide',()=>startCreate(invite)); again.id='create-retry'; messageScreen(troubleOf(e),again); return; }
  if(state==='ok') showFamily();
  else if(state==='used'&&code) showAgain();
  else messageScreen(INVITE_SAYS[state]||TROUBLE);
}
