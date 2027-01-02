// ════════════════════════════════════════════════════════════════
//  A FAMILY LOOKS AFTER ITS OWN TREE, WITH THE RECOVERY CODE
// ════════════════════════════════════════════════════════════════
// The link, the name, the password, the notice, and deleting everything. The code is
// typed for each change and never kept: a field is emptied once it has done its work,
// and all of them go away with the page. The first family has no code, and no page.
if(TREE_ID&&TREE_ID!==HOME_TREE&&cloudOn()){
  addSection({id:'gestisci',title:'Gestisci l’albero',hint:'Il link, il nome, la password, la cancellazione',menu:'altro',
    open:drawManage,
    draw:sayNames,                                                       // keep what is being typed
    close(){ $id('notice')?.remove(); $id('extra-body').replaceChildren(); }});
  $id('manage-open').hidden=false;
  const forgot=mb('Password dimenticata?','plain',openRecover); forgot.id='lock-forgot';
  lockEl('lock').querySelector('.lock-in>form').after(forgot);
}

// As on paper: small letters, blanks and dashes of any kind make no difference
const plainCode=s=>s.toUpperCase().replace(/[^A-Z0-9]/g,'');
const codeField=id=>askField(id+'-code','Codice di recupero',{spellcheck:false,autocapitalize:'characters',hint:'I 20 caratteri salvati quando è nato l’albero. Maiuscole, spazi e trattini non contano.'});
const codeProblem=f=>{ const c=plainCode(f.input.value); return !c?'Scrivi il codice di recupero.':c.length!==20?`Il codice ha 20 caratteri, qui ce ne sono ${c.length}.`:''; };
// what may differ when the same name is typed again: phones change the apostrophe too
const sameName=s=>cleanFamilyName(s).normalize('NFC').replace(/[’‘`´]/g,"'").replace(/\s+/g,' ').toLowerCase();

// Does the password this device has, or the one given, open the tree? Throws if nobody answers.
async function opensTree(pw=familyPw){
  try{ await callSoon('get_tree_version',{p_id:TREE_ID,p_password:pw||''}); return true; }
  catch(e){ if(e.wrongPassword) return false; throw e; }
}
// Beside the field, or in passing if the page was left meanwhile
const refuse=(field,text)=>{ if(field.input.isConnected) tell([[field,text]]); else toast(text,'err'); };
// A deleted tree refuses its own code too, so the password helps to tell, if there is one
async function codeRefused(field,opens){
  try{ if(familyPw!==null) opens??=await opensTree(); }catch(_){}
  refuse(field,'Il codice non è stato accettato. '+(opens===false?'Ricontrollalo: se è giusto, l’albero è già stato cancellato.':'Controlla ogni lettera e ogni numero, e riprova.'));
}

function drawManage(box){
  const notice=mb('Leggi come trattiamo i dati','plain',openNotice); notice.id='manage-notice';
  const [,...link]=linkPart(TREE_ID);
  box.replaceChildren(bk('h2','','Gestisci l’albero'),bk('div','create manage',
    bk('h3','','Il link della famiglia'),...link,
    namePart(),passwordPart(),
    bk('h3','','I vostri dati'),notice,
    deletePart()));
  sayNames();
}
// one of the changes: closed until it is wanted
function managePart(id,heading,...kids){
  return withId(bk('details','',bk('summary','',bk('h3','',heading)),...kids),'manage-'+id);
}
const shownName=()=>bk('b','family-name');
function sayNames(){ $id('extra-body').querySelectorAll('.family-name').forEach(e=>{ e.textContent=givenName; }); }

// A form: its fields, what went wrong, its button, how it went. `work` does the change.
function manageForm({id,button,doing,fields,problems,work,danger}){
  const err=alertP(), done=statusP(), go=goButton(button,id+'-go'), form=bk('form','',...fields,err,go,done);
  form.noValidate=true; if(danger) go.classList.add('danger');
  // the page may have been left meanwhile
  const say=(where,...text)=>{ if(where.isConnected) where.replaceChildren(...text); else toast(text.map(t=>t.textContent??t).join(''),where===err?'err':'ok'); };
  form.onsubmit=e=>{
    e.preventDefault(); if(making.busy) return;
    err.textContent=done.textContent='';
    if(tell(problems())) working(go,doing,()=>work({fail:(...text)=>say(err,...text),succeed:(...text)=>say(done,...text)}));
  };
  return form;
}
const empty=(...fields)=>fields.forEach(f=>{ f.input.value=''; });

// ── The name ────────────────────────────────────────────────────
function namePart(){
  const name=askField('name-new','Nuovo nome'), code=codeField('name');
  return managePart('name','Cambia il nome',sayP('Ora la famiglia si chiama ',shownName(),'.'),manageForm({id:'name',button:'Cambia il nome',doing:'Cambio il nome…',
    fields:[name.box,code.box],
    problems:()=>[[name,nameProblem(name.input.value)],[code,codeProblem(code)]],
    async work({fail,succeed}){
      let saved;
      try{ saved=await callSoon('rename_family',{p_id:TREE_ID,p_recovery:plainCode(code.input.value),p_name:cleanFamilyName(name.input.value)}); }
      catch(e){
        if(e.code==='wrong_recovery') await codeRefused(code);
        else if(e.code==='invalid_family') refuse(name,BAD_NAME);
        else fail(troubleOf(e)+' Puoi ripetere senza problemi.');
        return;
      }
      empty(name,code); setFamily(saved); sayNames();
      keep(FAMILY_KEY,JSON.stringify({...knownFamily(),name:saved}));
      succeed(`Nome cambiato: ora è «${familyTitle}». Gli altri lo vedono quando riaprono l’albero o lo aggiornano.`);
    }}));
}

// ── The password ────────────────────────────────────────────────
// The same form on the page and on the lock screen. `changed` says how it went on.
function passwordForm(id,button,changed){
  const code=codeField(id), pw=askField(id+'-new','Nuova password',{type:'password',autocomplete:'new-password',hint:'Almeno 10 caratteri. Vale per tutta la famiglia.'});
  const pw2=askField(id+'-again','Ripeti la nuova password',{type:'password',autocomplete:'new-password'});
  return manageForm({id,button,doing:'Cambio la password…',
    fields:[code.box,pw.box,pw2.box,showPasswords(pw,pw2)],
    problems(){
      const p=pw.input.value.trim(), wrong=passwordProblem(p);
      return [[code,codeProblem(code)],[pw,wrong],[pw2,!wrong&&pw2.input.value.trim()!==p?'Le due password non sono uguali.':'']];
    },
    work:({fail,succeed})=>withoutSaving(async()=>{
      const password=pw.input.value.trim(), recovery=plainCode(code.input.value);
      try{ await callSoon('reset_password',{p_id:TREE_ID,p_recovery:recovery,p_password:password}); }
      catch(e){
        if(e.code==='wrong_recovery') return codeRefused(code);
        if(e.code==='invalid_password'){ refuse(pw,BAD_PASSWORD); return; }
        // maybe only the answer was lost
        if(!await opensTree(password).catch(()=>false)){ fail(troubleOf(e)+' Riprova: se la password fosse già cambiata, ripetere non fa danni.'); return; }
      }
      rememberPw(password); empty(pw,pw2,code);
      await changed(succeed);
    })});
}
function passwordPart(){
  return managePart('password','Cambia la password',sayP('Da quel momento la vecchia password non apre più l’albero: dai a tutti quella nuova.'),
    passwordForm('password','Cambia la password',succeed=>succeed('Password cambiata. Gli altri dovranno scrivere quella nuova: dilla a voce, o in un messaggio diverso da quello del link.'+(dirty?' Le tue modifiche non salvate sono ancora qui: ricordati di salvarle.':''))));
}

// ── "Password dimenticata?", on the lock screen ─────────────────
function openRecover(){
  if(lockEl('lock-go').disabled) return;                                 // a password is being checked
  const back=mb('Torna alla password','plain',()=>{ if(!making.busy) showLock(); }); back.id='recover-back';
  lockEl('lock').classList.add('recovering'); lockEl('lock-err').textContent='';
  lockEl('lock-say').textContent='Scrivi il codice di recupero e scegli una password nuova. Varrà per tutta la famiglia: quella vecchia non aprirà più l’albero.';
  lockEl('lock-say').after(bk('div','create manage recover',passwordForm('recover','Cambia la password ed entra',recovered),back));
  $id('recover-code').focus();
}
async function recovered(){
  try{ useRemote(await cloudLoad()); }
  catch(_){                                                              // the password is changed all the same
    const pw=familyPw; showLock('Password cambiata, ma non riesco ad aprire l’albero. Controlla la connessione e premi Entra.');
    lockEl('lock-input').value=pw; return;
  }
  closeRecover(); setS('Caricato dal cloud ✓'); unlock();
}

// ── Deleting everything ─────────────────────────────────────────
// Once the tree is gone the database answers as if code and password were wrong. So the
// password is tried first: if it opened the tree then and no longer does after a lost
// answer, the tree was deleted.
const ending={opened:false,lost:false};
function deletePart(){
  const code=codeField('delete'), name=askField('delete-name','Nome della famiglia');
  const copy=mb('Scarica una copia di sicurezza','wide',exportJSON); copy.id='delete-copy';
  return managePart('delete','Cancella l’albero',
    bk('p','',bk('b','','Non si può annullare.'),' Si cancellano per tutta la famiglia le persone, le foto, i ricordi, le copie precedenti e le Novità.'),
    bk('p','','Prima scarica una copia: contiene l’albero come lo vedi adesso, anche con le modifiche non salvate.'+(can('voice')||can('film')?' Le registrazioni non sono nella copia.':'')),copy,
    bk('p','tip','Chi ha già scaricato una copia la conserva. Sui dispositivi degli altri può restarne una finché non riaprono l’albero con la connessione.'),
    bk('p','','Per confermare, scrivi il codice e riscrivi il nome della famiglia: ',shownName()),
    manageForm({id:'delete',button:'Cancella per sempre',doing:'Cancello l’albero…',danger:true,
      fields:[code.box,name.box],
      problems(){
        const typed=sameName(name.input.value);
        return [[code,codeProblem(code)],[name,!typed?'Riscrivi il nome della famiglia.':typed!==sameName(givenName)?'Il nome non è quello della famiglia.':'']];
      },
      work:({fail})=>withoutSaving(async()=>{
        let opens;
        try{ opens=await opensTree(); }catch(e){ fail(troubleOf(e)+(ending.lost?' Non so ancora se l’albero è stato cancellato.':' Non ho cancellato nulla.')); return; }
        if(opens){ ending.opened=true; keep(ENDING_KEY,'1'); }
        try{ await callSoon('delete_family',{p_id:TREE_ID,p_recovery:plainCode(code.input.value)}); }
        catch(e){
          if(e.code==='has_films'){
            keep(ENDING_KEY,null); empty(code);
            fail('In questo albero ci sono dei video, che da qui non si possono cancellare. L’albero c’è ancora: per cancellare tutto scrivi a ',...noticeContact(),'.'); return;
          }
          if(e.code==='wrong_recovery'){
            if(!opens&&ending.opened&&ending.lost){ treeGone(true); return; }
            if(opens){ ending.lost=false; keep(ENDING_KEY,null); }
            return codeRefused(code,opens);
          }
          ending.lost=true;
          const now=await opensTree().catch(()=>null);
          if(now===false&&ending.opened) treeGone(true);
          else if(now) fail('Qualcosa non ha funzionato: l’albero c’è ancora. Riprova.');
          else fail('Non so se l’albero è stato cancellato: la risposta non è arrivata. Controlla la connessione e riprova, così lo scopriamo.');
          return;
        }
        treeGone();
      })}));
}
// The last screen. Nothing here asks for a password or for the tree again.
function treeGone(lost){
  document.body.classList.add('locked');
  stopPolling(); dirty=false; recDrop(); wipeDevice();
  closeSections(); closeSheet(); closePick(); closeShare(); setLink(null);
  // no names left under the screen
  ['fam','stats-body','bond-body','qb-name','line-text','pick-list','book','age-tags'].forEach(id=>$id(id).replaceChildren());
  [...inner.children].forEach(e=>{ if(e!==svg) e.remove(); });
  svg.replaceChildren(); hideFamily();
  const say=lockEl('lock-say'); lockEl('lock').classList.add('waiting');
  say.textContent='L’albero è stato cancellato. '+(lost?'La conferma si era persa, ma ora non si apre più. ':'')+'Su questo dispositivo ho tolto anche la password e la copia dell’albero. Puoi chiudere la pagina.';
  setInert(true); say.tabIndex=-1; say.focus();
}
