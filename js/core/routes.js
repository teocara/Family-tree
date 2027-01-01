// the browser's back/forward buttons open and close these pages too
window.addEventListener('hashchange',()=>{
  if(document.body.classList.contains('locked')) return;
  if(location.hash===VIDEO_HASH){ if(!videoOpen()) openVideo(); return; }  // on top of the page it was opened from
  closeVideo();
  if(location.hash===STATS_HASH){ closeStory(); if(!statsOpen()) openStats(); } else closeStats();
  if(location.hash===STORY_HASH){ if(!storyOpen()) openStory(); } else closeStory();
  if(location.hash===BOND_HASH){ if(!bondOpen()) openBond(); } else closeBond();
  const p=location.hash.slice(1);
  if(PAGES[p]){ if(page!==p) openPage(p); } else closePage();
});

