// ════════════════════════════════════════════════════════════════
//  ☁️  CONFIGURAZIONE CONDIVISIONE (SUPABASE)
//  ────────────────────────────────────────────────────────────────
//  Per far vedere a TUTTI lo stesso albero, incolla qui sotto i due
//  valori del tuo progetto Supabase gratuito (istruzioni a parte).
//  Finché restano vuoti, l'albero si salva solo su questo dispositivo.
// ════════════════════════════════════════════════════════════════
const SUPABASE_URL = "https://czvjsuhsubhffostxhwm.supabase.co";
const SUPABASE_KEY = "sb_publishable_YmM2LwI6NLv8uCNHzgs38Q_ViAqSH7O";
const TREE_ID      = "famiglia-principale"; // nome dell'albero (lascia così)

const STORAGE_KEY = 'albero_v4'; // chiave per il salvataggio locale di riserva
const cloudOn = () => SUPABASE_URL && SUPABASE_KEY;

// Only a placeholder for running without a cloud. The page is public: family
// data must never be written in this file.
const DEFAULT = {persons:{p1:{id:'p1',name:'Prima persona'}},unions:[],nextP:2,nextU:1};

