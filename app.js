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

// ---------------- 맞춤 정보 (예정일·성별·지역·몇째) ----------------
let PF=null,LP=null,BEN=[],REG=null;
const addD=(d,n)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+n);
const addM=(d,n)=>{const r=new Date(d.getFullYear(),d.getMonth()+n,1),last=new Date(r.getFullYear(),r.getMonth()+1,0).getDate();r.setDate(Math.min(d.getDate(),last));return r};
const md=d=>`${d.getMonth()+1}월 ${d.getDate()}일`;
const ymdK=d=>`${d.getFullYear()}년 ${md(d)}`;
const ymK=d=>`${d.getFullYear()}년 ${d.getMonth()+1}월`;
const dueD=()=>dOf(PF.due);
const regionName=()=>PF?(PF.sigungu||PF.sido||'우리 지역'):'우리 지역';
const AMT={1:'첫째 1,000만 원',2:'둘째 1,200만 원',3:'셋째 이상 1,500만 원'};
const SEXK={girl:'딸',boy:'아들',unknown:'성별 비공개'};
function aimajiNote(){
  const d=dueD(),y=d.getFullYear(),m=d.getMonth()+1;
  if(y<2027)return '예정일이 2026년이라 기존 첫만남이용권·부모급여 제도로 받아요.';
  if(y===2027&&m<=6)return `예정일(${m}월)이 2027년 상반기라, 출생 직후 기존 첫만남이용권·부모급여를 먼저 받고 7월 시행 이후 새 금액과의 차액을 정산받는 방식이에요.`;
  return '예정일이 2027년 7월 이후라 새 제도로 바로 받을 가능성이 높아요. 시행 공고를 확인하세요.';
}
function fmt(t){
  if(!PF||t==null)return t||'';
  const d=dueD();
  return String(t).replace(/\{([dDm]):(-?\d+)\}/g,(_,k,n)=>{n=+n;return k==='d'?md(addD(d,n)):k==='D'?ymdK(addD(d,n)):ymK(addM(d,n))})
    .replace(/\{sido\}/g,PF.sido||'우리 시·도').replace(/\{sigungu\}/g,PF.sigungu||PF.sido||'우리 지역')
    .replace(/\{region\}/g,regionName()).replace(/\{amt\}/g,AMT[PF.order]||AMT[1])
    .replace(/\{aimaji\}/g,aimajiNote()).replace(/\{due\}/g,md(d));
}
function applyProfile(){
  const d=dueD();
  for(const k in DLOFF){const x=addD(d,DLOFF[k]);DL[k]=ymd(x);DLN[k]=`${md(x)} · ${40+DLOFF[k]/7}주`}
  document.documentElement.dataset.baby=PF.sex||'unknown';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content',PF.sex==='girl'?'#b3406a':PF.sex==='boy'?'#1d5296':'#0f5560');
}

const BASE=[];
for(const c of CATS)c.items.forEach((t,i)=>{const [title,o]=t.split('@');BASE.push({id:c.id+(i+1),title,cat:c.id,dl:o||c.dl,bonus:!!c.bonus,n:BASE.length})});

