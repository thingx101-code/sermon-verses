// Big-screen display: one passage, reference + text, as large as it fits, for a church TV or projector.
// Shared by the in-app full-screen view (presenter.js) and the separate big-screen window (screen.html).
(function(){
const CSS=`
.svd{position:relative;width:100%;height:100%;overflow:hidden;background:#000;color:#f7f2ea;font-family:Newsreader,Georgia,'Times New Roman',serif;-webkit-font-smoothing:antialiased;--h:1vh;--w:1vw;--u:1vh;--acc:#f0c674}
.svd.svd-light{background:#fbf8f2;color:#15110e;--acc:#a3192f}
.svd-box{position:absolute;inset:0;display:flex;flex-direction:column;padding:calc(var(--u)*6 + var(--st,0px)) calc(var(--w)*5.5 + var(--sr,0px)) calc(var(--u)*4.5 + var(--sb,0px)) calc(var(--w)*5.5 + var(--sl,0px));transition:opacity .28s ease}
.svd-out .svd-box,.svd-blank .svd-box,.svd-blank .svd-wait,.svd-none .svd-box{opacity:0}
.svd-ref{flex:none;font-weight:600;font-size:calc(var(--u)*7.2);line-height:1.08;color:var(--acc);letter-spacing:.005em;margin:0 0 calc(var(--u)*2.6)}
.svd-txt{flex:1;min-height:0;overflow:hidden;display:flex;flex-direction:column;justify-content:center}
.svd-in{line-height:1.3;font-weight:400;overflow-wrap:break-word;text-wrap:pretty;font-optical-sizing:auto}
.svd-in sup{font:600 .46em/1 Inter,system-ui,sans-serif;color:var(--acc);opacity:.8;vertical-align:.72em;margin:0 .22em 0 .06em}
.svd-in .svd-v:first-child sup{margin-left:0}
.svd-foot{flex:none;display:flex;justify-content:space-between;gap:1em;margin-top:calc(var(--u)*2.4);font:500 calc(var(--u)*2.3)/1.2 Inter,system-ui,sans-serif;opacity:.5;letter-spacing:.02em}
.svd-wait{position:absolute;left:0;right:0;bottom:calc(var(--u)*7);text-align:center;font:500 calc(var(--u)*2.6)/1.4 Inter,system-ui,sans-serif;opacity:.4;padding:0 6vw;transition:opacity .28s}
.svd:not(.svd-none) .svd-wait{display:none}
@media(prefers-reduced-motion:reduce){.svd-box,.svd-wait{transition:none}}`;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const NAMES={BSB:'Berean Standard Bible',BLM:'Biblia Libre para el Mundo',RV1909:'Reina-Valera 1909'};
const hash=s=>{let h=0;for(let i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))|0;return h};
function addCSS(){if(document.getElementById('svd-css'))return;const s=document.createElement('style');s.id='svd-css';s.textContent=CSS;document.head.appendChild(s)}

// root: an element filling the screen. onLayout({id,n,ranges,page}) says how many pages the passage needed.
window.SVDisplay=function(root,onLayout){
 addCSS();root.classList.add('svd','svd-none');
 root.innerHTML='<div class="svd-box"><div class="svd-txt"><div class="svd-ref"></div><div class="svd-in"></div></div><div class="svd-foot"><span class="svd-tr"></span><span class="svd-pg"></span></div></div><div class="svd-wait"></div>';
 const q=s=>root.querySelector(s),ref=q('.svd-ref'),txt=q('.svd-txt'),inn=q('.svd-in'),tr=q('.svd-tr'),pg=q('.svd-pg'),wait=q('.svd-wait');
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 let st={},key='',shown=null,page=0,curP=0,shownKey='',timer=0,pcache={k:'',pages:null};
 const vHTML=(it,a,b)=>{let o='';for(let i=a;i<b;i++){const v=it.verses[i];o+=`<span class="svd-v"><sup>${v.c!==it.ch?v.c+':':''}${v.v}</sup>${esc(v.t)}</span> `}return o};
 const fits=()=>ref.offsetHeight+gap()+inn.scrollHeight<=txt.clientHeight+1&&inn.scrollWidth<=txt.clientWidth+1;
 const gap=()=>parseFloat(getComputedStyle(ref).marginBottom)||0;
 function sizes(){const W=root.clientWidth||innerWidth,H=root.clientHeight||innerHeight;
  // max: a short verse; min: still readable from the back of the room (a longer passage gets more pages instead)
  return{W,H,max:Math.min(H*.115,W*(H>W*1.2?.092:.075)),min:Math.max(15,Math.min(H*.05,W*.058)),floor:Math.max(12,Math.min(H*.03,W*.04))}}
 function best(lo,hi){inn.style.fontSize=hi+'px';if(fits())return hi;let a=lo,b=hi;
  for(let k=0;k<14&&b-a>.5;k++){const m=(a+b)/2;inn.style.fontSize=m+'px';if(fits())a=m;else b=m}inn.style.fontSize=a+'px';return a}
 function paginate(it,z){
  const n=it.verses.length,out=[];inn.style.fontSize=z.min+'px';inn.innerHTML=vHTML(it,0,n);if(fits())return[[0,n]];
  let s=0;while(s<n){let e=s+1;while(e<n){inn.innerHTML=vHTML(it,s,e+1);if(!fits())break;e++}out.push([s,e]);s=e}
  return out}
 function layout(){
  if(!root.clientWidth||!root.clientHeight)return; // hidden: laid out when shown
  const z=sizes(),u=Math.min(z.H,z.W*.9)/100;
  root.style.setProperty('--h',z.H/100+'px');root.style.setProperty('--w',z.W/100+'px');root.style.setProperty('--u',u+'px');
  const it=shown;root.classList.toggle('svd-none',!it);
  wait.textContent=st.waiting||'';
  if(!it){inn.innerHTML='';ref.textContent='';tr.textContent='';pg.textContent='';return}
  ref.textContent=it.ref;tr.textContent=NAMES[it.tr]||it.tr||'';
  const pk=shownKey+'|'+z.W+'x'+z.H;
  if(pcache.k!==pk){pcache={k:pk,pages:paginate(it,z)}}
  const P=pcache.pages,n=P.length,p=curP=page<0?n-1:Math.min(page,n-1);
  inn.innerHTML=vHTML(it,P[p][0],P[p][1]);best(z.floor,z.max);
  pg.textContent=n>1?(p+1)+' / '+n:'';
  if(onLayout)onLayout({id:it.id,n,page:p,ranges:P.map(([a,b])=>[it.verses[a].v,it.verses[b-1].v])});
 }
 function set(s){
  st=s||{};root.classList.toggle('svd-light',st.theme==='light');root.classList.toggle('svd-blank',!!st.blank);
  const it=st.item&&st.item.verses&&st.item.verses.length?st.item:null;
  const k=it?it.id+'|'+hash(it.ref+'|'+it.tr+'|'+it.verses.map(v=>v.c+':'+v.v+' '+v.t).join('\n')):'none',want=st.page||0;
  if(k===key){
   const n=pcache.pages?pcache.pages.length:1;
   if(!it){layout();return}if((want<0?n-1:Math.min(want,n-1))===curP)return}
  const had=!!shown&&!root.classList.contains('svd-blank');key=k;clearTimeout(timer);
  const go=()=>{shown=it;shownKey=k;page=st.page||0;layout();root.classList.remove('svd-out')};
  if(had&&!reduce.matches){root.classList.add('svd-out');timer=setTimeout(go,290)}else go();
 }
 let rt=0;const refit=()=>{clearTimeout(rt);rt=setTimeout(layout,120)};
 addEventListener('resize',refit);addEventListener('orientationchange',refit);
 if(window.visualViewport)visualViewport.addEventListener('resize',refit);
 if(document.fonts&&document.fonts.ready)document.fonts.ready.then(layout);
 return{set,refit:layout};
};
})();
