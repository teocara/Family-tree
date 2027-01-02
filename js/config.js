// ════════════════════════════════════════════════════════════════
//  ☁️  CONFIGURAZIONE CONDIVISIONE (SUPABASE)
//  ────────────────────────────────────────────────────────────────
//  Per far vedere a TUTTI lo stesso albero, incolla qui sotto i due
//  valori del tuo progetto Supabase gratuito (istruzioni a parte).
//  Finché restano vuoti, l'albero si salva solo su questo dispositivo.
// ════════════════════════════════════════════════════════════════
const SUPABASE_URL = "https://czvjsuhsubhffostxhwm.supabase.co";
const SUPABASE_KEY = "sb_publishable_YmM2LwI6NLv8uCNHzgs38Q_ViAqSH7O";
const SITE_URL     = "https://teocara.github.io/Family-tree/"; // where the links people share lead

// Do invitation links work? Trees can only be created from one, made by hand in the database.
const INVITES=true;
// Who answers for the families' data, named in the privacy notice: both would be public.
// Left empty, the notice sends people to whoever sent the invitation.
const CONTACT={name:'',email:''};

// ── Which family this page is for ───────────────────────────────
// The plain address is the first family's. Every other family has its own link,
// "?f=" and a random code. A code that was cut short gives null, and so does a link
// mangled on its way (?F=f-…, ?f%3Df-…, ?amp;f=f-…): never somebody else's tree.
const HOME_TREE='famiglia-principale', HOME_NAME='Caramaschi';
// Links get changed on their way: undoes %XX, also when encoded twice, and never throws.
function plainQuery(q){
  for(let i=0;i<3;i++) q=q.replace(/%([0-9a-f]{2})/gi,(_,x)=>String.fromCharCode(parseInt(x,16)));
  return q;
}
function treeOfLink(search){
  const f=new URLSearchParams(search).get('f');
  if(f!==null) return /^f-[0-9a-f]{16}$/.test(f)?f:null;
  // f and then a code (never the next parameter), a code in place of a name, or a long
  // code anywhere. Codes of other kinds (fbclid, utm_…) have letters or dashes before "f-".
  return /(^|[^\w-])f[^\w&]+f-[0-9a-f]|(^|[?&;])f-[0-9a-f]|(^|[^\w-])f-[0-9a-f]{6}/i.test(plainQuery(search))?null:HOME_TREE;
}
const TREE_ID=treeOfLink(location.search);
// "?invito=" and a code open the making of a new tree. Gives the code, '' if the link
// was cut short, null if it is not an invitation.
function inviteOfLink(search){
  const q=plainQuery(search).toLowerCase(), m=q.match(/(?:^|[?&;])\s*invito(?![\w-])(?:\W+(\w*))?/);
  if(!m) return q.length>1&&'?invito'.startsWith(q)?'':null;
  return /^[0-9a-f]{32}$/.test(m[1])?m[1]:'';
}
const INVITE=inviteOfLink(location.search);
const familyUrl=(hash='',id=TREE_ID)=>SITE_URL+(id===HOME_TREE?'':'?f='+id)+hash;
// What a family keeps on this device. The first family's names never change, so
// the devices already let in stay in.
const deviceKey=(key,id=TREE_ID)=>id===HOME_TREE?key:key+':'+id;

const STORAGE_KEY=deviceKey('albero_v4');   // the copy of the tree on this device
const cloudOn = () => SUPABASE_URL && SUPABASE_KEY;

// Only a placeholder for running without a cloud. The page is public: family
// data must never be written in this file.
const DEFAULT = {persons:{p1:{id:'p1',name:'Prima persona'}},unions:[],nextP:2,nextU:1};