let S={m:{},custom:{},checks:{}};
let cat='all',filt='todo',openMemo=new Set(),pend=false,qq='';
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
  $('wk').textContent=g<0?'출산 예정일을 확인해 주세요':g<=280?`임신 ${Math.floor(g/7)}주 ${g%7}일 · ${Math.floor(g/7)+1}주차`:`${PF.nickname||'우리 아기'}가 태어났어요`;
  const du=dueD();$('ddl').textContent=`${PF.nickname?PF.nickname+' 만나는 날 · ':''}${du.getFullYear()}.${du.getMonth()+1}.${du.getDate()}`;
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
const PICON={
 seat:'<path d="M8 24C8 14 15 8 24 8s16 6 16 16"/><path d="M11 22h6v4c0 3 2 5 5 5h18v3a5 5 0 0 1-5 5H22c-6 0-11-5-11-11z"/><path d="M14 43h22"/>',
 stroller:'<path d="M24 8v14h16A16 16 0 0 0 24 8z"/><path d="M8 14h4l4 14h22"/><path d="M14 22h26v2a8 8 0 0 1-8 8H20"/><circle cx="16" cy="38" r="4"/><circle cx="34" cy="38" r="4"/>',
 crib:'<rect x="7" y="12" width="34" height="22" rx="2"/><path d="M7 40V12M41 40V12M14 12v22M20 12v22M26 12v22M32 12v22"/><path d="M7 26h34"/>',
 table:'<rect x="7" y="14" width="34" height="8" rx="3"/><path d="M10 22v18M38 22v18M10 32h28"/><path d="M14 14c2-4 6-5 10-5s8 1 10 5"/>',
 bin:'<path d="M12 16h24l-2 24a3 3 0 0 1-3 3H17a3 3 0 0 1-3-3z"/><path d="M9 16h30M19 16v-4a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v4"/><path d="M20 23v13M28 23v13"/>',
 diaper:'<path d="M7 14h34v6c0 10-7 18-17 18S7 30 7 20z"/><path d="M7 20c6 0 10 4 11 9M41 20c-6 0-10 4-11 9"/><path d="M14 14v5M34 14v5"/>',
 bottle:'<path d="M21 6h6l1 6h-8z"/><rect x="17" y="12" width="14" height="5" rx="1"/><path d="M18 17h12l1 4v18a3 3 0 0 1-3 3h-8a3 3 0 0 1-3-3V21z"/><path d="M23 26h8M23 32h8"/>',
 steam:'<rect x="8" y="20" width="32" height="20" rx="4"/><path d="M8 26h32"/><circle cx="34" cy="33" r="2"/><path d="M17 15c-2-2 2-4 0-7M24 15c-2-2 2-4 0-7M31 15c-2-2 2-4 0-7"/>',
 brush:'<path d="M24 26v16"/><rect x="18" y="6" width="12" height="20" rx="6"/><path d="M18 12h-3M18 17h-3M18 22h-3M30 12h3M30 17h3M30 22h3"/>',
 kettle:'<path d="M12 18h22v18a4 4 0 0 1-4 4H16a4 4 0 0 1-4-4z"/><path d="M34 22h3a4 4 0 0 1 0 8h-3"/><path d="M12 22l-5-4M16 18c0-5 3-8 7-8s7 3 7 8"/><path d="M19 30h8"/>',
 tub:'<path d="M6 22h36v4a12 12 0 0 1-12 12H18A12 12 0 0 1 6 26z"/><path d="M13 38l-2 4M35 38l2 4"/><circle cx="16" cy="14" r="3"/><circle cx="25" cy="11" r="2"/><circle cx="31" cy="16" r="2.5"/>',
 thermo:'<path d="M20 30V10a4 4 0 0 1 8 0v20a8 8 0 1 1-8 0z"/><circle cx="24" cy="36" r="3"/><path d="M24 33V18M31 14h4M31 20h4M31 26h4"/>',
 nose:'<path d="M21 21l1-13h4l1 13"/><path d="M24 21c-7 0-11 5-11 11s4 10 11 10 11-4 11-10-4-11-11-11z"/><path d="M19 30c1-2 3-3 5-3"/>',
 soap:'<path d="M17 14h14v4l4 5v16a3 3 0 0 1-3 3H16a3 3 0 0 1-3-3V23l4-5z"/><rect x="20" y="7" width="8" height="7" rx="1"/><path d="M28 9h6"/><path d="M18 28h12M18 34h12"/>',
 swaddle:'<circle cx="24" cy="13" r="6"/><path d="M16 22c2-2 5-3 8-3s6 1 8 3c4 6 2 18-8 20-10-2-12-14-8-20z"/><path d="M17 26l14 6M31 26l-14 10"/>',
 box:'<path d="M8 16l16-8 16 8v16l-16 8-16-8z"/><path d="M8 16l16 8 16-8M24 24v16"/>'
};
const PICON_OF={b1:'seat',b2:'stroller',b3:'crib',b4:'crib',b5:'table',b6:'bin',b7:'diaper',b8:'bottle',b9:'steam',b10:'brush',b11:'kettle',b12:'tub',b13:'thermo',b14:'box',b15:'nose',b16:'soap',b17:'box',b18:'thermo',b19:'swaddle',b20:'swaddle'};
const picon=id=>`<span class="pic" aria-hidden="true"><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${PICON[PICON_OF[id]]||PICON.box}</svg></span>`;
function row(q,ctx){
  const st=S.m[q.id]||{},d=!!st.d,late=isLate(q),c=CATS.find(x=>x.id===q.cat),key=ctx+q.id,open=openMemo.has(key);
  const memo=st.memo||'',inf=INFO[q.id];
  const pr=typeof PROD!=='undefined'?PROD[q.id]:null;
  const prodHtml=pr?`<div class="prod"><div class="ih"><span class="st" style="background:var(--teal2)">추천 제품</span>맘맘 국민템 랭킹 · ${PROD_CHECKED} 확인</div>${pr.p.length?`<ul class="plist">${pr.p.map(r=>`<li>${picon(q.id)}<span class="pk">${esc(r[0])}</span><b>${esc(r[1])}</b>${r[2]?`<span class="pp">${esc(r[2])}</span>`:''}${r[3]?`<small>${esc(r[3])}</small>`:''}</li>`).join('')}</ul>`:''}<p class="ptip">${esc(pr.tip)}</p>${pr.src.length?`<div class="srcs">${pr.src.map(k=>`<a href="${PSRC[k][1]}" target="_blank" rel="noopener noreferrer">${esc(PSRC[k][0])} ↗</a>`).join('')}</div>`:''}</div>`:'';
  let locHtml='';
  if(inf&&inf.rk){
    const loc=dedupe(BEN.filter(b=>b.scope!=='national'&&inf.rk.test(b.name)));
    locHtml=loc.length?`<ul class="locl">${loc.slice(0,6).map(b=>`<li><b>${esc(b.name)}</b>${esc(b.orgs)}${safeUrl(b.detail_url)?` · <a href="${esc(safeUrl(b.detail_url))}" target="_blank" rel="noopener noreferrer">정부24에서 보기 ↗</a>`:''}</li>`).join('')}</ul>`
      :`<p class="ptip" style="margin-top:8px">정부24에서 ${esc(regionName())} 관련 혜택을 찾지 못했어요. 주민센터나 시·군·구청에 문의해 보세요.</p>`;
  }
  const infoHtml=inf?`<div class="info"><div class="ih"><span class="st" style="background:${ST[inf.s][1]}">${ST[inf.s][0]}</span>${inf.s==='loc'?'정부24 · 매일 갱신':CHECKED+' 확인'}</div><ul>${inf.t.map(x=>`<li>${esc(fmt(x))}</li>`).join('')}</ul>${locHtml}<div class="srcs">${inf.src.map(k=>`<a href="${SRC[k][1]}" target="_blank" rel="noopener noreferrer">${esc(SRC[k][0])} ↗</a>`).join('')}</div></div>`:'';
  const title=q.custom?q.title:fmt(q.title);
  return `<li class="q${d?' done':''}${late?' late':''}" data-id="${q.id}" data-k="${key}">
<button class="ck" data-a="ck" aria-label="${esc(title)} ${d?'완료 취소':'완료하기'}" aria-pressed="${d}">${IC.ck}</button>
<button class="body" data-a="memo" aria-expanded="${open}"><span class="tt">${ctx==='l'?mark(title,qq.trim()):esc(title)}</span><span class="meta">${ctx!=='l'&&c?`<span>${c.name}</span>`:''}<span class="tag${late?' late':''}">${late?'마감 지남 · ':''}${dlLabel(q.dl)}</span>${inf?`<span class="st" style="background:${ST[inf.s][1]}">${ST[inf.s][0]}</span>`:''}${pr?'<span class="tag bonus">추천 제품</span>':''}${q.bonus?`<span class="tag bonus">${q.custom?'내가 추가':'추가 제안'} +15</span>`:''}${st.f?'<span class="tag flag">상의 필요</span>':''}${memo?'<span class="tag">메모</span>':''}</span></button>
<div class="acts"><button class="ib" data-a="flag" aria-pressed="${!!st.f}" aria-label="아내와 상의 필요 표시">${st.f?IC.flagOn:IC.flag}</button><button class="ib" data-a="memo" aria-expanded="${open}" aria-label="자세히 보기">${IC.chev}</button></div>
<div class="memo${open?' open':''}">${prodHtml}${infoHtml}<label for="t-${key}">내 메모</label><textarea id="t-${key}" data-a="memo-t" placeholder="${esc(c?.ph||'메모')}">${esc(memo)}</textarea><div class="row"><span>입력하면 자동 저장돼요</span>${q.custom?'<button class="del" data-a="del">이 미션 삭제</button>':''}</div></div>
</li>`;
}
const norm=t=>String(t||'').toLowerCase().replace(/\s+/g,'');
function hay(q){
  const c=CATS.find(x=>x.id===q.cat),pr=typeof PROD!=='undefined'?PROD[q.id]:null,st=S.m[q.id]||{};
  return norm([q.custom?q.title:fmt(q.title),c?.name,st.memo,pr?pr.p.map(r=>r[1]).join(' '):''].join(' '));
}
function mark(text,qv){
  const t=String(text);if(!qv)return esc(t);
  const i=t.toLowerCase().indexOf(qv.toLowerCase());
  return i<0?esc(t):esc(t.slice(0,i))+'<mark>'+esc(t.slice(i,i+qv.length))+'</mark>'+esc(t.slice(i+qv.length));
}
const sortQ=(a,b)=>ORDER.indexOf(a.dl)-ORDER.indexOf(b.dl)||a.n-b.n;
function renderLists(){
  if(document.activeElement?.dataset?.a==='memo-t'){pend=true;return}
  pend=false;
  const qv=norm(qq),L=all(),ok=q=>qv?hay(q).includes(qv):filt==='all'||(filt==='todo'&&!isDone(q.id))||(filt==='done'&&isDone(q.id))||(filt==='flag'&&S.m[q.id]?.f)||(filt==='info'&&INFO[q.id])||(filt==='prod'&&typeof PROD!=='undefined'&&PROD[q.id]);
  $('focus').innerHTML=L.filter(q=>!isDone(q.id)&&q.dl!=='after').sort(sortQ).slice(0,4).map(q=>row(q,'f')).join('')||'<li class="empty"><b>지금 급한 미션이 없어요</b>출산 전 준비를 모두 끝냈어요!</li>';
  let h='',hits=0;
  for(const c of CATS){
    if(cat!=='all'&&cat!==c.id)continue;
    const all_=L.filter(q=>q.cat===c.id),qs=all_.filter(ok).sort(sortQ);
    if(!qs.length)continue;hits+=qs.length;
    h+=`<div class="catHead"><i class="dot"${c.bonus?' style="background:var(--sun)"':''}></i><h3>${c.name}</h3><span class="cnt">${all_.filter(q=>isDone(q.id)).length}/${all_.length}</span></div><p class="hint">${esc(fmt(c.hint))}</p><ul class="list">${qs.map(q=>row(q,'l')).join('')}</ul>`;
  }
  const msg={todo:['모두 클리어!','이 카테고리의 미션을 다 끝냈어요.'],flag:['상의할 미션이 없어요','깃발을 누르면 여기에 모여요.'],done:['아직 클리어한 미션이 없어요','첫 미션을 클리어해 보세요!'],info:['정책 정보가 있는 미션이 없어요',''],prod:['추천 제품이 있는 미션이 없어요',''],all:['미션이 없어요','']}[filt];
  $('lists').innerHTML=qv?(h?`<p class="qhit">'${esc(qq.trim())}' 검색 결과 ${hits}개 · 완료한 미션도 함께 보여줘요</p>`+h:`<div class="empty"><b>'${esc(qq.trim())}'에 맞는 퀘스트가 없어요</b>다른 단어로 찾아보거나, 아래에서 직접 미션을 추가해 보세요.</div>`):(h||`<div class="empty"><b>${msg[0]}</b>${msg[1]}</div>`);
  const P=L.filter(q=>q.cat==='h').sort(sortQ);
  $('planlist').innerHTML=P.map(q=>row(q,'p')).join('');
  $('plancnt').textContent=`${P.filter(q=>isDone(q.id)).length}/${P.length} 클리어`;
}
const satOf=d=>{const w=d.getDay(),diff=w===0?-1:6-w;return addD(d,diff)};
const thisSat=()=>ymd(satOf(today()));
function weekends(){
  const cur=satOf(today()),checked=Object.keys(S.checks).sort();
  let start=addD(cur,-21);if(checked.length&&dOf(checked[0])<start)start=dOf(checked[0]);
  let end=satOf(addD(dueD(),6));if(end<cur)end=cur;
  const out=[];for(let d=start;d<=end;d=addD(d,7))out.push(ymd(d));
  return out.slice(-30);
}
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
function renderAll(){if(!PF)return;renderHero();renderNext();renderChips();renderLists();renderLog();renderBadges();renderPolicy();renderPlan()}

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
$('qq').addEventListener('input',e=>{qq=e.target.value;$('v-quest').classList.toggle('searching',!!qq.trim());renderLists()});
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

