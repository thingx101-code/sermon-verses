// Big screen: shows the current verse on a church TV or projector.
//  - "Show on this screen": a full-screen view inside the app, for a phone/tablet mirrored to the TV (AirPlay or HDMI).
//  - "Open a big-screen window": screen.html in its own window (drag it onto the projector); this page stays the
//    operator's console and sends the verse over a BroadcastChannel (same site, same browser, no server needed).
// Hooks into index.html: window.__SV (read the session), SVP.tick() at the end of render(), SVP.btn(c) in each card.
(function(){
const SV=window.__SV;if(!SV||!window.SVDisplay)return;
const $=s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LS={get:k=>{try{return localStorage.getItem(k)}catch(e){return null}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}}};
const BC='BroadcastChannel'in window?new BroadcastChannel('sv-screen'):null;
const P={open:false,used:false,auto:LS.get('sv.scr.mode')!=='pick',theme:LS.get('sv.scr.theme')==='light'?'light':'dark',
 cur:null,page:0,pages:1,ranges:null,blank:false,lastNow:null,had:new Set(),sid:null,item:null,remote:0,sent:'',rvKey:'',stale:new WeakSet(),hideT:0,wake:null};
const TV='<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="4" width="19" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></svg>';

document.head.insertAdjacentHTML('beforeend',`<style id="svp-css">
#svp-btn{min-height:40px;padding:0 10px;display:inline-flex;align-items:center;gap:6px;font-size:14px;font-weight:600}
#svp-btn span{display:none}@media(min-width:560px){#svp-btn span{display:inline}}
#svp-menu{position:fixed;inset:0;z-index:40;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center}
#svp-menu[hidden]{display:none}
#svp-menu .sheet{background:var(--bg);color:var(--ink);width:100%;max-width:560px;border-radius:20px 20px 0 0;padding:18px 18px calc(18px + env(safe-area-inset-bottom));max-height:92vh;overflow:auto}
@media(min-width:600px){#svp-menu{align-items:center}#svp-menu .sheet{border-radius:20px}}
#svp-menu h2{font:600 26px/1.1 Newsreader,Georgia,serif;margin:0 0 4px;display:flex;align-items:center;gap:10px}
#svp-menu h2 button{margin-left:auto;min-height:36px;padding:0 12px;font-size:14px}
#svp-menu .opt{display:block;width:100%;text-align:left;padding:14px 16px;margin:12px 0 0;min-height:0;border-radius:14px;line-height:1.4}
#svp-menu .opt b{display:block;font-size:17px;margin-bottom:2px}
#svp-menu .opt span{font-size:14px;color:var(--mute)}
#svp-menu .opt.main span{color:rgba(255,255,255,.88)}
#svp-menu .set{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:16px 0 0;font-size:15px}
.svp-seg{display:inline-flex;border:1px solid var(--line);border-radius:12px;overflow:hidden;flex:none}
.svp-seg button{border:0;border-radius:0;min-height:38px;font-size:14px;padding:0 12px;background:var(--bg)}
.svp-seg button[aria-pressed=true]{background:var(--ink);color:var(--bg);font-weight:600}
#svp-bar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;background:var(--card);border-radius:14px;padding:6px 8px;margin:0 auto 8px;max-width:760px;font-size:14px}
body.svp-used main{padding-bottom:190px}
#svp-bar[hidden]{display:none}
#svp-bar .what{flex:1 1 140px;color:var(--mute);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding-left:4px}@media(max-width:560px){#svp-bar .what{flex-basis:100%}#svp-bar button{flex:1}}#svp-bar .what b{color:var(--ink)}
#svp-bar button{min-height:38px;padding:0 11px;font-size:14px;border-radius:10px;white-space:nowrap;display:inline-flex;align-items:center;justify-content:center}
.card.svp-on{box-shadow:0 0 0 3px #d9a93f}
.svp-tag{font-size:12px;font-weight:600;color:#1b1400;background:#f0c674;border-radius:6px;padding:2px 7px}
#svp-ov{position:fixed;inset:0;z-index:60;background:#000;touch-action:none;-webkit-user-select:none;user-select:none;--st:env(safe-area-inset-top);--sr:env(safe-area-inset-right);--sb:env(safe-area-inset-bottom);--sl:env(safe-area-inset-left)}
#svp-ov[hidden]{display:none}
#svp-ov .svp-d{position:absolute;inset:0}
#svp-ctl{position:absolute;left:0;right:0;bottom:0;padding:12px 12px calc(12px + env(safe-area-inset-bottom));background:rgba(12,11,10,.94);border-top:1px solid rgba(255,255,255,.1);transition:opacity .25s;font:15px/1.3 Inter,system-ui,sans-serif;color:#fff}
#svp-top{position:absolute;left:0;right:0;top:0;padding:calc(10px + env(safe-area-inset-top)) 16px 10px;background:rgba(12,11,10,.94);border-bottom:1px solid rgba(255,255,255,.1);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:opacity .25s;font:13px/1.3 Inter,system-ui,sans-serif;color:rgba(255,255,255,.8);display:flex;gap:10px;justify-content:space-between}
#svp-ov.idle #svp-ctl,#svp-ov.idle #svp-top{opacity:0;pointer-events:none}
#svp-ov.idle{cursor:none}
#svp-ctl .chips{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;padding:0 0 10px;max-width:900px;margin:0 auto}
#svp-ctl .chips button{flex:none;min-height:36px;border-radius:999px;font-size:14px;padding:0 13px;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.18);color:#fff}
#svp-ctl .chips button.on{background:#f0c674;border-color:#f0c674;color:#1b1400;font-weight:600}
#svp-ctl .row{display:flex;gap:8px;justify-content:center;flex-wrap:nowrap;max-width:900px;margin:0 auto}
#svp-ctl .row button{white-space:nowrap;min-height:52px;min-width:48px;border-radius:14px;background:rgba(40,36,32,.92);border:1px solid rgba(255,255,255,.16);color:#fff;font-size:15px;font-weight:600;padding:0 14px}
#svp-ctl .row .grow{flex:1;max-width:170px}
#svp-ctl .row button[aria-pressed=true]{background:#f0c674;border-color:#f0c674;color:#1b1400}
#svp-ctl .row .x{font-size:20px}
</style>`);

// ---------- what goes on the screen ----------
const sorted=()=>{const S=SV.S();return S?[...S.cards].sort((a,b)=>a.t-b.t):[]};
const byId=id=>{const S=SV.S();return S&&S.cards.find(c=>c.id===id)};
// newest = the "Now" card; guesses still being checked never go on the big screen by themselves
// a verse shown early (it may be corrected by the next words) or found by quote waits 2.5 s before it goes on the TV
// a card that could be one of several references ("Which one?") waits until one is picked, or its reading is heard read aloud
// (one already on the TV stays there if a re-listen makes it unsure later)
const unsure=c=>c.alts&&c.alts.length&&!c.picked&&!c.sure&&c.status!=='ok'&&!P.had.has(c.id);
const newest=()=>{const S=SV.S();let n=null,wait=0;if(S){const t=Date.now()-S.start;for(const c of S.cards){if(c.pending)continue;
 // (an unsure card waits up to 6 s for a pick or for its words to be heard, then its best guess goes up)
 const young=unsure(c)?6000-(t-c.t):(c.early||(c.quoted&&!c.named))?2500-(t-c.t):0;if(young>0){wait=Math.max(wait,young);continue}
 if(!n||c.last>n.last)n=c}}
 if(wait&&!P.settleT)P.settleT=setTimeout(()=>{P.settleT=0;tick()},wait+60);return n};
const ready=c=>c&&c.verses&&c.verses.length&&!P.stale.has(c.verses);
const trOf=c=>c.verses.src||(SV.isES()?'BLM':'BSB');
const itemOf=c=>({id:SV.S().id+'-'+c.id,ref:SV.lbl(c),ch:c.ch,tr:trOf(c),verses:c.verses.map(v=>({c:v.c,v:v.v,t:v.t}))});
const remoteOn=()=>Date.now()-P.remote<7000;
function state(){return{type:'state',item:P.item,blank:P.blank,page:P.page,theme:P.theme,waiting:P.item?'':'Waiting for the first verse…'}}

function tick(){
 const S=SV.S();
 if(S&&S.id!==P.sid){P.sid=S.id;P.had=new Set();P.cur=P.lastNow=null;P.item=null;P.page=0;P.rvKey=''}
 if(S){
  const nw=newest();
  if(nw)P.had.add(nw.id);
  if(nw&&nw.id!==P.lastNow){P.lastNow=nw.id;if(P.auto||P.cur==null){P.cur=nw.id;P.page=0;P.rvKey=''}}
  let c=P.cur!=null&&byId(P.cur);
  if(!c&&P.cur!=null){P.cur=nw?nw.id:null;P.page=0;c=P.cur!=null&&byId(P.cur);if(!c)P.item=null}
  if(c&&ready(c)){
   const it=itemOf(c);if(!P.item||P.item.id!==it.id){P.pages=1;P.ranges=null}
   else if(P.item.ref!==it.ref){P.page=0;P.pages=1;P.ranges=null;P.rvKey=''} // the same card now another reference (put right, or another reading picked): from its first page
   P.item=it;
   // a long passage on several pages: in auto mode, turn the page once its last verse has been read aloud
   const rk=(c.rv||[]).join();
   if(P.auto&&rk!==P.rvKey){P.rvKey=rk;const r=P.ranges&&P.ranges[P.page];if(r&&P.page<P.ranges.length-1&&c.rv.includes(r[1]))P.page++}
  }
 }
 push();
}
function push(force){
 const s=state(),j=JSON.stringify(s);
 if(P.open)D.set(s);
 if(BC&&(force||j!==P.sent)){P.sent=j;try{BC.postMessage(s)}catch(e){}}
 ui();
}
function nav(d){
 const L=sorted();if(!L.length)return;
 let i=L.findIndex(c=>c.id===P.cur);if(i<0){const n=newest();i=n?L.indexOf(n):L.length-1;P.cur=L[i].id;P.page=0;tick();return}
 if(d>0){if(P.page<P.pages-1)P.page++;else if(i<L.length-1){P.cur=L[i+1].id;P.page=0}else return}
 else{if(P.page>0)P.page--;else if(i>0){P.cur=L[i-1].id;P.page=-1}else return}
 P.blank=false;P.rvKey=(byId(P.cur)&&byId(P.cur).rv||[]).join();tick();wakeUI();
}
function show(id){P.cur=id;P.page=0;P.blank=false;P.used=true;const c=byId(id);P.rvKey=(c&&c.rv||[]).join();tick()}
function setBlank(v){P.blank=v==null?!P.blank:v;push();wakeUI()}
function setAuto(v){P.auto=v;LS.set('sv.scr.mode',v?'auto':'pick');if(v){const n=newest();if(n){P.cur=n.id;P.lastNow=n.id;P.page=0}}tick();wakeUI()}
function setTheme(v){P.theme=v;LS.set('sv.scr.theme',v);push()}
function layoutInfo(x){if(!P.item||x.id!==P.item.id)return;P.pages=x.n;P.ranges=x.ranges;if(P.page!==x.page){P.page=x.page;push()}else ui()}

// ---------- the big-screen window (screen.html) ----------
if(BC)BC.onmessage=e=>{const m=e.data||{};
 if(m.type==='hello'||m.type==='here'){const was=remoteOn();P.remote=Date.now();if(m.type==='hello'){P.used=true;push(true)}else try{BC.postMessage({type:'ack'})}catch(e){}if(!was){ui();rerender()}}
 else if(m.type==='bye'){P.remote=0;ui()}
 else if(m.type==='layout')layoutInfo(m);
 else if(m.type==='cmd'){P.remote=Date.now();if(m.cmd==='next')nav(1);else if(m.cmd==='prev')nav(-1);else if(m.cmd==='blank')setBlank()}
};
setInterval(()=>{if(P.used)ui()},2500);
async function openWin(){
 P.used=true;closeMenu();
 const w=window.open('screen.html','svscreen','popup,width=1024,height=576');
 if(!w){alert('Your browser blocked the new window. Allow pop-ups for this site, then try again.');return}
 rerender();
 // two screens (Chrome/Edge): put the window straight onto the other one
 try{if(screen.isExtended&&'getScreenDetails'in window){const d=await getScreenDetails(),o=d.screens.find(s=>s!==d.currentScreen);
  if(o){w.moveTo(o.availLeft,o.availTop);w.resizeTo(o.availWidth,o.availHeight)}}}catch(e){}
}

// ---------- full-screen view inside the app (phone mirrored to a TV) ----------
document.body.insertAdjacentHTML('beforeend',`<div id="svp-ov" hidden role="dialog" aria-label="Big screen"><div class="svp-d"></div>
 <div id="svp-top"><span id="svp-pos"></span><span id="svp-hint">Swipe to change verse</span></div>
 <div id="svp-ctl"><div class="chips" id="svp-chips"></div><div class="row">
  <button class="x" data-k="exit" aria-label="Exit big screen">✕</button><button data-k="prev" aria-label="Previous verse">‹</button>
  <button class="grow" data-k="blank" id="svp-bk">Blank</button><button data-k="next" aria-label="Next verse">›</button>
  <button class="grow" data-k="auto" id="svp-au" aria-label="Show each new verse automatically">Auto</button>
  <button data-k="fs" id="svp-fs" aria-label="Full screen" hidden>⛶</button></div></div></div>
<div id="svp-menu" hidden><div class="sheet" role="dialog" aria-label="Big screen">
 <h2>${TV} Big screen <button data-m="close">Close</button></h2>
 <p class="meta" style="margin:0">Show the current verse large on a church TV or projector.</p>
 <button class="opt main" data-m="here"><b>Show on this screen</b><span>For a TV or projector showing this phone or tablet (AirPlay Screen Mirroring, or an HDMI adapter). Turn it sideways for a bigger picture.</span></button>
 <button class="opt" data-m="win" ${BC?'':'hidden'}><b>Open a big-screen window</b><span>For a computer with a projector: drag the new window onto the projector and click Full screen. This page stays your control screen: tap “Show” on any verse.</span></button>
 <div class="set"><span>New verses</span><span class="svp-seg"><button data-m="auto" aria-pressed="false">Show automatically</button><button data-m="pick" aria-pressed="false">I’ll pick</button></span></div>
 <div class="set"><span>Background</span><span class="svp-seg"><button data-m="dark" aria-pressed="false">Dark</button><button data-m="light" aria-pressed="false">Light</button></span></div>
</div></div>`);
const ov=$('#svp-ov'),D=SVDisplay(ov.querySelector('.svp-d'),layoutInfo);
async function wakeOn(){try{if('wakeLock'in navigator&&!P.wake){P.wake=await navigator.wakeLock.request('screen');P.wake.addEventListener('release',()=>P.wake=null)}}catch(e){}}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&P.open)wakeOn()});
function openOv(){
 P.used=P.open=true;closeMenu();ov.hidden=false;document.documentElement.style.overflow='hidden';
 $('#svp-fs').hidden=!(document.fullscreenEnabled&&ov.requestFullscreen);
 tick();D.refit();wakeOn();wakeUI();rerender();
}
function closeOv(){P.open=false;ov.hidden=true;document.documentElement.style.overflow='';try{document.fullscreenElement&&document.exitFullscreen()}catch(e){}
 try{P.wake&&P.wake.release()}catch(e){}P.wake=null;ui()}
