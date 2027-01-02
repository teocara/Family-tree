// ════════════════════════════════════════════════════════════════
//  CONSTANTS
// ════════════════════════════════════════════════════════════════
const CW=200, CH=76, GAP=16;          // card width/height, partner gap (tight)
const COL=CW+40;                       // horizontal slot per person
const ROW=210;                         // vertical distance per generation

// ════════════════════════════════════════════════════════════════
//  STATE
// ════════════════════════════════════════════════════════════════
let data=null, dirty=false, selId=null, editId=null, addCtx=null, pos={};
let page=null, places=null, news=null, newsAt=null, seenAt=null; // Novità, Ricordi, Mappa
const SEEN_KEY=deviceKey('albero_novita');
try{ seenAt=localStorage.getItem(SEEN_KEY); }catch(_){}
let remoteUpdatedAt=null; // updated_at of the version we last loaded/saved — used to detect conflicting saves
let scale=.8, panX=80, panY=60, moved=false;

const wrap=document.getElementById('wrap');
const inner=document.getElementById('inner');
const svg=document.getElementById('svg');
const quickbar=document.getElementById('quickbar');

// ════════════════════════════════════════════════════════════════
//  HELPERS — relationship queries
// ════════════════════════════════════════════════════════════════
function unionsWithPartner(pid){return data.unions.filter(u=>u.partners.includes(pid));}
function unionAsChild(pid){return data.unions.find(u=>u.children.includes(pid))||null;}
function partnerOf(pid){
  for(const u of data.unions){
    if(u.partners.includes(pid)) {
      const other=u.partners.find(x=>x!==pid);
      if(other) return other;
    }
  }
  return null;
}

