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

// ── Which family this page is for ───────────────────────────────
// The plain address is the first family's. Every other family has its own link,
// "?f=" and a random code; a code that was cut short gives null.
const HOME_TREE='famiglia-principale', HOME_NAME='Caramaschi';
const TREE_ID=(f=>f===null?HOME_TREE:/^f-[0-9a-f]{16}$/.test(f)?f:null)(new URLSearchParams(location.search).get('f'));
const familyUrl=(hash='',id=TREE_ID)=>SITE_URL+(id===HOME_TREE?'':'?f='+id)+hash;
// What a family keeps on this device. The first family's names never change, so
// the devices already let in stay in.
const deviceKey=(key,id=TREE_ID)=>id===HOME_TREE?key:key+':'+id;

const STORAGE_KEY=deviceKey('albero_v4');   // the copy of the tree on this device
const cloudOn = () => SUPABASE_URL && SUPABASE_KEY;

// Only a placeholder for running without a cloud. The page is public: family
// data must never be written in this file.
const DEFAULT = {persons:{p1:{id:'p1',name:'Prima persona'}},unions:[],nextP:2,nextU:1};