function wakeUI(){if(!P.open)return;ov.classList.remove('idle');clearTimeout(P.hideT);P.hideT=setTimeout(()=>ov.classList.add('idle'),3500)}
ov.addEventListener('click',e=>{const b=e.target.closest('button');
 if(!b){if(ov.classList.contains('idle'))wakeUI();else{clearTimeout(P.hideT);ov.classList.add('idle')}return}
 const k=b.dataset.k;wakeUI();
 if(k==='exit')closeOv();else if(k==='prev')nav(-1);else if(k==='next')nav(1);else if(k==='blank')setBlank();else if(k==='auto')setAuto(!P.auto);
 else if(k==='fs'){try{document.fullscreenElement?document.exitFullscreen():ov.requestFullscreen()}catch(e){}}
 else if(b.dataset.go){show(+b.dataset.go)}
});
let tx=null;
ov.addEventListener('touchstart',e=>{if(!e.target.closest('button,.chips'))tx=[e.touches[0].clientX,e.touches[0].clientY]},{passive:true});
ov.addEventListener('touchend',e=>{if(!tx)return;const t=e.changedTouches[0],dx=t.clientX-tx[0],dy=t.clientY-tx[1];tx=null;
 if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy)*1.5){e.preventDefault();nav(dx<0?1:-1)}});