// ---------------- 우리 지역 혜택 (정부24 데이터) ----------------
const safeUrl=u=>typeof u==='string'&&/^https:\/\/[^\s"'<>]+$/.test(u)?u:'';
const BEN_COLS='service_id,name,field,summary,target,criteria,support,apply_method,deadline,support_type,org_name,dept,phone,receive_org,detail_url,scope,sido,sigungu';
function dedupe(list){
  // '(기흥구)·(수지구)'처럼 구별로 나뉜 같은 사업은 하나로 묶어요
  const m=new Map();
  for(const b of list){
    const base=b.name.replace(/\s*\((?:[가-힣]+구)\)\s*$/,'').trim(),k=b.scope+'|'+base;
    if(!m.has(k))m.set(k,{...b,name:base,orgsSet:new Set()});
    const g=m.get(k);const o=(b.dept?b.dept:b.org_name)||'';if(o)g.orgsSet.add(o);
  }
  return [...m.values()].map(g=>({...g,orgs:[...g.orgsSet].slice(0,3).join(', ')}));
}
async function loadBenefits(){
  BEN=[];if(!PF||!PF.sido)return;
  const qs=[sb.from('region_benefits').select(BEN_COLS).eq('scope','national').limit(300),
            sb.from('region_benefits').select(BEN_COLS).eq('scope','sido').eq('sido',PF.sido).limit(300)];
  if(PF.sigungu)qs.push(sb.from('region_benefits').select(BEN_COLS).eq('scope','sigungu').eq('sido',PF.sido).eq('sigungu',PF.sigungu).limit(300));
  const rs=await Promise.all(qs);
  for(const r of rs){if(r.error){console.error(r.error);continue}BEN.push(...(r.data||[]))}
}
let polF='all',polQ='',openBen=new Set();
const FIELDS=[['all','전체'],['임신·출산','임신·출산'],['보육·교육','보육·교육'],['보건·의료','보건·의료'],['etc','그 외']];
function benCard(b){
  const k=b.service_id,o=openBen.has(k);
  const row=(t,v)=>v?`<dt>${t}</dt><dd>${esc(v)}</dd>`:'';
  return `<div class="bn${o?' open':''}" data-b="${esc(k)}"><button aria-expanded="${o}"><span class="bt">${esc(b.name)}</span>${b.summary?`<span class="bs">${esc(b.summary)}</span>`:''}<span class="bm">${b.field?`<span class="tag">${esc(b.field)}</span>`:''}${b.support_type?`<span class="tag">${esc(b.support_type)}</span>`:''}${b.orgs?`<span class="tag">${esc(b.orgs)}</span>`:''}</span></button>
<div class="bd"><dl>${row('지원 대상',b.target)}${row('선정 기준',b.criteria)}${row('지원 내용',b.support)}${row('신청 방법',b.apply_method)}${row('신청 기한',b.deadline)}${row('접수 기관',b.receive_org)}${row('문의',b.phone)}</dl>${safeUrl(b.detail_url)?`<a class="go" href="${esc(safeUrl(b.detail_url))}" target="_blank" rel="noopener noreferrer">정부24에서 자세히 보기 ↗</a>`:''}</div></div>`;
}
function renderPolicy(){
  if(!PF)return;
  $('pol-title').textContent=`${regionName()} 출산·육아 혜택`;
  $('pol-sub').textContent=`${PF.sido}${PF.sigungu?' '+PF.sigungu:''} · ${AMT[PF.order].split(' ')[0]} 기준`;
  const d=dueD();
  const cards=[
    ['출생','아이맞이지원금',AMT[PF.order],'첫만남이용권과 부모급여를 합친 현금 지원이에요. 출생 후 1년 동안 분기마다 나눠 받아요. '+aimajiNote()],
    ['매달','아동기본수당','월 20만 원 + 가정보육 30만 원','일반지역 기본 월 20만 원이고, 0~1세를 어린이집 없이 집에서 키우면 월 30만 원이 더해져요. 2027년 7월 시행 예정이에요.'],
    ['아빠','배우자 출산전후휴가',`${md(addD(d,-50))}부터`,'출산예정일 50일 전부터 출산 후 120일까지 법정 20일을 4번까지 나눠 쓸 수 있어요. 휴직 플랜 탭에서 추천 일정을 볼 수 있어요.'],
    ['신청','산모·신생아 건강관리',`${ymdK(addD(d,-40))}부터`,'출산예정일 40일 전부터 보건소나 복지로에서 산후도우미 바우처를 신청해요.'],
    ['휴직','6+6 부모육아휴직제',`${ymdK(addM(d,18))} 전`,'아기가 생후 18개월이 되기 전에 부모가 모두 육아휴직을 쓰면 각자 첫 6개월 급여 상한이 최대 450만 원까지 올라가요.']
  ];
  $('pol-national').innerHTML=`<div class="sech" style="margin:0"><h2 style="font-size:19px">꼭 챙길 전국 제도</h2><span>${CHECKED} 확인</span></div>`+cards.map(c=>`<div class="card pc"><div class="ic" style="background:var(--teal2)">${c[0]}</div><div><h3>${c[1]}</h3><div class="amt">${esc(c[2])}</div><p>${esc(c[3])}</p></div></div>`).join('');
  const q=polQ.trim();
  const ok=b=>(polF==='all'||(polF==='etc'?!['임신·출산','보육·교육','보건·의료'].includes(b.field):b.field===polF))&&(!q||(b.name+' '+(b.summary||'')).includes(q));
  const groups=[['sigungu',PF.sigungu?`${PF.sigungu}`:'',`${PF.sido} ${PF.sigungu||''} 시·군·구청과 산하기관`],['sido',PF.sido,'시·도 사업'],['national','전국','정부·공공기관']];
  let h='',n=0;
  for(const [sc,label,sub] of groups){
    if(!label)continue;
    const list=dedupe(BEN.filter(b=>b.scope===sc&&ok(b))).sort((a,b)=>(a.field==='임신·출산'?0:1)-(b.field==='임신·출산'?0:1)||a.name.localeCompare(b.name,'ko'));
    n+=list.length;
    if(!list.length)continue;
    const max=sc==='national'&&!q&&polF==='all'?12:999;
    h+=`<div class="bgrp"><h3>${esc(label)} <small>${esc(sub)} · ${list.length}개</small></h3>${list.slice(0,max).map(benCard).join('')}${list.length>max?`<p class="sync" style="text-align:left">전국 혜택 ${list.length-max}개 더 있어요. 검색해서 찾아보세요.</p>`:''}</div>`;
  }
  $('pol-count').textContent=`${n}개`;
  $('pol-f').innerHTML=FIELDS.map(([k,t])=>`<button data-pf="${k}" aria-pressed="${polF===k}">${t}</button>`).join('');
  $('pol-list').innerHTML=h||`<div class="empty"><b>찾는 혜택이 없어요</b>${BEN.length?'검색어나 분야를 바꿔 보세요.':'지역 혜택을 불러오지 못했어요. 잠시 후 다시 열어 주세요.'}</div>`;
}
$('pol-f').addEventListener('click',e=>{const b=e.target.closest('[data-pf]');if(!b)return;polF=b.dataset.pf;renderPolicy()});
$('pol-q').addEventListener('input',e=>{polQ=e.target.value;renderPolicy()});
$('pol-list').addEventListener('click',e=>{const c=e.target.closest('.bn');if(!c||e.target.closest('a'))return;const k=c.dataset.b;openBen.has(k)?openBen.delete(k):openBen.add(k);c.classList.toggle('open');c.querySelector('button').setAttribute('aria-expanded',openBen.has(k))});

// ---------------- 휴직 플랜 (입력 → 추천) ----------------
const LP_DEF={pat_days:20,pat_splits:4,pl_months:12,pl_splits:4,use_months:12,center_weeks:2,wife:'leave',wife_return:12,daycare:12,keep_school:true,wage:''};
let planEdit=false;
const isWork=d=>d.getDay()!==0&&d.getDay()!==6;
const nextWork=d=>{while(!isWork(d))d=addD(d,1);return d};
function workEnd(start,n){let d=nextWork(start),c=1;while(c<n){d=addD(d,1);if(isWork(d))c++}return d}
function recommend(L){
  const birth=dueD(),out={pat:[],chunks:[],notes:[],warn:[]};
  const cw=Math.max(0,Math.min(4,+L.center_weeks||0)),patDays=Math.max(0,Math.min(30,+L.pat_days||0)),pSplit=Math.max(1,Math.min(4,+L.pat_splits||1));
  const outDay=addD(birth,cw>0?cw*7+3:0);
  let cursor=outDay;
  if(patDays>0){
    if(cw>0&&pSplit>=2&&patDays>5){
      const e1=workEnd(birth,5);out.pat.push({s:birth,e:e1,days:5,why:'진통·출산·퇴원, 조리원 입소까지 곁에서'});
      const s2=nextWork(outDay),e2=workEnd(s2,patDays-5);out.pat.push({s:s2,e:e2,days:patDays-5,why:'조리원 퇴소 직후, 집에서 처음 아기를 돌보는 시기'});
      cursor=addD(e2,1);
    }else{
      const e=workEnd(birth,patDays);out.pat.push({s:birth,e,days:patDays,why:pSplit<2?'나눠 쓸 수 없어서 출산일부터 한 번에':'출산부터 연속으로, 산모 회복을 집에서 함께'});
      cursor=cw>0?outDay:addD(e,1);
      if(cw>0&&e<outDay)out.notes.push('조리원에 있는 동안은 출근하고, 퇴소일부터 육아휴직을 시작하는 일정이에요.');
    }
    if(out.pat.some(p=>p.e>addD(birth,120)))out.warn.push('배우자 출산휴가는 출산 후 120일 안에 모두 써야 해요. 일수나 조리원 기간을 확인해 주세요.');
  }
  let left=Math.max(0,Math.min(+L.use_months||0,+L.pl_months||0));
  const maxCh=Math.max(1,Math.min(5,+L.pl_splits||1)),m18=addM(birth,18),wish=[];
  if(left>0){const n=Math.min(3,left);wish.push({key:'new',s:cursor,n,title:'신생아 집중 돌봄',why:['밤수유·기저귀 교대','산모 회복 지원','1~3개월차 급여 상한이 가장 높음']});left-=n}
  const R=+L.wife_return||0;
  if(left>0&&L.wife!=='home'&&R>0){
    const s=addM(birth,R),firstEnd=wish[0]?addM(wish[0].s,wish[0].n):cursor;
    if(s>=firstEnd){const n=Math.min(3,left);wish.push({key:'ret',s,n,title:'아내 복직 직후 돌봄',why:['아내 복직 적응 지원',s<m18?'생후 18개월 안 (6+6 범위)':'어린이집 등원 연습']});left-=n}
  }
  const dc=+L.daycare||0;
  if(left>0&&dc>0){
    let s=addM(birth,dc);s=new Date(s.getMonth()<=2?s.getFullYear():s.getFullYear()+1,2,2);
    if(!wish.some(w=>s>=w.s&&s<addM(w.s,w.n))){const n=Math.min(2,left);wish.push({key:'dc',s,n,title:'어린이집 적응기',why:['3월 입소 적응 기간',s<m18?'생후 18개월 안':'']});left-=n}
  }
  if(left>0&&L.keep_school){const s=new Date(birth.getFullYear()+7,2,2),n=Math.min(6,left);wish.push({key:'sch',s,n,title:'초등 입학 적응',why:['1학년 1학기 하교 시간 공백','초등 2학년까지 사용 가능']});left-=n}
  if(left>0&&wish.length){wish[0].n+=left;left=0}
  wish.sort((a,b)=>a.s-b.s);
  while(wish.length>maxCh){
    const i=['dc','sch','ret'].map(k=>wish.findIndex(w=>w.key===k)).find(i=>i>=0);
    const [w]=wish.splice(i,1);wish[0].n+=w.n;out.notes.push(`나눠 쓸 수 있는 횟수(${maxCh}번)에 맞추려고 '${w.title}' 기간을 첫 휴직에 붙였어요.`);
  }
  for(let i=0;i<wish.length;i++){const w=wish[i];if(i>0){const p=wish[i-1];if(w.s<=p.e)w.s=addD(p.e,1)}w.e=addD(addM(w.s,w.n),-1);w.apply=addD(w.s,-30)}
  out.chunks=wish;
  const six=L.wife==='leave',wage=Math.max(0,+L.wage||0),pay=[];let mi=0;
  for(const w of wish)for(let k=0;k<w.n;k++){
    mi++;const at=addM(w.s,k),in6=six&&at<m18&&mi<=6;
    const cap=in6?[250,250,300,350,400,450][mi-1]:mi<=3?250:mi<=6?200:160,rate=in6||mi<=6?1:.8;
    pay.push({mi,at,cap,amt:wage?Math.max(70,Math.min(cap,Math.round(wage*rate))):cap,six:in6});
  }
  out.pay=pay;out.total=pay.reduce((a,p)=>a+p.amt,0);out.est=!!wage;
  if(six)out.notes.push(`아내도 아기 생후 18개월(${ymdK(m18)}) 전에 육아휴직을 쓰면 6+6 부모육아휴직제로 각자 첫 6개월 상한이 올라가요.`);
  if(six&&(+L.pl_months||0)<=12)out.notes.push('부모가 각각 3개월 이상 육아휴직을 쓰면 각자 1년 6개월까지 늘릴 수 있어요.');
  if(L.wife==='home')out.notes.push('아내가 집에서 돌봐도 아빠 육아휴직은 쓸 수 있어요. 다만 6+6 특례는 부모가 모두 육아휴직을 써야 적용돼요.');
  out.notes.push('1~2주 단기 육아휴직(연 1회)은 나눠 쓰는 횟수에 포함되지 않아요. 아기가 아플 때 쓰기 좋아요.');
  if(+L.pat_days<20||+L.pat_splits<4)out.notes.push('법으로는 배우자 출산휴가 20일, 4번 분할이에요. 회사 안내와 다르면 인사팀에 확인해 보세요.');
  return out;
}
const COLS=['var(--hot)','var(--teal2)','var(--sun)','var(--ok)','#8a6fd1'];
function planForm(L){
  const v=k=>L[k]??LP_DEF[k],sel=(k,opts)=>opts.map(([x,t])=>`<option value="${x}"${String(v(k))===String(x)?' selected':''}>${t}</option>`).join('');
  return `<form class="card pform" id="pf-leave">
<div><h2 style="font-size:22px">내 휴가 조건 입력</h2><p class="hintp" style="margin-top:6px">회사에서 쓸 수 있는 휴가를 알려주시면, 정부 제도에 맞춰 언제 쓰는 게 좋은지 추천해 드려요.</p></div>
<h3>배우자 출산휴가</h3>
<div class="grid2"><label class="f">쓸 수 있는 일수 <small>법정 20일</small><input type="number" name="pat_days" min="0" max="30" value="${v('pat_days')}" inputmode="numeric"></label>
<label class="f">나눠 쓸 수 있는 횟수<select name="pat_splits">${sel('pat_splits',[[1,'1번 (한 번에)'],[2,'2번'],[3,'3번'],[4,'4번 (법정)']])}</select></label></div>
<h3>육아휴직</h3>
<div class="grid2"><label class="f">쓸 수 있는 총 기간 <small>보통 12개월</small><select name="pl_months">${sel('pl_months',[...Array(18)].map((_,i)=>[i+1,(i+1)+'개월']))}</select></label>
<label class="f">이번에 쓸 계획<select name="use_months">${sel('use_months',[[0,'안 써요'],...[...Array(18)].map((_,i)=>[i+1,(i+1)+'개월'])])}</select></label></div>
<label class="f">나눠 쓸 수 있는 횟수<select name="pl_splits">${sel('pl_splits',[[1,'1번'],[2,'2번'],[3,'3번'],[4,'4번 (법정)'],[5,'5번']])}</select></label>
<h3>우리 집 상황</h3>
<div class="grid2"><label class="f">산후조리원<select name="center_weeks">${sel('center_weeks',[[0,'안 가요'],[1,'1주'],[2,'2주'],[3,'3주'],[4,'4주']])}</select></label>
<label class="f">아내 계획<select name="wife">${sel('wife',[['leave','육아휴직 쓸 예정'],['work','출산휴가 후 복직'],['home','집에서 돌봄 (전업·프리랜서)']])}</select></label></div>
<div class="grid2"><label class="f">아내 복직 시기 <small>생후 개월</small><select name="wife_return">${sel('wife_return',[[0,'미정'],...[3,4,6,9,12,13,15,18,24].map(m=>[m,m+'개월'])])}</select></label>
<label class="f">어린이집 시작 <small>생후 개월</small><select name="daycare">${sel('daycare',[[0,'미정'],...[6,9,12,15,18,24,36].map(m=>[m,m+'개월'])])}</select></label></div>
<label class="chk"><input type="checkbox" name="keep_school"${v('keep_school')?' checked':''}>초등 입학 때 쓸 육아휴직을 일부 남겨둘래요</label>
<label class="f">월 통상임금 (선택) <small>만 원 단위, 예상 급여 계산에만 써요</small><input type="number" name="wage" min="0" max="3000" value="${esc(v('wage'))}" inputmode="numeric" placeholder="예: 380"></label>
<button class="btn" type="submit" style="margin-top:4px">추천 일정 만들기</button>
${LP?'<button class="btn" type="button" id="pf-leave-cancel" style="background:var(--soft);color:var(--ink);margin-top:0">취소</button>':''}
</form>`;
}
function yearBars(r){
  const segs=[...r.pat.map(p=>({s:p.s,e:p.e,c:'var(--ink)'})),...r.chunks.map((w,i)=>({s:w.s,e:w.e,c:COLS[i%COLS.length]}))];
  if(!segs.length)return '';
  const ys=[...new Set(segs.flatMap(g=>{const a=[];for(let y=g.s.getFullYear();y<=g.e.getFullYear();y++)a.push(y);return a}))].sort();
  const pos=(d,y)=>Math.max(0,Math.min(100,(d-new Date(y,0,1))/(new Date(y+1,0,1)-new Date(y,0,1))*100));
  return `<div class="ybar">${ys.map(y=>`<div class="yrow"><span>${y}</span><div class="ytrack">${segs.filter(g=>g.s.getFullYear()<=y&&g.e.getFullYear()>=y).map(g=>{const a=pos(g.s,y),b=pos(addD(g.e,1),y);return `<i style="left:${a}%;width:${Math.max(1.5,b-a)}%;background:${g.c}"></i>`}).join('')}</div></div>`).join('')}<div class="yrow"><span></span><div style="display:flex;justify-content:space-between;font-size:11px;color:var(--mute)"><span>1월</span><span>4월</span><span>7월</span><span>10월</span><span>12월</span></div></div></div>`;
}
function renderPlan(){
  if(!PF)return;
  const root=$('plan-root');
  if(!LP||planEdit){if(!root.querySelector('#pf-leave'))root.innerHTML=planForm(LP||{});return}
  const r=recommend(LP),months=r.chunks.reduce((a,w)=>a+w.n,0),patD=r.pat.reduce((a,p)=>a+p.days,0);
  const steps=[
    ...r.pat.map(p=>({c:'var(--ink)',n:p.days+'일',t:'배우자 출산휴가',w:p.s.getTime()===p.e.getTime()?ymdK(p.s):`${ymdK(p.s)} ~ ${md(p.e)}`,p:p.why,chips:['급여 100% (회사·정부 지원)']})),
    ...r.chunks.map((w,i)=>({c:COLS[i%COLS.length],n:(i+1)+'차',t:`육아휴직 ${w.n}개월 · ${w.title}`,w:`${ymK(w.s)} ~ ${ymK(w.e)} · 생후 ${Math.max(0,Math.round((w.s-dueD())/2629746e3))}~${Math.round((addD(w.e,1)-dueD())/2629746e3)}개월`,p:`회사 신청 마감: ${ymdK(w.apply)} (시작 30일 전)`,chips:w.why.filter(Boolean)}))
  ];
  root.innerHTML=`<div class="rec-top"><div><h2 style="font-size:22px">${esc(PF.nickname||'우리 아기')} 맞춤 휴가·휴직 추천</h2><p class="hintp" style="margin-top:6px">예정일 ${ymdK(dueD())} 기준 · 정부 제도와 입력한 조건으로 계산했어요</p></div><button class="sbtn ghost" id="plan-edit">조건 수정</button></div>
<div class="sum"><div><b>${patD}일</b><span>출산휴가</span></div><div><b>${months}개월</b><span>육아휴직 ${r.chunks.length}번</span></div><div><b>${r.total?(r.est?'약 ':'최대 ')+r.total.toLocaleString()+'만':'-'}</b><span>${r.est?'예상 급여 합계':'급여 상한 합계'}</span></div></div>
${r.warn.map(w=>`<div class="note" style="background:light-dark(#fde7ec,#3a1720)"><b>확인이 필요해요</b>${esc(w)}</div>`).join('')}
<div class="card">${yearBars(r)}</div>
<ol class="plan card sec" style="padding-top:18px">${steps.map((x,i)=>`<li${i===steps.length-1?' style="padding-bottom:0"':''}><div class="n" style="background:${x.c};${x.c==='var(--sun)'?'color:#13242b':''}">${esc(x.n)}</div><div><h3>${esc(x.t)}</h3><div class="when">${esc(x.w)}</div><p>${esc(x.p)}</p>${x.chips.length?`<div class="why">${x.chips.map(c=>`<span>${esc(c)}</span>`).join('')}</div>`:''}</div></li>`).join('')||'<li><div>육아휴직을 쓰지 않는 조건이에요.</div></li>'}</ol>
${r.pay.length?`<details class="card sec"><summary style="font-weight:700;cursor:pointer;min-height:32px">월별 예상 육아휴직 급여 보기</summary><table class="paytbl"><thead><tr><th>회차</th><th>시기</th><th class="r">${r.est?'예상':'상한'}</th></tr></thead><tbody>${r.pay.map(p=>`<tr><td>${p.mi}개월째${p.six?' · 6+6':''}</td><td>${ymK(p.at)}</td><td class="r">${p.amt}만 원</td></tr>`).join('')}</tbody></table><p class="hintp" style="margin-top:8px">1~6개월 통상임금 100%(상한 250·200만 원), 7개월째부터 80%(상한 160만 원), 하한 70만 원 기준의 추정치예요. 6+6은 아내도 같은 기간 안에 육아휴직을 쓸 때 적용돼요.</p></details>`:''}
${r.notes.map(n=>`<div class="note" style="background:var(--soft)">${esc(n)}</div>`).join('')}`;
}
$('plan-root').addEventListener('click',e=>{
  if(e.target.id==='plan-edit'){planEdit=true;renderPlan();$('plan-root').scrollIntoView({block:'start'})}
  if(e.target.id==='pf-leave-cancel'){planEdit=false;renderPlan()}
});
$('plan-root').addEventListener('submit',async e=>{
  if(e.target.id!=='pf-leave')return;e.preventDefault();
  const f=new FormData(e.target),num=(k,lo,hi,d)=>{const n=parseInt(f.get(k),10);return Number.isFinite(n)?Math.max(lo,Math.min(hi,n)):d};
  const L={pat_days:num('pat_days',0,30,20),pat_splits:num('pat_splits',1,4,4),pl_months:num('pl_months',1,18,12),pl_splits:num('pl_splits',1,5,4),
    use_months:num('use_months',0,18,12),center_weeks:num('center_weeks',0,4,2),wife:['leave','work','home'].includes(f.get('wife'))?f.get('wife'):'leave',
    wife_return:num('wife_return',0,24,12),daycare:num('daycare',0,36,12),keep_school:f.get('keep_school')==='on',wage:f.get('wage')?num('wage',0,3000,0):''};
  if(L.use_months>L.pl_months)L.use_months=L.pl_months;
  const b=e.target.querySelector('button[type=submit]');b.disabled=true;
  const {error}=await sb.rpc('update_leave_profile',{p:L});b.disabled=false;
  if(error)return toast(KO(error));
  LP=L;HH.leave_profile=L;planEdit=false;renderPlan();toast('추천 일정을 만들었어요');window.scrollTo({top:0});
});


// ---------------- 로그인 · 가족 공간 ----------------
const GV=['loading','config','login','signup','reset','newpw','house','profile'];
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
  // 자동 로그인: '로그인 상태 유지'를 켜면 localStorage(브라우저를 닫아도 유지), 끄면 sessionStorage(창을 닫으면 로그아웃)
  const REM='dq-remember',EM='dq-email';
  const keep=()=>{try{return localStorage.getItem(REM)!=='0'}catch(e){return true}};
  const authStorage={
    getItem:k=>{try{return (keep()?localStorage:sessionStorage).getItem(k)}catch(e){return null}},
    setItem:(k,v)=>{try{(keep()?localStorage:sessionStorage).setItem(k,v)}catch(e){}},
    removeItem:k=>{try{localStorage.removeItem(k);sessionStorage.removeItem(k)}catch(e){}}
  };
  sb=window.supabase.createClient(C.supabaseUrl,C.supabaseKey,{auth:{storage:authStorage,persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  try{$('li-keep').checked=keep();const em=localStorage.getItem(EM);if(em&&keep())$('li-email').value=em}catch(e){}

  $('g-login').addEventListener('submit',e=>{e.preventDefault();busy(e.target,async()=>{
    const on=$('li-keep').checked,email=$('li-email').value.trim();
    try{localStorage.setItem(REM,on?'1':'0');if(on)localStorage.setItem(EM,email);else localStorage.removeItem(EM)}catch(err){}
    const {error}=await sb.auth.signInWithPassword({email,password:$('li-pw').value});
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
  // ---- 맞춤 정보 입력 ----
  async function loadRegions(){
    if(REG)return REG;
    const {data,error}=await sb.from('regions').select('sido,sigungu').limit(1000);
    if(error)throw error;
    REG=new Map();
    for(const r of data){if(!REG.has(r.sido))REG.set(r.sido,new Set());if(r.sigungu)REG.get(r.sido).add(r.sigungu)}
    return REG;
  }
  function fillSgg(sido,cur){
    const set=REG&&REG.get(sido),list=set?[...set].sort((a,b)=>a.localeCompare(b,'ko')):[];
    $('pf-sgg').innerHTML=list.length?'<option value="">선택</option>'+list.map(x=>`<option${x===cur?' selected':''}>${esc(x)}</option>`).join(''):'<option value="">(시·군·구 없음)</option>';
    $('pf-sgg').disabled=!list.length;
  }
  async function showProfileWith(pre){const keep=PF;PF=pre;try{await showProfile(true)}finally{PF=keep}}
  async function showProfile(first){
    gview('profile');$('pf-cancel').hidden=!!first;
    const p=PF||{};
    $('pf-nick').value=p.nickname||'';$('pf-due').value=p.due||'';
    const t=today();$('pf-due').min=ymd(addD(t,-60));$('pf-due').max=ymd(addD(t,300));
    document.querySelectorAll('#pf-sex input').forEach(i=>i.checked=i.value===p.sex);
    $('pf-order').value=String(p.order||1);
    try{
      await loadRegions();
      const sidos=[...REG.keys()].sort((a,b)=>a.localeCompare(b,'ko'));
      $('pf-sido').innerHTML='<option value="">선택</option>'+sidos.map(x=>`<option${x===p.sido?' selected':''}>${esc(x)}</option>`).join('');
      fillSgg(p.sido,p.sigungu);
    }catch(e){gmsg('지역 목록을 불러오지 못했어요. 새로고침해 주세요.')}
  }
  $('pf-sido').addEventListener('change',e=>fillSgg(e.target.value,''));
  $('pf-cancel').addEventListener('click',()=>{$('gate').hidden=true;$('app').hidden=false;gmsg('')});
  $('fam-edit').addEventListener('click',()=>showProfile(false));
  $('g-profile').addEventListener('submit',e=>{e.preventDefault();busy(e.target,async()=>{
    const due=$('pf-due').value,sex=document.querySelector('#pf-sex input:checked')?.value,sido=$('pf-sido').value,sgg=$('pf-sgg').value;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(due))return gmsg('출산 예정일을 골라 주세요.');
    const dd=Math.round((dOf(due)-today())/864e5);if(dd<-60||dd>300)return gmsg('출산 예정일을 다시 확인해 주세요.');
    if(!sex)return gmsg('아기 성별을 골라 주세요. 모르면 "아직 몰라요"를 골라 주세요.');
    if(!sido)return gmsg('사는 시·도를 골라 주세요.');
    if(!$('pf-sgg').disabled&&!sgg)return gmsg('사는 시·군·구를 골라 주세요.');
    const {error}=await sb.rpc('update_household_profile',{p_due:due,p_sex:sex,p_order:+$('pf-order').value,p_sido:sido,p_sigungu:sgg||null,p_nickname:$('pf-nick').value.trim()||null});
    if(error)throw error;
    ME=null;await enter();
  })});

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
      const {data,error}=await sb.from('household_members').select('household_id,role,households(id,name,invite_code,invite_expires_at,due_date,baby_sex,birth_order,sido,sigungu,nickname,leave_profile)').eq('user_id',ME.id).maybeSingle();
      if(error)throw error;
      if(!data){gview('house');return}
      HID=data.household_id;ROLE=data.role;HH=data.households;
      PF=HH.due_date&&HH.baby_sex&&HH.sido?{due:HH.due_date,sex:HH.baby_sex,order:HH.birth_order||1,sido:HH.sido,sigungu:HH.sigungu,nickname:HH.nickname}:null;
      if(!PF){await showProfileWith({due:HH.due_date,sex:HH.baby_sex,order:HH.birth_order||1,sido:HH.sido,sigungu:HH.sigungu,nickname:HH.nickname});return}
      LP=HH.leave_profile&&typeof HH.leave_profile==='object'?HH.leave_profile:null;
      applyProfile();
      await Promise.all([loadAll(),loadBenefits()]);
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
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&HID&&PF)reload()});
}
setInterval(()=>{if(HID&&PF&&!document.hidden){renderHero();renderNext();reload()}},60000);
function renderFamily(){
  if(!HH)return;
  $('fam-name').textContent=HH.name;
  $('fam-who').textContent=`${ME.email} · 구성원 ${HH.members}명${ROLE==='owner'?' · 공간 관리자':''}`;
  $('fam-code').textContent=HH.invite_code;
  const exp=new Date(HH.invite_expires_at),left=Math.ceil((exp-Date.now())/864e5);
  $('fam-exp').textContent=left>0?`아내분이 가입 후 이 코드를 입력하면 같은 공간에 들어와요. ${exp.getMonth()+1}월 ${exp.getDate()}일까지 유효해요.`:'코드가 만료됐어요. 새 코드를 만들어 주세요.';
  $('fam-regen').hidden=ROLE!=='owner';
  if(PF){const d=dueD();$('fam-prof').textContent=`${PF.nickname?PF.nickname+' · ':''}${SEXK[PF.sex]} · ${AMT[PF.order].split(' ')[0]} · ${d.getFullYear()}.${d.getMonth()+1}.${d.getDate()} · ${PF.sido} ${PF.sigungu||''}`}
}
})();
