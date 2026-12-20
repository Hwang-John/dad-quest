// 아빠 출산 준비 퀘스트 · 앱 로직
(()=>{
'use strict';
const $=i=>document.getElementById(i);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dOf=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const today=()=>{const n=new Date();return new Date(n.getFullYear(),n.getMonth(),n.getDate())};
const ymd=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const days=s=>Math.round((dOf(s)-today())/864e5);
const ORDER=['j11','j25','f8','f22','m8','due','after'];

const BASE=[];
for(const c of CATS)c.items.forEach((t,i)=>{const [title,o]=t.split('@');BASE.push({id:c.id+(i+1),title,cat:c.id,dl:o||c.dl,bonus:!!c.bonus,n:BASE.length})});

let S={m:{},custom:{},checks:{}};
let cat='all',filt='todo',openMemo=new Set(),pend=false;
let sb=null,ME=null,HID=null,ROLE=null,HH=null,chan=null;
const setSync=t=>{$('sync').textContent=t};
const fail=e=>{console.error(e);toast('저장하지 못했어요. 다시 시도해 주세요');reload()};
function put(col,id,val){
  if(val==null)delete S[col][id];else S[col][id]=val;
  if(!sb||!HID)return;
  let p;
  if(col==='m'){
    p=val==null?sb.from('mission_state').delete().eq('household_id',HID).eq('mission_id',id)
      :sb.from('mission_state').upsert({household_id:HID,mission_id:id,done:!!val.d,done_at:val.d&&val.t?new Date(val.t).toISOString():null,memo:val.memo?String(val.memo).slice(0,2000):null,flag:!!val.f},{onConflict:'household_id,mission_id'});
  }else if(col==='custom'){
    const uid=id.slice(2);
    p=val==null?sb.from('custom_missions').delete().eq('household_id',HID).eq('id',uid)
      :sb.from('custom_missions').insert({id:uid,household_id:HID,title:val.title,cat:val.cat,dl:val.dl});
  }else{
    p=val==null?sb.from('weekly_checks').delete().eq('household_id',HID).eq('week',id)
      :sb.from('weekly_checks').upsert({household_id:HID,week:id},{onConflict:'household_id,week'});
  }
  p.then(r=>{if(r.error)fail(r.error)},fail);
}
async function loadAll(){
  const [a,b,c]=await Promise.all([
    sb.from('mission_state').select('mission_id,done,done_at,memo,flag').eq('household_id',HID),
    sb.from('custom_missions').select('id,title,cat,dl').eq('household_id',HID).order('created_at'),
    sb.from('weekly_checks').select('week,checked_at').eq('household_id',HID)]);
  if(a.error||b.error||c.error)throw a.error||b.error||c.error;
  const m={};for(const r of a.data)m[r.mission_id]={d:r.done,t:r.done_at?Date.parse(r.done_at):null,memo:r.memo||'',f:r.flag};
  const cu={};for(const r of b.data)cu['u:'+r.id]={title:r.title,cat:r.cat,dl:r.dl};
  const ch={};for(const r of c.data)ch[r.week]={t:Date.parse(r.checked_at)};
  S={m,custom:cu,checks:ch};
}
let rt;function reload(){clearTimeout(rt);rt=setTimeout(async()=>{try{await loadAll();renderAll()}catch(e){console.error(e)}},350)}
const all=()=>BASE.concat(Object.entries(S.custom).map(([id,v],k)=>({id,title:v.title,cat:v.cat,dl:v.dl||CATS.find(c=>c.id===v.cat)?.dl||'j25',custom:true,bonus:true,n:9999+k})));
const isDone=id=>!!S.m[id]?.d;
const xpOf=q=>q.bonus?15:10;
const stats=()=>{const L=all();let xp=0;for(const q of L)if(isDone(q.id))xp+=xpOf(q);xp+=Object.keys(S.checks).length*20;return{L,xp}};
function level(xp){let i=0;while(i<LV.length-1&&xp>=LV[i+1][0])i++;const cur=LV[i][0],nx=LV[i+1]?.[0];return{n:i+1,name:LV[i][1],pct:nx?((xp-cur)/(nx-cur))*100:100,left:nx?nx-xp:0,nextName:LV[i+1]?.[1]}}
const isLate=q=>q.dl&&DL[q.dl]&&!isDone(q.id)&&days(DL[q.dl])<0;

function renderHero(){
  const dd=days(DL.due),g=280-dd;
  $('dd').textContent=dd>0?'D-'+dd:dd===0?'D-DAY':'D+'+(-dd);
  $('wk').textContent=g<=280?`임신 ${Math.floor(g/7)}주 ${g%7}일 · ${Math.floor(g/7)+1}주차`:'우리 아기가 태어났어요';
  const {L,xp}=stats(),lv=level(xp);
  $('lvn').textContent=lv.n;$('lvt').textContent=lv.name;$('lvbar').style.width=lv.pct+'%';$('xpn').textContent=xp;
  $('lvnext').textContent=lv.left?`${lv.left}XP 더 모으면 '${lv.nextName}'`:'최고 레벨 달성!';
  let nextFound=false,h='';
  for(const [k,lab] of MS){
    const qs=L.filter(q=>q.dl===k),dn=qs.filter(q=>isDone(q.id)).length,pc=qs.length?Math.round(dn/qs.length*100):0,dk=days(DL[k]);
    const ok=qs.length&&dn===qs.length;let cls=ok?'ok':'';
    if(!ok&&!nextFound&&k!=='due'&&dk>=0){cls+=' cur';nextFound=true}
    if(dk<0)cls+=' past';
    if(k==='due')cls+=' due';
    const [,m,d]=DL[k].split('-');
    h+=`<div class="ms ${cls}"><span class="d">${+m}/${+d} · ${dk>0?'D-'+dk:dk===0?'오늘':'지남'}</span><span class="l">${lab}</span>${k==='due'?'<span class="p">우리 아기 만나는 날</span>':`<span class="p"><span class="pb"><i style="width:${pc}%"></i></span>${ok?'완료':pc+'%'}</span>`}</div>`;
  }
  $('road').innerHTML=h;
}
function renderNext(){
  const L=all();
  const nk=MS.find(([k])=>k!=='due'&&days(DL[k])>=0&&L.some(q=>q.dl===k&&!isDone(q.id)))||MS.find(([k])=>days(DL[k])>=0);
  if(!nk)return;
  const k=nk[0],left=L.filter(q=>q.dl===k&&!isDone(q.id)).length,dk=days(DL[k]),[,m,d]=DL[k].split('-');
  $('nxd').innerHTML=(dk===0?'D-DAY':'D-'+dk)+'<small>'+(+m)+'/'+(+d)+'</small>';
  $('nx').textContent=k==='due'?'출산예정일까지':`${nk[1]} 마감까지`;
  const late=L.filter(isLate).length;
  $('nxs').textContent=(k==='due'?'마지막 준비를 점검해요':`남은 미션 ${left}개`)+(late?` · 마감 지난 미션 ${late}개`:'');
}

function ring(p,on){const r=9,c=2*Math.PI*r;return `<svg class="ring" viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="${r}" fill="none" stroke="currentColor" stroke-opacity=".2" stroke-width="4"/><circle cx="13" cy="13" r="${r}" fill="none" stroke="${on?'#ffc94a':'currentColor'}" stroke-width="4" stroke-dasharray="${c*p} ${c}" transform="rotate(-90 13 13)" stroke-linecap="round"/></svg>`}
function renderChips(){
  const L=all();
  const mk=(id,name,qs)=>{const dn=qs.filter(q=>isDone(q.id)).length;return `<button class="chip" data-c="${id}" aria-pressed="${cat===id}">${ring(qs.length?dn/qs.length:0,cat===id)}${name}<small>${dn}/${qs.length}</small></button>`};
  $('chips').innerHTML=mk('all','전체',L)+CATS.map(c=>mk(c.id,c.name,L.filter(q=>q.cat===c.id))).join('');
  const dn=L.filter(q=>isDone(q.id)).length;$('allcnt').textContent=`${L.length}개 중 ${dn}개 클리어`;
}
const IC={flag:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 21V4h11l-2 4 2 4H5"/></svg>',flagOn:'<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 21V4h11l-2 4 2 4H5"/></svg>',ck:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7"/></svg>',chev:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>'};
const dlLabel=dl=>{if(!DL[dl])return '출산 후';const [,m,d]=DL[dl].split('-'),dk=days(DL[dl]);return `${+m}/${+d}까지${dk>=0&&dk<=14?' · D-'+dk:''}`};
function row(q,ctx){
  const st=S.m[q.id]||{},d=!!st.d,late=isLate(q),c=CATS.find(x=>x.id===q.cat),key=ctx+q.id,open=openMemo.has(key);
  const memo=st.memo||'',inf=INFO[q.id];
  const pr=typeof PROD!=='undefined'?PROD[q.id]:null;
  const prodHtml=pr?`<div class="prod"><div class="ih"><span class="st" style="background:var(--teal2)">추천 제품</span>맘맘 국민템 랭킹 · ${PROD_CHECKED} 확인</div>${pr.p.length?`<ul class="plist">${pr.p.map(r=>`<li><span class="pk">${esc(r[0])}</span><b>${esc(r[1])}</b>${r[2]?`<span class="pp">${esc(r[2])}</span>`:''}${r[3]?`<small>${esc(r[3])}</small>`:''}</li>`).join('')}</ul>`:''}<p class="ptip">${esc(pr.tip)}</p>${pr.src.length?`<div class="srcs">${pr.src.map(k=>`<a href="${PSRC[k][1]}" target="_blank" rel="noopener noreferrer">${esc(PSRC[k][0])} ↗</a>`).join('')}</div>`:''}</div>`:'';
  const infoHtml=inf?`<div class="info"><div class="ih"><span class="st" style="background:${ST[inf.s][1]}">${ST[inf.s][0]}</span>${CHECKED} 확인</div><ul>${inf.t.map(x=>`<li>${esc(x)}</li>`).join('')}</ul><div class="srcs">${inf.src.map(k=>`<a href="${SRC[k][1]}" target="_blank" rel="noopener">${esc(SRC[k][0])} ↗</a>`).join('')}</div></div>`:'';
  return `<li class="q${d?' done':''}${late?' late':''}" data-id="${q.id}" data-k="${key}">
<button class="ck" data-a="ck" aria-label="${esc(q.title)} ${d?'완료 취소':'완료하기'}" aria-pressed="${d}">${IC.ck}</button>
<button class="body" data-a="memo" aria-expanded="${open}"><span class="tt">${esc(q.title)}</span><span class="meta">${ctx!=='l'&&c?`<span>${c.name}</span>`:''}<span class="tag${late?' late':''}">${late?'마감 지남 · ':''}${dlLabel(q.dl)}</span>${inf?`<span class="st" style="background:${ST[inf.s][1]}">${ST[inf.s][0]}</span>`:''}${pr?'<span class="tag bonus">추천 제품</span>':''}${q.bonus?`<span class="tag bonus">${q.custom?'내가 추가':'추가 제안'} +15</span>`:''}${st.f?'<span class="tag flag">상의 필요</span>':''}${memo?'<span class="tag">메모</span>':''}</span></button>
<div class="acts"><button class="ib" data-a="flag" aria-pressed="${!!st.f}" aria-label="아내와 상의 필요 표시">${st.f?IC.flagOn:IC.flag}</button><button class="ib" data-a="memo" aria-expanded="${open}" aria-label="자세히 보기">${IC.chev}</button></div>
<div class="memo${open?' open':''}">${prodHtml}${infoHtml}<label for="t-${key}">내 메모</label><textarea id="t-${key}" data-a="memo-t" placeholder="${esc(c?.ph||'메모')}">${esc(memo)}</textarea><div class="row"><span>입력하면 자동 저장돼요</span>${q.custom?'<button class="del" data-a="del">이 미션 삭제</button>':''}</div></div>
</li>`;
}
const sortQ=(a,b)=>ORDER.indexOf(a.dl)-ORDER.indexOf(b.dl)||a.n-b.n;
function renderLists(){
  if(document.activeElement?.dataset?.a==='memo-t'){pend=true;return}
  pend=false;
  const L=all(),ok=q=>filt==='all'||(filt==='todo'&&!isDone(q.id))||(filt==='done'&&isDone(q.id))||(filt==='flag'&&S.m[q.id]?.f)||(filt==='info'&&INFO[q.id])||(filt==='prod'&&typeof PROD!=='undefined'&&PROD[q.id]);
  $('focus').innerHTML=L.filter(q=>!isDone(q.id)&&q.dl!=='after').sort(sortQ).slice(0,4).map(q=>row(q,'f')).join('')||'<li class="empty"><b>지금 급한 미션이 없어요</b>출산 전 준비를 모두 끝냈어요!</li>';
  let h='';
  for(const c of CATS){
    if(cat!=='all'&&cat!==c.id)continue;
    const all_=L.filter(q=>q.cat===c.id),qs=all_.filter(ok).sort(sortQ);
    if(!qs.length)continue;
    h+=`<div class="catHead"><i class="dot"${c.bonus?' style="background:var(--sun)"':''}></i><h3>${c.name}</h3><span class="cnt">${all_.filter(q=>isDone(q.id)).length}/${all_.length}</span></div><p class="hint">${c.hint}</p><ul class="list">${qs.map(q=>row(q,'l')).join('')}</ul>`;
  }
  const msg={todo:['모두 클리어!','이 카테고리의 미션을 다 끝냈어요.'],flag:['상의할 미션이 없어요','깃발을 누르면 여기에 모여요.'],done:['아직 클리어한 미션이 없어요','첫 미션을 클리어해 보세요!'],info:['정책 정보가 있는 미션이 없어요',''],prod:['추천 제품이 있는 미션이 없어요',''],all:['미션이 없어요','']}[filt];
  $('lists').innerHTML=h||`<div class="empty"><b>${msg[0]}</b>${msg[1]}</div>`;
  const P=L.filter(q=>q.cat==='h').sort(sortQ);
  $('planlist').innerHTML=P.map(q=>row(q,'p')).join('');
  $('plancnt').textContent=`${P.filter(q=>isDone(q.id)).length}/${P.length} 클리어`;
}
function weekends(){const out=[];let d=dOf('2026-12-19');const end=dOf('2027-04-10');while(d<=end){out.push(ymd(d));d=new Date(d.getFullYear(),d.getMonth(),d.getDate()+7)}return out}
const thisSat=()=>{const t=today(),w=t.getDay(),diff=w===0?-1:6-w;return ymd(new Date(t.getFullYear(),t.getMonth(),t.getDate()+diff))};
function renderLog(){
  const ws=weekends(),cur=thisSat();
  $('weeks').innerHTML=ws.map(w=>{const [,m,d]=w.split('-');return `<button class="wkb${S.checks[w]?' on':''}${w===cur?' now':''}" data-w="${w}" ${w>cur?'disabled':''} aria-pressed="${!!S.checks[w]}" aria-label="${+m}월 ${+d}일 주말 점검"><b>${+m}/${+d}</b>${S.checks[w]?'완료':w===cur?'이번 주':''}</button>`}).join('');
  const did=!!S.checks[cur],n=Object.keys(S.checks).length;
  $('wkbtn').textContent=did?'이번 주말 점검 완료!':'이번 주말 점검 완료 +20XP';
  $('wkbtn').classList.toggle('did',did);
  let streak=0;for(const w of ws.filter(w=>w<=cur).reverse()){if(S.checks[w])streak++;else if(w!==cur)break}
  $('wkinfo').textContent=`연속 ${streak}주`;
  const L=all();
  $('s1').textContent=L.filter(q=>isDone(q.id)).length;$('s2').textContent=n;$('s3').textContent=Object.values(S.m).filter(v=>v.memo).length;
}
function badges(){
  const L=all(),n=L.filter(q=>isDone(q.id)).length,ch=Object.keys(S.checks).length;
  const cs=CATS.map(c=>{const qs=L.filter(q=>q.cat===c.id);return{t:c.name,on:qs.length&&qs.every(q=>isDone(q.id)),m:c.name[0]}});
  const myDone=Object.keys(S.custom).some(k=>isDone(k));
  return [{t:'첫 미션 클리어',on:n>=1,m:'1'},{t:'미션 30개',on:n>=30,m:'30'},{t:'미션 60개',on:n>=60,m:'60'},{t:'주말 점검 4회',on:ch>=4,m:'4'},{t:'스스로 찾은 미션',on:myDone,m:'+'},...cs,{t:'모든 미션 클리어',on:n===L.length,m:'★'}];
}
let lastBadges=null;
function renderBadges(){
  const B=badges();$('bdg').innerHTML=B.map(b=>`<div class="b${b.on?' on':''}"><div class="m">${esc(b.m)}</div>${esc(b.t)}</div>`).join('');
  const on=B.filter(b=>b.on).map(b=>b.t);$('bcnt').textContent=`${on.length}/${B.length}`;
  if(lastBadges){const nw=on.filter(t=>!lastBadges.includes(t));if(nw.length){setTimeout(()=>{toast('배지 획득: '+nw[0]);burst(140)},900)}}
  lastBadges=on;
}
function renderAll(){renderHero();renderNext();renderChips();renderLists();renderLog();renderBadges()}

let tt;function toast(m){const e=$('toast');e.textContent=m;e.classList.add('show');clearTimeout(tt);tt=setTimeout(()=>e.classList.remove('show'),2000)}
const cv=$('fx'),cx=cv.getContext('2d');let P=[],raf=0;
const RM=matchMedia('(prefers-reduced-motion: reduce)').matches;
function burst(n=70,x=innerWidth/2,y=innerHeight*.5){
  if(RM)return;cv.width=innerWidth;cv.height=innerHeight;
  const cols=['#ffc94a','#ef4f6c','#22a06b','#3fa3b0','#ffffff'];
  for(let i=0;i<n;i++){const a=Math.random()*Math.PI*2,s=3+Math.random()*7;P.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s-5,c:cols[i%5],r:3+Math.random()*4,l:60+Math.random()*30})}
  if(!raf)raf=requestAnimationFrame(tick);
}
function tick(){cx.clearRect(0,0,cv.width,cv.height);P=P.filter(p=>p.l>0);for(const p of P){p.x+=p.vx;p.y+=p.vy;p.vy+=.25;p.vx*=.98;p.l--;cx.globalAlpha=Math.min(1,p.l/30);cx.fillStyle=p.c;cx.fillRect(p.x,p.y,p.r,p.r*1.6)}raf=P.length?requestAnimationFrame(tick):0;if(!raf)cx.clearRect(0,0,cv.width,cv.height)}

const MSG=['미션 클리어!','좋아요, 아빠!','한 걸음 더 가까워졌어요','완벽해요!','준비 착착!'];
const M=document.querySelector('main');
M.addEventListener('click',e=>{
  const b=e.target.closest('[data-a]');if(!b||b.dataset.a==='memo-t')return;const li=b.closest('.q'),id=li?.dataset.id,key=li?.dataset.k;if(!id)return;
  const st={...(S.m[id]||{})},a=b.dataset.a,q=all().find(x=>x.id===id);
  if(a==='ck'){
    const before=level(stats().xp).n;
    st.d=!st.d;st.t=st.d?Date.now():null;put('m',id,st);
    if(st.d){const r=b.getBoundingClientRect();burst(60,r.left+r.width/2,r.top+r.height/2);toast(`${MSG[Math.floor(Math.random()*MSG.length)]} +${xpOf(q)}XP`)}
    renderAll();
    if(st.d)document.querySelectorAll(`.q[data-id="${id}"]`).forEach(x=>x.classList.add('pop'));
    const now=level(stats().xp).n;
    if(now>before)setTimeout(()=>{toast(`레벨 업! Lv${now} ${LV[now-1][1]}`);burst(160)},700);
  }
  if(a==='flag'){st.f=!st.f;put('m',id,st);renderAll();if(st.f)toast('아내와 상의할 미션에 담았어요')}
  if(a==='memo'){openMemo.has(key)?openMemo.delete(key):openMemo.add(key);const o=openMemo.has(key);li.querySelector('.memo').classList.toggle('open',o);li.querySelectorAll('[data-a=memo]').forEach(x=>x.setAttribute('aria-expanded',o))}
  if(a==='del'){put('custom',id,null);put('m',id,null);renderAll()}
});
const mt={};
M.addEventListener('input',e=>{
  if(e.target.dataset.a!=='memo-t')return;const id=e.target.closest('.q').dataset.id,v=e.target.value;
  S.m[id]={...(S.m[id]||{}),memo:v};clearTimeout(mt[id]);mt[id]=setTimeout(()=>{put('m',id,S.m[id])},600);
});
M.addEventListener('focusout',()=>setTimeout(()=>{if(pend&&document.activeElement?.dataset?.a!=='memo-t')renderAll()},50));
$('chips').addEventListener('click',e=>{const b=e.target.closest('[data-c]');if(!b)return;cat=b.dataset.c;renderChips();renderLists()});
$('filters').addEventListener('click',e=>{const b=e.target.closest('[data-f]');if(!b)return;filt=b.dataset.f;for(const x of $('filters').children)x.setAttribute('aria-pressed',x===b);renderLists()});
$('addc').innerHTML=CATS.map(c=>`<option value="${c.id}">${c.name}</option>`).join('');
$('addf').addEventListener('submit',e=>{e.preventDefault();const t=$('addt').value.trim();if(!t)return;const c=$('addc').value,id='u:'+crypto.randomUUID();
  put('custom',id,{title:t.slice(0,120),cat:c,dl:CATS.find(x=>x.id===c).dl});$('addt').value='';toast('새 미션 등록!');renderAll()});
$('wkbtn').addEventListener('click',()=>{const w=thisSat();if(S.checks[w])return;put('checks',w,{t:Date.now()});toast('주말 점검 완료! +20XP');burst(90);renderAll()});
$('weeks').addEventListener('click',e=>{const b=e.target.closest('[data-w]');if(!b||b.disabled)return;const w=b.dataset.w;put('checks',w,S.checks[w]?null:{t:Date.now()});renderAll()});

const TABS=['quest','plan','policy','log'];
function show(t,push){
  if(!TABS.includes(t))t='quest';
  document.querySelectorAll('.tab').forEach(b=>b.setAttribute('aria-selected',b.dataset.t===t));
  TABS.forEach(x=>$('v-'+x).classList.toggle('on',x===t));
  if(push&&location.hash!=='#'+t){try{history.replaceState(null,'','#'+t)}catch(e){location.hash=t}}
}
document.querySelector('.tabs').addEventListener('click',e=>{const b=e.target.closest('[data-t]');if(!b)return;show(b.dataset.t,true);const y=document.querySelector('.tabs').getBoundingClientRect();if(innerWidth>700&&y.top<=0)window.scrollTo({top:document.querySelector('.hero').offsetHeight,behavior:'instant'});else if(innerWidth<=700)window.scrollTo({top:0,behavior:'instant'})});
addEventListener('hashchange',()=>show(location.hash.slice(1)));
$('gopol').addEventListener('click',()=>{filt='info';cat='all';for(const x of $('filters').children)x.setAttribute('aria-pressed',x.dataset.f==='info');renderChips();renderLists();show('quest',true);$('chips').scrollIntoView({block:'start'})});


// ---------------- 로그인 · 가족 공간 ----------------
const GV=['loading','config','login','signup','reset','newpw','house'];
function gview(v){GV.forEach(x=>$('g-'+x).classList.toggle('on',x===v));$('app').hidden=true;$('gate').hidden=false;gmsg('');const f=$('g-'+v).querySelector('input');if(f&&innerWidth>700)f.focus()}
function gmsg(t,ok){const e=$('gmsg');e.textContent=t||'';e.className='gmsg'+(t?(ok?' ok':' err'):'')}
const KO=e=>{const m=(e&&(e.message||e.error_description))||'';
  if(/[가-힣]/.test(m))return m;
  if(/Invalid login credentials/i.test(m))return '이메일 또는 비밀번호가 맞지 않아요.';
  if(/Email not confirmed/i.test(m))return '메일함에서 인증 링크를 먼저 눌러 주세요.';
  if(/already registered|already exists/i.test(m))return '이미 가입된 이메일이에요. 로그인해 주세요.';
  if(/rate limit|too many|security purposes/i.test(m))return '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.';
  if(/password/i.test(m))return '비밀번호 조건을 확인해 주세요. (8자 이상, 영문과 숫자 포함)';
  if(/fetch|network/i.test(m))return '인터넷 연결을 확인해 주세요.';
  return '문제가 생겼어요. 잠시 후 다시 시도해 주세요.'};
const pwOk=p=>p.length>=8&&/[A-Za-z]/.test(p)&&/[0-9]/.test(p);
const here=()=>location.origin+location.pathname;
async function busy(form,fn){const b=form.querySelector('button[type=submit]');b.disabled=true;try{await fn()}catch(e){gmsg(KO(e))}finally{b.disabled=false}}
document.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>gview(b.dataset.go)));