document.addEventListener('keydown',e=>{
 if(!P.open||e.metaKey||e.ctrlKey||e.altKey)return;const k=e.key;
 if(k==='ArrowRight'||k==='PageDown'||k===' '||k==='ArrowDown'){e.preventDefault();nav(1)}
 else if(k==='ArrowLeft'||k==='PageUp'||k==='ArrowUp'){e.preventDefault();nav(-1)}
 else if(k==='b'||k==='B'||k==='.'){setBlank()}
 else if(k==='Escape'&&!document.fullscreenElement)closeOv();
});

// ---------- the menu, the operator bar, and the cards ----------
const btn=document.createElement('button');btn.id='svp-btn';btn.type='button';btn.setAttribute('aria-label','Big screen for a TV or projector');btn.innerHTML=TV+'<span>Big screen</span>';
const tr=$('#tr');tr.parentNode.insertBefore(btn,tr);
const menu=$('#svp-menu');
btn.onclick=()=>{menu.hidden=false;ui()};
function closeMenu(){menu.hidden=true}
menu.addEventListener('click',e=>{if(e.target===menu)return closeMenu();const b=e.target.closest('button');if(!b)return;const m=b.dataset.m;
 if(m==='close')closeMenu();else if(m==='here')openOv();else if(m==='win')openWin();else if(m==='auto'||m==='pick')setAuto(m==='auto');else if(m==='dark'||m==='light')setTheme(m)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!menu.hidden)closeMenu()});
// (in the bottom bar, so it's always at hand while the cards scroll)
$('#dock').insertAdjacentHTML('afterbegin','<div id="svp-bar" hidden></div>');
const bar=$('#svp-bar');
bar.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const k=b.dataset.k;
 if(k==='prev')nav(-1);else if(k==='next')nav(1);else if(k==='blank')setBlank();else if(k==='auto')setAuto(!P.auto);else if(k==='full')openOv();else if(k==='menu'){menu.hidden=false;ui()}});
$('#cards').addEventListener('click',e=>{const b=e.target.closest('[data-svp]');if(!b)return;show(+b.dataset.svp);if(!remoteOn()&&!P.open)openOv()});
function rerender(){try{SV.render()}catch(e){}}
let barKey='';
function ui(){
 const L=sorted(),i=L.findIndex(c=>c.id===P.cur),on=remoteOn(),lab=P.item?P.item.ref:'';
 menu.querySelectorAll('[data-m=auto],[data-m=pick]').forEach(b=>b.setAttribute('aria-pressed',String((b.dataset.m==='auto')===P.auto)));
 menu.querySelectorAll('[data-m=dark],[data-m=light]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.m===P.theme)));
 // the full-screen view
 if(P.open){
  $('#svp-bk').textContent=P.blank?'Show':'Blank';$('#svp-bk').setAttribute('aria-pressed',String(P.blank));
  $('#svp-au').setAttribute('aria-pressed',String(P.auto));$('#svp-au').textContent=P.auto?'✓ Auto':'Auto';
  $('#svp-pos').textContent=(L.length?(i>=0?i+1:'–')+' of '+L.length:'No verses yet')+(P.blank?' · blank':'')+(P.auto?' · Auto':' · you pick');
  const ck=L.map(c=>c.id+SV.lbl(c)).join()+'|'+P.cur;
  const ch=$('#svp-chips');if(ch.dataset.k!==ck){ch.dataset.k=ck;ch.innerHTML=L.map(c=>`<button data-go="${c.id}" class="${c.id===P.cur?'on':''}">${esc(SV.lbl(c))}</button>`).join('');const a=ch.querySelector('.on');if(a)a.scrollIntoView({block:'nearest',inline:'center'})}
 }
 // the operator bar above the cards
 bar.hidden=!P.used||!SV.S();document.body.classList.toggle('svp-used',!bar.hidden);
 const bk=[on,lab,P.blank,P.auto,P.pages,P.page,P.used].join('|');
 if(!bar.hidden&&bk!==barKey){barKey=bk;
  bar.innerHTML=`<span class="what">${TV.replace('22','16').replace('22','16')} ${on?'Screen window connected':'Big screen'}${lab?` · ${P.blank?'blank (was ':'showing '}<b>${esc(lab)}</b>${P.pages>1?' ('+(P.page+1)+'/'+P.pages+')':''}${P.blank?')':''}`:' · waiting for a verse'}</span>
   <button data-k="prev" aria-label="Previous verse">‹</button><button data-k="blank">${P.blank?'Show':'Blank'}</button><button data-k="next" aria-label="Next verse">›</button>
   <button data-k="auto" aria-pressed="${P.auto}">${P.auto?'✓ Auto':'Auto'}</button>${on?'':`<button data-k="full" aria-label="Full-screen view" title="Full-screen view">${TV.replace(/22/g,'20')}</button>`}<button data-k="menu" aria-label="Big screen options">⋯</button>`}
 // mark the card that's on the screen
 document.querySelectorAll('.card.svp-on').forEach(el=>{if(el.id!=='c'+P.cur||!P.item||!P.used){el.classList.remove('svp-on');const t=el.querySelector('.svp-tag');if(t)t.remove()}});
 const el=P.used&&P.item&&P.cur!=null&&document.getElementById('c'+P.cur);
 if(el){el.classList.add('svp-on');if(!el.querySelector('.svp-tag')){const h=el.querySelector('.h h3');if(h)h.insertAdjacentHTML('afterend',`<span class="svp-tag">${P.blank?'Screen blank':'On screen'}</span>`)}else el.querySelector('.svp-tag').textContent=P.blank?'Screen blank':'On screen'}
}
// a different translation: keep the old text on the screen until the new one has loaded
tr.addEventListener('change',()=>{const S=SV.S();if(S)S.cards.forEach(c=>{if(c.verses)P.stale.add(c.verses)})});

window.SVP={tick,btn:c=>P.used?`<button data-svp="${c.id}">Show on screen</button>`:'',open:openOv,close:closeOv,state:()=>Object.assign(state(),{cur:P.cur,auto:P.auto,pages:P.pages,remote:remoteOn()})};
})();