const C=window.APP_CONFIG||{};
if(!C.supabaseUrl||!C.supabaseKey||!window.supabase){gview('config')}
else{
  sb=window.supabase.createClient(C.supabaseUrl,C.supabaseKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});

  $('g-login').addEventListener('submit',e=>{e.preventDefault();busy(e.target,async()=>{
    const {error}=await sb.auth.signInWithPassword({email:$('li-email').value.trim(),password:$('li-pw').value});
    if(error)throw error;$('li-pw').value=''})});
  $('g-signup').addEventListener('submit',e=>{e.preventDefault();busy(e.target,async()=>{
    const p=$('su-pw').value;
    if(!pwOk(p))return gmsg('비밀번호는 8자 이상, 영문과 숫자를 모두 넣어 주세요.');
    if(p!==$('su-pw2').value)return gmsg('비밀번호 확인이 일치하지 않아요.');
    const {data,error}=await sb.auth.signUp({email:$('su-email').value.trim(),password:p,options:{emailRedirectTo:here()}});
    if(error)throw error;
    $('su-pw').value=$('su-pw2').value='';
    if(!data.session){gview('login');gmsg('가입 완료! 메일함에서 인증 링크를 누른 뒤 로그인해 주세요.',true)}})});
  $('g-reset').addEventListener('submit',e=>{e.preventDefault();busy(e.target,async()=>{
    const {error}=await sb.auth.resetPasswordForEmail($('rs-email').value.trim(),{redirectTo:here()});
    if(error)throw error;gmsg('가입된 이메일이면 재설정 링크가 발송돼요. 메일함을 확인해 주세요.',true)})});
  $('g-newpw').addEventListener('submit',e=>{e.preventDefault();busy(e.target,async()=>{
    const p=$('np-pw').value;
    if(!pwOk(p))return gmsg('비밀번호는 8자 이상, 영문과 숫자를 모두 넣어 주세요.');
    if(p!==$('np-pw2').value)return gmsg('비밀번호 확인이 일치하지 않아요.');
    const {error}=await sb.auth.updateUser({password:p});if(error)throw error;
    $('np-pw').value=$('np-pw2').value='';recovering=false;toast('비밀번호를 바꿨어요');enter()})});
  $('hh-join').addEventListener('submit',e=>{e.preventDefault();busy(e.target,async()=>{
    const code=$('hh-code').value.replace(/[^0-9a-z]/gi,'').toUpperCase();
    if(!/^[0-9A-F]{10}$/.test(code))return gmsg('초대 코드 10자리를 정확히 입력해 주세요.');
    const {error}=await sb.rpc('join_household',{p_code:code});if(error)throw error;
    $('hh-code').value='';enter()})});
  $('hh-create').addEventListener('submit',e=>{e.preventDefault();busy(e.target,async()=>{
    const {error}=await sb.rpc('create_household',{p_name:$('hh-name').value.trim()});if(error)throw error;enter()})});
  const logout=async()=>{try{if(chan)await sb.removeChannel(chan)}catch(e){}await sb.auth.signOut();location.replace(here())};
  $('hh-logout').addEventListener('click',logout);
  $('logout').addEventListener('click',logout);
  $('fam-copy').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(HH.invite_code);toast('초대 코드를 복사했어요')}catch(e){toast('코드를 길게 눌러 복사해 주세요')}});
  $('fam-regen').addEventListener('click',async()=>{const {data,error}=await sb.rpc('regenerate_invite');if(error)return toast(KO(error));HH.invite_code=data;HH.invite_expires_at=new Date(Date.now()+7*864e5).toISOString();renderFamily();toast('새 초대 코드를 만들었어요')});

  let recovering=false,entering=false;
  sb.auth.onAuthStateChange((ev,session)=>{
    if(ev==='PASSWORD_RECOVERY'){recovering=true;cleanUrl();gview('newpw');return}
    if(recovering)return;
    if(ev==='SIGNED_OUT'||!session){ME=null;HID=null;gview('login');return}
    if(ev==='TOKEN_REFRESHED'||ev==='USER_UPDATED')return;
    if(!ME||ME.id!==session.user.id)setTimeout(enter,0);
  });

  function cleanUrl(){if(/access_token|error_description|type=/.test(location.hash+location.search)){try{history.replaceState(null,'',here())}catch(e){}}}

  async function enter(){
    if(entering)return;entering=true;
    try{
      const {data:{user},error:ue}=await sb.auth.getUser();
      if(ue||!user){gview('login');return}
      ME=user;cleanUrl();
      const {data,error}=await sb.from('household_members').select('household_id,role,households(id,name,invite_code,invite_expires_at)').eq('user_id',ME.id).maybeSingle();
      if(error)throw error;
      if(!data){gview('house');return}
      HID=data.household_id;ROLE=data.role;HH=data.households;
      await loadAll();
      const {count}=await sb.from('household_members').select('user_id',{count:'exact',head:true}).eq('household_id',HID);
      HH.members=count||1;
      lastBadges=null;renderAll();renderFamily();
      $('gate').hidden=true;$('app').hidden=false;show(location.hash.slice(1));
      subscribe();
    }catch(e){console.error(e);gview('login');gmsg(KO(e))}
    finally{entering=false}
  }
  function subscribe(){
    if(chan)sb.removeChannel(chan);
    chan=sb.channel('hh-'+HID);
    for(const t of ['mission_state','custom_missions','weekly_checks'])
      chan.on('postgres_changes',{event:'*',schema:'public',table:t,filter:'household_id=eq.'+HID},reload);
    chan.subscribe(st=>setSync(st==='SUBSCRIBED'?`실시간 동기화 중 · ${HH.name}`:st==='CHANNEL_ERROR'||st==='TIMED_OUT'?'실시간 연결이 끊겼어요 · 새로고침하면 다시 연결돼요':'연결 중'));
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&HID)reload()});
}
setInterval(()=>{if(HID&&!document.hidden){renderHero();renderNext();reload()}},60000);
function renderFamily(){
  if(!HH)return;
  $('fam-name').textContent=HH.name;
  $('fam-who').textContent=`${ME.email} · 구성원 ${HH.members}명${ROLE==='owner'?' · 공간 관리자':''}`;
  $('fam-code').textContent=HH.invite_code;
  const exp=new Date(HH.invite_expires_at),left=Math.ceil((exp-Date.now())/864e5);
  $('fam-exp').textContent=left>0?`아내분이 가입 후 이 코드를 입력하면 같은 공간에 들어와요. ${exp.getMonth()+1}월 ${exp.getDate()}일까지 유효해요.`:'코드가 만료됐어요. 새 코드를 만들어 주세요.';
  $('fam-regen').hidden=ROLE!=='owner';
}
})();
