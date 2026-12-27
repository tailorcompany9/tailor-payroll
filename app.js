const $=s=>document.querySelector(s);
const fmt=v=>{v=Math.round((+v||0)*100)/100;if(Object.is(v,-0))v=0;return v.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})};
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
let state=null;try{state=JSON.parse(localStorage.getItem('payroll-v1')||'null')}catch(e){state=null}

/* ===== المزامنة مع موقع الرواتب (نفس استضافة الفواتير) =====
   web: العمل على الموقع نفسه والحفظ عليه. fixed: نسخة جهاز ثابتة تسحب
   أوتوماتيك مرة يومياً. portable: فلاشة تسحب بس عند «مزامنة المحمول».
   السحب دائماً نسخة طبق الأصل من الموقع ويستبدل نسخة الجهاز. */
const PAYROLL_CFG=window.PAYROLL_CONFIG||{mode:'fixed',siteUrl:'https://tailor-invoice-system.vercel.app'};
const PAYROLL_SITE=(PAYROLL_CFG.siteUrl||'https://tailor-invoice-system.vercel.app').replace(/\/$/,'');
const PAYROLL_API=(PAYROLL_CFG.apiBase||'').replace(/\/$/,'');
function payrollAuthHeaders(){const t=localStorage.getItem('payroll-token');return t?{Authorization:'Bearer '+t}:{}}
let payrollPushT=null;
function payrollStatus(msg){const el=document.querySelector('#payrollSyncStatus');if(el)el.textContent=msg}
function payrollBar(){
  if(document.querySelector('#payrollBar'))return;
  const bar=document.createElement('div');bar.id='payrollBar';
  bar.style.cssText='display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding:8px 12px;background:#fff;border-bottom:1px solid var(--line);font-size:14px';
  const last=localStorage.getItem('payroll-last-sync');
  bar.innerHTML=`<a href="${PAYROLL_SITE}/payroll/" target="_blank" rel="noopener" style="font-weight:800;color:var(--brand-dark)">🌐 فتح موقع الرواتب</a>`
   +(PAYROLL_CFG.mode==='portable'?`<button class="act" onclick="payrollPull(true)">🔄 مزامنة المحمول</button>`:'')
   +(PAYROLL_CFG.mode==='fixed'?`<button class="ghost" onclick="payrollPull(true)">🔄 مزامنة الآن</button>`:'')
   +`<span id="payrollSyncStatus">${PAYROLL_CFG.mode==='web'?'العمل على الموقع — الحفظ على الموقع':(last?'آخر مزامنة: '+new Date(last).toLocaleString('ar-KW'):'لسه ما اتزامنش مع الموقع')}</span>`;
  document.querySelector('header')?.after(bar);
}
async function payrollPull(manual){
  let token=localStorage.getItem('payroll-sync-token')||'';
  if(!token){token=(prompt('الصق رمز المزامنة من موقع الفواتير ← المستخدمون ← رموز المزامنة')||'').trim();
    if(!token){if(manual)alert('لازم رمز المزامنة عشان تسحب نسخة الموقع');return false}
    localStorage.setItem('payroll-sync-token',token)}
  payrollStatus('بيسحب نسخة الموقع…');
  try{
    const r=await fetch(PAYROLL_SITE+'/api/payroll/state',{headers:{Authorization:'Bearer '+token}});
    if(r.status===401){localStorage.removeItem('payroll-sync-token');throw new Error('رمز المزامنة غير صالح، ولّد واحد جديد من الموقع')}
    if(!r.ok)throw new Error('الموقع رد '+r.status);
    const d=await r.json();
    if(!d.state||!Array.isArray(d.state.employees))throw new Error('نسخة الموقع مش سليمة');
    state=d.state;normalizeState(state);
    localStorage.setItem('payroll-v1',JSON.stringify(state));
    localStorage.setItem('payroll-last-sync',new Date().toISOString());
    payrollStatus('آخر مزامنة: '+new Date().toLocaleString('ar-KW')+' ✓ نسخة طبق الأصل من الموقع');
    curMonth=state.months[state.months.length-1];renderNav();render();
    if(manual)toast('اتزامن — نسخة طبق الأصل من الموقع ✓');
    return true;
  }catch(e){payrollStatus('المزامنة ما كملتش: '+e.message);if(manual)alert('المزامنة ما كملتش: '+e.message);return false}
}
function payrollAutoDaily(){
  if(PAYROLL_CFG.mode!=='fixed')return;
  const check=()=>{const last=localStorage.getItem('payroll-last-sync');
    if(!last||new Date(last).toDateString()!==new Date().toDateString())payrollPull(false)};
  check();setInterval(check,30*60*1000);
}
function payrollPush(){
  if(PAYROLL_CFG.mode!=='web')return;
  clearTimeout(payrollPushT);
  payrollPushT=setTimeout(async()=>{
    try{const r=await fetch(PAYROLL_API+'/api/payroll/state',{method:'PUT',headers:{'content-type':'application/json',...payrollAuthHeaders()},body:JSON.stringify({state})});
      if(r.status===409){payrollStatus('⚠ السيستم اتفضّى وبدأ من جديد — حدّث الصفحة');alert('بيانات الرواتب اتفضّت وبدأت من جديد. حدّث الصفحة قبل أي تعديل عشان ما ترجعش بيانات قديمة.');return}
      if(!r.ok)throw new Error(r.status);
      payrollStatus('اتحفظ على الموقع ✓ '+new Date().toLocaleTimeString('ar-KW'));
    }catch(e){payrollStatus('⚠ الحفظ على الموقع ما كملش — ما تقفلش، جرّب تاني');alert('الحفظ على الموقع ما كملش. ما تقفلش الصفحة وجرّب أي تعديل تاني.')}
  },600);
}

let page='home', curMonth=null, search='', deptFilter='', stmtEmp=null, editingPayEmp=null, kashfFilter='', homeYear=null;
function save(){try{localStorage.setItem('payroll-v1',JSON.stringify(state))}catch(e){alert(tr('تعذر الحفظ على الجهاز، التعديل لم يُحفظ. نزّل نسخة احتياطية من صفحة تصدير إكسيل.'));return false}toast('تم الحفظ ✓');payrollPush();return true}
let toastT;function toast(m){const t=$('#toast');t.textContent=m;t.style.display='block';clearTimeout(toastT);toastT=setTimeout(()=>t.style.display='none',2200)}
function payrollLoading(msg){
  const m=document.querySelector('#main');
  if(m)m.innerHTML=`<div class="panel" style="text-align:center;padding:44px 18px"><div style="font-size:42px">🧾</div><h2>${msg||'بيحمّل بيانات الرواتب…'}</h2><p>استنى ثواني، البيانات جاية من الموقع.</p></div>`;
}
function payrollLoadError(msg){
  const m=document.querySelector('#main');
  if(m)m.innerHTML=`<div class="panel" style="text-align:center;padding:40px 18px"><h2>برنامج الرواتب</h2><p>${esc(msg)}</p><p style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap"><button class="act" onclick="init()">🔄 حاول تاني</button></p></div>`;
}

async function payrollLoginScreen(){
  let setup=false;
  try{const r=await fetch(PAYROLL_API+'/api/payroll/auth',{cache:'no-store',headers:payrollAuthHeaders()});const d=await r.json();setup=!!d.setup}catch(e){}
  const m=document.querySelector('#main');
  m.innerHTML=`<div class="panel" style="max-width:420px;margin:30px auto;text-align:center">
    <div style="font-size:42px">🧾</div><h2>${setup?'حط كلمة سر للرواتب':'دخول الرواتب'}</h2>
    <p>${setup?'أول مرة: اختار كلمة سر خاصة بالرواتب، هتدخل بيها بعد كده.':'اكتب كلمة سر الرواتب.'}</p>
    <input id="payPw" type="password" placeholder="كلمة سر الرواتب" style="width:100%;text-align:center;margin:8px 0" autocomplete="current-password">
    ${setup?'<input id="payPw2" type="password" placeholder="اكتبها تاني للتأكيد" style="width:100%;text-align:center;margin:8px 0" autocomplete="new-password">':''}
    <div id="payPwErr" style="color:#c0392b;font-weight:700;min-height:24px"></div>
    <button class="act" style="width:100%" onclick="payrollLogin(${setup})">${setup?'حفظ والدخول':'دخول'}</button></div>`;
  const inp=document.querySelector('#payPw');inp?.focus();
  inp?.addEventListener('keydown',e=>{if(e.key==='Enter')payrollLogin(setup)});
}
async function payrollLogin(setup){
  const password=document.querySelector('#payPw').value;
  const confirm=setup?document.querySelector('#payPw2').value:'';
  const err=document.querySelector('#payPwErr');
  try{
    const r=await fetch(PAYROLL_API+'/api/payroll/auth',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password,confirm})});
    const d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||'تعذر الدخول');
    if(d.token)localStorage.setItem('payroll-token',d.token);
    init();
  }catch(e){err.textContent=e.message}
}
async function init(){
  payrollLoading();
  try{
    if(PAYROLL_CFG.mode==='web'){
      const ctl=typeof AbortController!=='undefined'?new AbortController():null;
      const timer=ctl?setTimeout(()=>ctl.abort(),25000):null;
      let r;
      try{r=await fetch(PAYROLL_API+'/api/payroll/state',{credentials:'same-origin',cache:'no-store',headers:payrollAuthHeaders(),signal:ctl?ctl.signal:undefined})}
      finally{if(timer)clearTimeout(timer)}
      if(r.status===401||r.status===403){await payrollLoginScreen();return}
      if(!r.ok)throw new Error('الموقع رد '+r.status);
      const d=await r.json();state=d.state;
      if(!state||!Array.isArray(state.employees))throw new Error('بيانات الرواتب اللي وصلت مش سليمة');
    }
    if(!state){
      state={employees:[],movements:[],monthly:{},history:[],startMonth:'2026-12',months:['2026-12'],statementMonths:['2026-12'],settings:{},resetEpoch:1};
      localStorage.setItem('payroll-v1',JSON.stringify(state));
    }
    normalizeState(state);curMonth=state.months[state.months.length-1];stmtEmp=state.employees[0]?.id;applySettings();renderNav();payrollBar();render();payrollAutoDaily();
  }catch(e){payrollLoadError('تعذر تحميل بيانات الرواتب من الموقع. اتأكد من النت وحاول تاني.')}
}
const PAGES=[['home','🏠 الرئيسية'],['employees','👥 الموظفون'],['movements','📅 الحركات اليومية'],['payroll','💰 الرواتب الشهرية'],['loans','💵 السلف'],['statement','🧾 كشف حساب'],['export','📥 تصدير إكسيل'],['audit','🔍 مراجعة الشيت'],['settings','⚙️ الإعدادات']];
function renderNav(){const cur=PAGES.find(([k])=>k===page);$('#nav').innerHTML=`<div class="navdrop"><button class="navtoggle" onclick="toggleNav(event)" aria-haspopup="true">☰ ${cur?cur[1]:''} ▾</button><div class="navmenu" id="navMenu">${PAGES.map(([k,l])=>`<button class="${page===k?'active':''}" onclick="go('${k}')">${l}</button>`).join('')}</div></div>`}
function toggleNav(e){e.stopPropagation();$('#navMenu')?.classList.toggle('open')}
document.addEventListener('click',e=>{if(!e.target.closest('.navdrop'))$('#navMenu')?.classList.remove('open')});
document.addEventListener('keydown',e=>{if(e.key==='Escape')$('#navMenu')?.classList.remove('open')});
function go(p){page=p;search='';editingPayEmp=null;kashfFilter='';renderNav();render();window.scrollTo(0,0)}
function isRealEmp(e){return !!(e&&(String(e.dept||'').trim()||String(e.job||'').trim()||String(e.type||'').trim()||+e.salary||+e.rate1||+e.rate2||+e.bank||+e.insurance))}
function realEmps(){return state.employees.filter(isRealEmp)}
/* حذف الموظف = آخر شهر داوم فيه: يفضل في كشوف الشهور لحد الشهر ده،
   ويختفي من كشوف الشهور اللي بعده، وبياناته وحركاته ما تتمسحش */
function empActiveIn(e,ym){return isRealEmp(e)&&(!e.lastMonth||ym<=e.lastMonth)}
function realEmpsIn(ym){return state.employees.filter(e=>empActiveIn(e,ym))}
function render(){if(document.body)document.body.dataset.page=page;({home:pgHome,employees:pgEmployees,movements:pgMovements,payroll:pgPayroll,loans:pgLoans,statement:pgStatement,export:pgExport,audit:pgAudit,settings:pgSettings})[page]()}
/* شريط تمرير أفقي ثابت باين دايماً أسفل الشاشة، متزامن مع كل جدول عريض */
function setupHScroll(){document.querySelectorAll('.tblwrap').forEach(w=>{
  let bar=w.nextElementSibling;
  if(!bar||!bar.classList.contains('hscroll')){bar=document.createElement('div');bar.className='hscroll';bar.setAttribute('aria-hidden','true');bar.innerHTML='<div></div>';w.after(bar);
    let lock=false;
    bar.addEventListener('scroll',()=>{if(lock)return;lock=true;w.scrollLeft=bar.scrollLeft;lock=false});
    w.addEventListener('scroll',()=>{if(lock)return;lock=true;bar.scrollLeft=w.scrollLeft;lock=false});
    const upd=()=>{const need=w.scrollWidth>w.clientWidth+2;bar.style.display=need?'':'none';bar.firstChild.style.width=w.scrollWidth+'px';if(Math.abs(bar.scrollLeft-w.scrollLeft)>1)bar.scrollLeft=w.scrollLeft};
    bar._upd=upd;if(window.ResizeObserver){const ro=new ResizeObserver(upd);ro.observe(w);const t=w.querySelector('table');if(t)ro.observe(t)}}
  bar._upd&&bar._upd()})}
const _render0=render;render=function(){_render0();requestAnimationFrame(setupHScroll)};


/* ---------- الشهور: الرواتب أوتوماتيك، والتحديد لكشف الحساب بس ---------- */
function months(){return monthsOf(state)}
function stmtMonths(){return statementMonthsOf(state)}
function curMonthObj(){return months().find(m=>m.key===curMonth)||months()[months().length-1]}
function monthsBtn(){return `<button class="ghost" onclick="monthsForm()">🗓 تحديد شهور كشف الحساب</button>`}
function monthsForm(){
  const dlg=$('#dlg');const ms=stmtMonths();
  dlg.innerHTML=`<h2>🗓 تحديد شهور كشف الحساب</h2>
  <p style="margin:4px 0 12px;line-height:1.8">التحديد ده لكشف الحساب بس. الرواتب الشهرية أوتوماتيك: أول ما الشهر يبدأ بيتحسب على طول من غير ما تحدده.</p>
  <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px">${ms.map(m=>`<span style="background:#eef6f1;border:1px solid #cfe0d7;border-radius:20px;padding:5px 12px">${m.label} <button class="danger" style="padding:1px 8px" onclick="delMonth('${m.key}')" title="حذف الشهر من كشف الحساب">✕</button></span>`).join('')}</div>
  <form class="grid" method="dialog" onsubmit="addMonth(event)">
  <label>إضافة شهر<input name="ym" type="month" required></label>
  <div style="display:flex;gap:8px;align-items:end"><button class="act">➕ إضافة الشهر</button></div></form>
  <form class="grid" method="dialog" onsubmit="setMonthRange(event)" style="margin-top:12px">
  <label>من شهر<input name="from" type="month" value="${ms[0].key}" required></label>
  <label>إلى شهر<input name="to" type="month" value="${ms[ms.length-1].key}" required></label>
  <div style="display:flex;gap:8px;align-items:end"><button class="act">تطبيق الفترة</button>
  <button class="ghost" type="button" onclick="document.querySelector('#dlg').close()">إغلاق</button></div></form>`;
  dlg.showModal();
}
function refreshMonths(){normalizeState(state);save();monthsForm();render()}
function addMonth(ev){ev.preventDefault();const ym=new FormData(ev.target).get('ym');if(!ym)return;
  if(ym<'2020-01'||ym>ymFromIndex(ymIndex(currentYm())+60)){toast('الشهر ده بعيد قوي، اتأكد من السنة');return}
  if(state.statementMonths.includes(ym)){toast('الشهر ده موجود أصلاً');return}
  state.statementMonths.push(ym);refreshMonths();}
function delMonth(ym){if(state.statementMonths.length<=1){toast('لازم يفضل شهر واحد على الأقل');return}
  state.statementMonths=state.statementMonths.filter(m=>m!==ym);refreshMonths();}
function setMonthRange(ev){ev.preventDefault();const f=new FormData(ev.target);
  let [y1,m1]=f.get('from').split('-').map(Number);const [y2,m2]=f.get('to').split('-').map(Number);
  if(y1*12+m1>y2*12+m2){toast('شهر البداية بعد شهر النهاية');return}
  const list=[];while(y1*12+m1<=y2*12+m2){list.push(`${y1}-${String(m1).padStart(2,'0')}`);m1++;if(m1>12){m1=1;y1++}if(list.length>120){toast('الفترة كبيرة قوي، أقصى حاجة 120 شهر');return}}
  state.statementMonths=list;refreshMonths();}

/* ---------- سجل تعديلات الموظف ---------- */
function logEdit(empId,text){
  state.history=state.history||[];
  state.history.unshift({id:Date.now()+Math.random(),ts:new Date().toLocaleString('ar-EG'),empId,text});
  if(state.history.length>5000)state.history.length=5000;
}
function empHistory(id){
  const e=state.employees.find(x=>x.id===id);if(!e)return;
  const list=(state.history||[]).filter(h=>h.empId===id);
  const dlg=$('#dlg');
  dlg.innerHTML=`<h2>📋 تعديلات ${esc(e.name)}</h2>
  ${list.length?`<div style="max-height:55vh;overflow:auto">${list.map(h=>`<div style="border-bottom:1px solid #e6efe9;padding:8px 2px"><div>${esc(h.text)}</div><div style="color:#5a7268;font-size:12px">${esc(h.ts)}</div></div>`).join('')}</div>`
    :'<p>لسه ما فيش تعديلات متسجلة على الموظف ده. أي تعديل من دلوقتي هيظهر هنا.</p>'}
  <div style="display:flex;gap:8px;margin-top:14px"><button class="ghost" type="button" onclick="document.querySelector('#dlg').close()">إغلاق</button></div>`;
  dlg.showModal();
}
function empNameCell(e){return `<td class="name" style="cursor:pointer" title="اضغط لعرض تعديلات الموظف" onclick="empHistory(${e.id})">${esc(e.name)}</td>`}

/* ---------- الرئيسية ---------- */
/* جدول لكل سنة بشهورها الـ12 بس، وكل سنة شهورها برواتبهم.
   الشهر اللي لسه ما بدأش أو قبل بداية الشغل يظهر «—» لحد ما يبدأ ويتحسب. */
function homeYearStats(all){
  const auto=months();
  const autoKeys=new Set(auto.map(m=>m.key));
  const firstYear=Number(auto[0].key.slice(0,4));
  const lastYear=Number(auto[auto.length-1].key.slice(0,4));
  const years=[];
  for(let y=lastYear;y>=firstYear;y--){
    const stats=[];
    for(let m=1;m<=12;m++){
      const key=`${y}-${String(m).padStart(2,'0')}`;
      const label=makeMonth(key).label;
      const monthName=label.replace(/ \d{4}$/,'');
      if(!autoKeys.has(key)){
        stats.push({key,label,monthName,active:false,present:null,travelers:null,total:null,salaries:null,bank:null,cash:null,remaining:null});
        continue;
      }
      const rows=all[key]||{};
      const real=realEmpsIn(key);
      const travelers=real.filter(e=>rows[e.id]?.traveling).length;
      const subset={};for(const e of real)subset[e.id]=rows[e.id];
      const t=monthTotals(subset);
      stats.push({key,label,monthName,active:true,present:real.length-travelers,travelers,total:real.length,
        salaries:(t.bank||0)+(t.cash||0),bank:t.bank||0,cash:t.cash||0,remaining:t.remaining||0});
    }
    years.push({year:y,stats});
  }
  return years;
}
function homeNames(key,kind){
  const rows=computeAll(state)[key]||{};
  const list=realEmpsIn(key).filter(e=>kind==='travelers'?rows[e.id]?.traveling:!rows[e.id]?.traveling);
  const title=kind==='travelers'?'✈️ المسافرون':'المداومون';
  const dlg=$('#dlg');
  dlg.innerHTML=`<h2 style="margin:0 0 6px">${title} — ${makeMonth(key).label}</h2>
  <div style="color:#5a7268;margin-bottom:10px">${list.length} موظف</div>
  <div style="max-height:55vh;overflow:auto;border:1px solid #d9e6df;border-radius:10px;padding:6px 12px">
  ${list.map(e=>`<div style="display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid #e6efe9;padding:8px 2px"><b>${esc(e.name)}</b><span style="color:#5a7268">${esc((e.dept||'').trim())}</span></div>`).join('')||'<div style="padding:10px 2px">لا يوجد موظفون</div>'}
  </div>
  <div style="display:flex;gap:8px;margin-top:14px"><button class="ghost" type="button" onclick="document.querySelector('#dlg').close()">إغلاق</button></div>`;
  dlg.showModal();
}
function homeCountBtn(x,kind){
  if(!x.active)return '—';
  const n=kind==='travelers'?x.travelers:x.present;
  const label=kind==='travelers'?'المسافرين':'المداومين';
  return `<button type="button" title="اضغط لعرض أسماء ${label} في ${x.label}" onclick="homeNames('${x.key}','${kind}')" style="background:none;border:0;color:#0b6b4f;font:inherit;font-weight:700;cursor:pointer;text-decoration:underline;text-underline-offset:3px;padding:2px 6px">${kind==='travelers'&&n?'✈️ ':''}${n}</button>`;
}
function homeChart(stats){
  const colors=['#0b6b4f','#b8860b','#1d7a8c','#7a4f9d','#c0392b','#2e7d32','#ef6c00','#455a64','#8e24aa','#00838f','#6d4c41','#3949ab'];
  const active=stats.filter(x=>x.active);
  const total=active.reduce((a,x)=>a+Math.max(0,x.salaries||0),0);
  const cx=170,cy=170,r=132,ir=76;
  const pt=(rad,ang)=>[(cx+rad*Math.cos(ang)).toFixed(2),(cy+rad*Math.sin(ang)).toFixed(2)];
  let ang=-Math.PI/2,slices='';
  if(total>0){
    slices=active.map((x,i)=>{
      const val=Math.max(0,x.salaries||0);if(!val)return '';
      const sweep=val/total*Math.PI*2,start=ang,end=ang+sweep;ang=end;
      const pct=(val/total*100).toFixed(1);
      const title=`<title>${x.label}: ${fmt(x.salaries)} د.ك (${pct}%)</title>`;
      const stroke=x.key===curMonth?' stroke="#17352b" stroke-width="4"':' stroke="#fff" stroke-width="2"';
      if(sweep>=Math.PI*2-0.0001)
        return `<circle cx="${cx}" cy="${cy}" r="${(r+ir)/2}" fill="none" stroke="${colors[stats.indexOf(x)%12]}" stroke-width="${r-ir}">${title}</circle>`;
      const [x1,y1]=pt(r,start),[x2,y2]=pt(r,end),[x3,y3]=pt(ir,end),[x4,y4]=pt(ir,start);
      const large=sweep>Math.PI?1:0;
      return `<path d="M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} L ${x3} ${y3} A ${ir} ${ir} 0 ${large} 0 ${x4} ${y4} Z" fill="${colors[stats.indexOf(x)%12]}"${stroke}>${title}</path>`;
    }).join('');
  }else{
    slices=`<circle cx="${cx}" cy="${cy}" r="${(r+ir)/2}" fill="none" stroke="#cfd8d2" stroke-width="${r-ir}"><title>لا توجد رواتب بعد</title></circle>`;
  }
  const yearTotal=active.reduce((a,x)=>a+(x.salaries||0),0);
  const legend=stats.map((x,i)=>{
    const pct=x.active&&total>0?(Math.max(0,x.salaries||0)/total*100).toFixed(1):'0.0';
    return `<div style="display:flex;align-items:center;gap:8px;min-width:190px;flex:1 1 190px;padding:5px 8px;border-radius:9px;${x.key===curMonth?'background:#fff8e6;font-weight:700':''}">
      <span style="width:16px;height:16px;border-radius:50%;flex:0 0 auto;background:${x.active?colors[i%12]:'#cfd8d2'}"></span>
      <span style="flex:1">${x.monthName}</span><span style="white-space:nowrap">${x.active?fmt(x.salaries)+' د.ك':'—'}</span><span style="color:#5a7268;min-width:52px;text-align:left">${x.active?pct+'%':''}</span></div>`;
  }).join('');
  return `<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:10px 26px;padding:6px 0 14px">
    <svg role="img" aria-label="رسم بياني دائري لإجمالي رواتب شهور السنة" viewBox="0 0 340 340" style="display:block;width:min(340px,88vw);height:auto;flex:0 1 340px">
      ${slices}
      <text x="${cx}" y="${cy-8}" text-anchor="middle" font-size="17" fill="#5a7268">إجمالي السنة</text>
      <text x="${cx}" y="${cy+24}" text-anchor="middle" font-size="25" font-weight="800" fill="#17352b">${fmt(yearTotal)}</text>
      <text x="${cx}" y="${cy+48}" text-anchor="middle" font-size="15" fill="#5a7268">د.ك</text>
    </svg>
    <div style="display:flex;flex-wrap:wrap;gap:2px 14px;flex:1 1 420px;max-width:760px">${legend}</div>
  </div>`;
}
function pgHome(){
  const all=computeAll(state);
  const years=homeYearStats(all);
  const flat=years.flatMap(y=>y.stats);
  const cur=flat.find(x=>x.key===curMonth)||flat.filter(x=>x.active).pop();
  if(!years.some(y=>y.year===homeYear))homeYear=Number(cur.key.slice(0,4));
  const yearPanels=years.filter(y=>y.year===homeYear).map(({year,stats})=>{
    const active=stats.filter(x=>x.active);
    const sum=k=>active.reduce((a,x)=>a+(x[k]||0),0);
    const rows=stats.map(x=>`<tr${x.key===curMonth?' style="background:#fff8e6"':''}><td class="name">${x.label}</td><td>${x.active?x.total:'—'}</td><td>${homeCountBtn(x,'present')}</td><td>${homeCountBtn(x,'travelers')}</td><td>${x.active?`<b>${fmt(x.salaries)}</b>`:'—'}</td></tr>`).join('');
    return `<div class="panel"><h2>📊 رواتب سنة ${year}</h2>${homeChart(stats)}
    <div class="tblwrap" style="max-height:none;min-height:0"><table>
    <thead><tr><th>الشهر</th><th>إجمالي الموظفين</th><th>مداوم</th><th>مسافر</th><th>رواتب</th></tr></thead>
    <tbody>${rows}</tbody>
    <tfoot><tr><td class="name">إجمالي سنة ${year}</td><td></td><td></td><td></td><td>${fmt(sum('salaries'))}</td></tr></tfoot>
    </table></div></div>`;
  }).join('');
  $('#main').innerHTML=`
  <div class="toolbar"><label style="font-weight:700">السنة <select onchange="homeYear=+this.value;pgHome()">${years.map(y=>`<option value="${y.year}" ${homeYear===y.year?'selected':''}>${y.year}</option>`).join('')}</select></label></div>
  ${yearPanels}`;
}

/* ---------- الموظفون ---------- */
function empList(){const q=search.trim();return state.employees.filter(e=>(!q||e.name.includes(q)||(e.dept||'').includes(q)||(e.job||'').includes(q))&&(!deptFilter||(e.dept||'').trim()===deptFilter))}
function empRows(){return empList().map(e=>`<tr><td>${e.id}</td><td class="name" style="cursor:pointer" title="اضغط لعرض تعديلات الموظف" onclick="empHistory(${e.id})">${esc(e.name)}${e.lastMonth?`<div style="color:#c0392b;font-size:12.5px;font-weight:700">آخر شهر داوم فيه: ${makeMonth(e.lastMonth).label}</div>`:''}</td><td>${esc(e.dept)}</td><td>${esc(e.job)}</td><td>${esc(e.type)}</td><td>${fmt(e.salary)}</td><td>${fmt(e.rate1)}</td><td>${fmt(e.rate2)}</td><td>${fmt(e.bank)}</td><td class="${payCellClass('insurance',e.insurance)}">${fmt(e.insurance)}</td>
  <td style="white-space:nowrap"><button class="ghost" onclick="empForm(${e.id})">تعديل</button> <button class="danger" onclick="delEmp(${e.id})">${e.lastMonth?'تعديل آخر شهر':'حذف'}</button></td></tr>`).join('')}
/* تحديث النتائج فقط من غير إعادة رسم خانة البحث، عشان الكتابة ما تفقدش التركيز ولا تقفل لوحة المفاتيح */
function updateEmpRows(){const b=$('#empRows');if(b)b.innerHTML=empRows();const c=$('#empCount');if(c)c.textContent=empList().length+' موظف'}
function pgEmployees(){
  const depts=[...new Set(state.employees.map(e=>e.dept.trim()).filter(Boolean))];
  $('#main').innerHTML=`
  <div class="toolbar"><input type="search" placeholder="ابحث بالاسم أو القسم أو الوظيفة…" value="${esc(search)}" oninput="search=this.value;updateEmpRows()">
  <select onchange="deptFilter=this.value;updateEmpRows()"><option value="">كل الأقسام</option>${depts.map(d=>`<option ${deptFilter===d?'selected':''}>${esc(d)}</option>`).join('')}</select>
  <button class="act" onclick="empForm()">➕ موظف جديد</button><button class="ghost" onclick="document.querySelector('#empImportFile').click()">📥 استيراد إكسيل</button><input id="empImportFile" type="file" accept=".xlsx,.csv" style="display:none" onchange="importEmployeesFile(this)"><span id="empCount">${empList().length} موظف</span></div>
  <div class="tblwrap"><table><thead><tr><th>#</th><th>اسم الموظف</th><th>القسم</th><th>الوظيفة</th><th>نوع الأجر</th><th>الراتب الثابت</th><th>قطعة 1</th><th>قطعة 2</th><th>البنك</th><th>التأمين</th><th></th></tr></thead>
  <tbody id="empRows">${empRows()}</tbody></table></div>`;
}
/* ---------- استيراد بيانات الموظفين من شيت إكسيل ----------
   يقرأ صفحة «بيانات الموظفين» لو موجودة، وإلا أول صفحة فيها عنوان
   «اسم الموظف». معاينة قبل التنفيذ: الجديد يتضاف، والموجود بنفس
   الاسم تتحدّث بياناته، ومفيش حاجة تتمسح. */
const EMP_IMPORT_HEADERS={name:['اسم الموظف','الاسم','name'],dept:['القسم','dept','department'],job:['الوظيف','الوظيفة','الوظيفه','job'],type:['نوع الاجر','نوع الأجر','نوع اجر','type'],salary:['الراتب الثابت','الراتب','salary'],rate1:['قطعه 1','قطعة 1','قطعه1','العمولة','العموله','rate1'],rate2:['قطعه 2','قطعة 2','قطعه2','عمولة الموديل','عموله الموديل','rate2'],bank:['البنك','bank'],insurance:['التامين','التأمين','insurance']};
function normHeader(s){return String(s??'').trim().toLowerCase().replace(/[ً-ٰٟ]/g,'').replace(/[إأآ]/g,'ا').replace(/ة/g,'ه').replace(/\s+/g,' ')}
function xmlDecode(s){return String(s??'').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&#(\d+);/g,(m,n)=>String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi,(m,n)=>String.fromCodePoint(parseInt(n,16))).replace(/&amp;/g,'&')}
async function unzipEntries(buf){
  const dv=new DataView(buf),u8=new Uint8Array(buf);let eocd=-1;
  for(let i=buf.byteLength-22;i>=Math.max(0,buf.byteLength-66000);i--){if(dv.getUint32(i,true)===0x06054b50){eocd=i;break}}
  if(eocd<0)throw new Error('الملف مش إكسيل سليم');
  const count=dv.getUint16(eocd+10,true);let off=dv.getUint32(eocd+16,true);const files={};
  const dec=new TextDecoder();
  for(let n=0;n<count;n++){
    if(dv.getUint32(off,true)!==0x02014b50)break;
    const method=dv.getUint16(off+10,true),csize=dv.getUint32(off+20,true);
    const nlen=dv.getUint16(off+28,true),elen=dv.getUint16(off+30,true),clen=dv.getUint16(off+32,true);
    const name=dec.decode(u8.subarray(off+46,off+46+nlen));
    const lho=dv.getUint32(off+42,true);
    const lnlen=dv.getUint16(lho+26,true),lelen=dv.getUint16(lho+28,true);
    const data=u8.subarray(lho+30+lnlen+lelen,lho+30+lnlen+lelen+csize);
    files[name]={method,data};off+=46+nlen+elen+clen;
  }
  return async name=>{
    const f=files[name];if(!f)return null;
    if(f.method===0)return dec.decode(f.data);
    const stream=new Blob([f.data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return await new Response(stream).text();
  };
}
function sheetRows(xml,shared){
  const rows=[];
  for(const rm of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)){
    const cells=[];
    for(const cm of rm[1].matchAll(/<c\s+([^>]*)>([\s\S]*?)<\/c>|<c\s+([^>]*)\/>/g)){
      const attrs=cm[1]||cm[3]||'',inner=cm[2]||'';
      const ref=(attrs.match(/r="([A-Z]+)\d+"/)||[])[1];if(!ref)continue;
      let col=0;for(const ch of ref)col=col*26+(ch.charCodeAt(0)-64);col--;
      const t=(attrs.match(/t="([^"]+)"/)||[])[1];
      let val='';
      if(t==='inlineStr')val=[...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(m=>xmlDecode(m[1])).join('');
      else{const vm=inner.match(/<v>([\s\S]*?)<\/v>/);if(vm)val=t==='s'?shared[+vm[1]]??'':xmlDecode(vm[1])}
      cells[col]=val;
    }
    rows.push(cells);
  }
  return rows;
}
async function readXlsxSheets(file){
  const get=await unzipEntries(await file.arrayBuffer());
  const wb=await get('xl/workbook.xml');if(!wb)throw new Error('الملف مش إكسيل سليم');
  const rels=await get('xl/_rels/workbook.xml.rels')||'';
  const relMap={};for(const m of rels.matchAll(/<Relationship[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g))relMap[m[1]]=m[2];
  for(const m of rels.matchAll(/<Relationship[^>]*Target="([^"]+)"[^>]*Id="([^"]+)"/g))relMap[m[2]]=m[1];
  let shared=[];
  const ss=await get('xl/sharedStrings.xml');
  if(ss)shared=[...ss.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(si=>[...si[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(m=>xmlDecode(m[1])).join(''));
  const sheets=[];
  for(const m of wb.matchAll(/<sheet[^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g)){
    let target=relMap[m[2]]||'';target=target.replace(/^\//,'').replace(/^xl\//,'');
    const xml=await get('xl/'+target);if(xml)sheets.push({name:xmlDecode(m[1]),rows:sheetRows(xml,shared)});
  }
  return sheets;
}
function employeesFromRows(rows){
  const nameAliases=EMP_IMPORT_HEADERS.name.map(normHeader);
  const hi=rows.findIndex(r=>r.some(c=>nameAliases.includes(normHeader(c))));
  if(hi<0)return null;
  const colOf={};
  rows[hi].forEach((c,i)=>{const h=normHeader(c);for(const k of Object.keys(EMP_IMPORT_HEADERS))if(EMP_IMPORT_HEADERS[k].map(normHeader).includes(h)&&!(k in colOf))colOf[k]=i});
  const num=v=>{const n=parseFloat(String(v??'').replace(/[,\s]/g,''));return isFinite(n)&&n>0?n:0};
  const out=[];
  for(const r of rows.slice(hi+1)){
    const name=String(r[colOf.name]??'').trim();if(!name)continue;
    const txt=v=>{const s=String(v??'').trim();return s==='0'?'':s};
    out.push({name,dept:txt(r[colOf.dept]),job:txt(r[colOf.job]),type:txt(r[colOf.type]),
      salary:num(r[colOf.salary]),rate1:num(r[colOf.rate1]),rate2:num(r[colOf.rate2]),bank:num(r[colOf.bank]),insurance:num(r[colOf.insurance])});
  }
  return out;
}
let pendingEmpImport=null;
async function importEmployeesFile(input){
  const file=input.files?.[0];input.value='';if(!file)return;
  try{
    let list=null;
    if(/\.csv$/i.test(file.name)){
      const text=await file.text();
      list=employeesFromRows(text.split(/\r?\n/).map(l=>l.split(/[,;\t]/)));
    }else{
      const sheets=await readXlsxSheets(file);
      const preferred=sheets.find(s=>normHeader(s.name)===normHeader('بيانات الموظفين'));
      list=(preferred&&employeesFromRows(preferred.rows))||null;
      if(!list)for(const s of sheets){list=employeesFromRows(s.rows);if(list)break}
    }
    if(!list||!list.length){alert('ما لقيتش بيانات موظفين في الملف. لازم يبقى فيه صفحة «بيانات الموظفين» أو عنوان «اسم الموظف».');return}
    const existing=new Map(state.employees.map(e=>[e.name.trim(),e]));
    const seen=new Set();let added=0,updated=0,dup=0;
    for(const d of list){if(seen.has(d.name)){dup++;continue}seen.add(d.name);if(existing.has(d.name))updated++;else added++}
    pendingEmpImport=list;
    const dlg=$('#dlg');
    dlg.innerHTML=`<h2 style="margin:0 0 10px">استيراد بيانات الموظفين</h2>
    <p style="margin:0 0 12px;line-height:1.9">الملف فيه <b>${list.length}</b> موظف: <b>${added}</b> جديد هيتضاف، و<b>${updated}</b> موجود بنفس الاسم هتتحدّث بياناته (القسم والوظيفة ونوع الأجر والراتب والقطعة والبنك والتأمين).${dup?`<br>وفيه ${dup} اسم مكرر جوه الملف نفسه هيتاخد أول واحد بس.`:''}<br>مفيش أي موظف هيتمسح، والحركات والرواتب القديمة زي ما هي.</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="act" type="button" onclick="applyEmpImport()">استيراد</button>
    <button class="ghost" type="button" onclick="pendingEmpImport=null;document.querySelector('#dlg').close()">إلغاء</button></div>`;
    dlg.showModal();
  }catch(e){alert('تعذر قراءة الملف: '+e.message)}
}
function applyEmpImport(){
  if(!pendingEmpImport)return;
  const existing=new Map(state.employees.map(e=>[e.name.trim(),e]));
  const seen=new Set();let added=0,updated=0;
  for(const d of pendingEmpImport){
    if(seen.has(d.name))continue;seen.add(d.name);
    const e=existing.get(d.name);
    if(e){Object.assign(e,d);logEdit(e.id,'تحديث بيانات الموظف من استيراد إكسيل');updated++}
    else{const nid=Math.max(0,...state.employees.map(x=>x.id))+1;state.employees.push({id:nid,...d});logEdit(nid,'إضافة الموظف من استيراد إكسيل');added++}
  }
  pendingEmpImport=null;$('#dlg').close();save();pgEmployees();
  toast(`اتستورد: ${added} جديد و${updated} اتحدّث ✓`);
}
function empForm(id){
  const e=id?state.employees.find(x=>x.id===id):{name:'',dept:'',job:'',type:'ثابت',salary:0,rate1:0,rate2:0,bank:0,insurance:20};
  const dlg=$('#dlg');
  dlg.innerHTML=`<h2>${id?'تعديل موظف':'موظف جديد'}</h2><form class="grid" method="dialog" onsubmit="saveEmp(event,${id||0})">
  ${[['name','اسم الموظف','text'],['dept','القسم','text'],['job','الوظيفة','text'],['type','نوع الأجر (ثابت / قطعة / ثابت + عموله)','text'],['salary','الراتب الثابت','number'],['rate1','قطعة 1','number'],['rate2','قطعة 2','number'],['bank','البنك','number'],['insurance','التأمين','number']]
    .map(([k,l,t])=>`<label>${l}<input name="${k}" type="${t}" step="any" ${t==='number'?'min="0" inputmode="decimal"':''} ${k==='dept'?'list="deptList"':k==='job'?'list="jobList"':k==='type'?'list="typeList"':''} value="${esc(e[k])}" ${k==='name'?'required':''} ${id&&['salary','rate1','rate2','bank','insurance'].includes(k)?'disabled':''}></label>`).join('')}
  <datalist id="deptList">${[...new Set(state.employees.map(x=>(x.dept||'').trim()).filter(Boolean))].map(d=>`<option value="${esc(d)}">`).join('')}</datalist>
  <datalist id="jobList">${[...new Set(state.employees.map(x=>(x.job||'').trim()).filter(Boolean))].map(d=>`<option value="${esc(d)}">`).join('')}</datalist>
  <datalist id="typeList"><option value="ثابت"><option value="قطعه"><option value="ثابت + عموله"></datalist>
  ${id?'<p style="grid-column:1/-1;margin:0;color:#5a7268">الراتب والعمولة وعمولة الموديل والبنك والتأمين تتعدل من الرواتب الشهرية في الشهر المطلوب، وتسري عليه وعلى اللي بعده بس.</p>':''}
  <div style="display:flex;gap:8px"><button class="act">حفظ</button><button class="ghost" type="button" onclick="document.querySelector('#dlg').close()">إلغاء</button></div></form>`;
  dlg.showModal();
}
const EMP_LABELS={name:'الاسم',dept:'القسم',job:'الوظيفة',type:'نوع الأجر',salary:'الراتب الثابت',rate1:'العمولة',rate2:'عمولة الموديل',bank:'البنك',insurance:'التأمين'};
function saveEmp(ev,id){
  ev.preventDefault();const f=new FormData(ev.target);const d=Object.fromEntries(f);
  ['name','dept','job','type'].forEach(k=>{if(k in d)d[k]=String(d[k]).trim()});
  ['salary','rate1','rate2','bank','insurance'].forEach(k=>{if(k in d)d[k]=parseFloat(d[k])||0});
  if(['salary','rate1','rate2','bank','insurance'].some(k=>k in d&&d[k]<0)){alert(tr('المبالغ لا تكون بالسالب'));return}
  const oldName=id?state.employees.find(x=>x.id===id)?.name:'';
  if((!id||d.name!==String(oldName||'').trim())&&state.employees.some(x=>x.id!==id&&x.name.trim()===d.name)){
    alert(tr('الاسم ده مسجل لموظف تاني، ولازم كل اسم يبقى مختلف عشان الحسابات وكشف الحساب والإكسيل ما يتلخبطوش'));return}
  if(id){
    const e=state.employees.find(x=>x.id===id);
    for(const k of Object.keys(d)) if(String(e[k]??'')!==String(d[k]??''))
      logEdit(id,`تعديل ${EMP_LABELS[k]||k}: من «${e[k]??''}» إلى «${d[k]??''}»`);
    Object.assign(e,d);
  } else {
    const nid=Math.max(0,...state.employees.map(x=>x.id))+1;
    state.employees.push({id:nid,...d});
    logEdit(nid,'إضافة الموظف');
  }
  $('#dlg').close();save();pgEmployees();
}

/* حذف الموظف: يختار آخر شهر داوم فيه، فيفضل في كشوف الشهور القديمة
   لحد الشهر ده ويختفي من الكشوف الجديدة اللي بعده، من غير ما بياناته تتمسح */
function delEmp(id){
  const e=state.employees.find(x=>x.id===id);if(!e)return;
  const auto=months();
  const start=auto[0].key, cur=auto[auto.length-1].key;
  const opts=[];for(let i=ymIndex(start);i<=ymIndex(cur)+12;i++)opts.push(ymFromIndex(i));
  const sel=e.lastMonth||cur;
  const dlg=$('#dlg');
  dlg.innerHTML=`<h2 style="margin:0 0 10px">حذف الموظف «${esc(e.name)}»</h2>
  <p style="margin:0 0 12px;line-height:1.9">اختار <b>آخر شهر داوم فيه</b>: هيفضل ظاهر في كشوف الشهور القديمة لحد الشهر ده، ومش هيظهر في كشوف الشهور اللي بعده. بياناته وحركاته ورواتبه القديمة هتفضل زي ما هي.</p>
  <label style="display:flex;flex-direction:column;gap:6px;font-weight:700">آخر شهر داوم فيه
  <select id="lastMonthSel" style="font-size:calc(var(--fs)*1.02);font-weight:700;padding:11px">${opts.map(ym=>`<option value="${ym}" ${ym===sel?'selected':''}>${makeMonth(ym).label}</option>`).join('')}</select></label>
  <div style="display:flex;gap:8px;margin-top:16px;flex-wrap:wrap">
    <button class="act" type="button" style="background:#c0392b" onclick="saveLastMonth(${id})">حذف من بعد الشهر ده</button>
    ${e.lastMonth?`<button class="ghost" type="button" onclick="restoreEmp(${id})">إرجاعه للعمل</button>`:''}
    <button class="ghost" type="button" onclick="document.querySelector('#dlg').close()">إلغاء</button>
  </div>`;
  dlg.showModal();
}
function saveLastMonth(id){
  const e=state.employees.find(x=>x.id===id);if(!e)return;
  const ym=document.querySelector('#lastMonthSel')?.value;
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym||''))return;
  e.lastMonth=ym;
  logEdit(id,`حذف الموظف: آخر شهر داوم فيه ${makeMonth(ym).label}، ويظهر في كشوف الشهور لحد الشهر ده بس`);
  $('#dlg').close();save();toast(`اتحذف من بعد ${makeMonth(ym).label} ✓`);render();
}
function restoreEmp(id){
  const e=state.employees.find(x=>x.id===id);if(!e)return;
  delete e.lastMonth;
  logEdit(id,'إرجاع الموظف للعمل (إلغاء الحذف)');
  $('#dlg').close();save();toast('رجع الموظف للعمل ✓');render();
}

/* ---------- الحركات اليومية ---------- */
/* ---------- فلترة الخانات زي الإكسيل: فلتر على كل عمود ---------- */
let colFilters={payroll:{},movements:{},loans:{}};
function colVal(scope,key,item,rows){
  if(scope==='payroll'){const r=rows[item.id];
    if(key==='name')return item.name||'(فارغ)';
    if(key==='kashf')return r.kashf?String(r.kashf):'(فارغ)';
    if(key==='traveling')return r.traveling?'مسافر':'مداوم';
    if(key==='notes')return r.notes?String(r.notes):'(فارغ)';
    return fmt(r[key]);}
  if(scope==='loans'){if(key==='name')return item.name||'(فارغ)';
    if(key==='dept')return item.dept||'(فارغ)';
    if(key==='lastLoan')return item.lastLoan||'(فارغ)';
    return fmt(item[key]);}
  if(key==='date')return item.date||'(فارغ)';
  if(key==='emp')return state.employees.find(e=>e.id===item.empId)?.name||'(فارغ)';
  if(key==='type')return item.type||'(فارغ)';
  if(key==='amount')return fmt(item.amount);
  if(key==='note')return item.note?String(item.note):'(فارغ)';
  return '';}
function colItems(scope){return scope==='loans'?loanRowsData():scope==='payroll'
  ?realEmpsIn(curMonth)
  :state.movements;}
function passColFilters(scope,item,rows){
  const f=colFilters[scope];
  return Object.keys(f).every(k=>f[k].includes(colVal(scope,k,item,rows)));}
function fbtn(scope,key,label){
  const on=!!colFilters[scope][key];
  return `<th>${label} <button type="button" class="fbtn${on?' on':''}" title="فلتر ${label}" onclick="openColFilter('${scope}','${key}','${label}')">▼</button></th>`;}
function clearAllBtn(scope){
  return Object.keys(colFilters[scope]).length
    ?`<button class="ghost" onclick="colFilters.${scope}={};render()">✕ مسح كل الفلاتر</button>`:'';}
function openColFilter(scope,key,label){
  const rows=scope==='payroll'?computeAll(state)[curMonth]:null;
  const vals=[...new Set(colItems(scope).map(it=>colVal(scope,key,it,rows)))]
    .sort((a,b)=>(parseFloat(a)-parseFloat(b))||String(a).localeCompare(String(b),'ar'));
  const cur=colFilters[scope][key];
  const dlg=$('#dlg');
  dlg.innerHTML=`<h2 style="margin:0 0 10px">فلتر: ${label}</h2>
  <input class="fsearch" type="search" placeholder="ابحث في القيم ثم اضغط تطبيق…" style="width:100%;margin-bottom:10px" oninput="[...document.querySelectorAll('.fopt')].forEach(l=>l.style.display=l.textContent.includes(this.value)?'':'none')">
  <div style="display:flex;gap:8px;margin-bottom:10px">
    <button class="ghost" type="button" onclick="document.querySelectorAll('.fopt input').forEach(c=>{if(c.closest('.fopt').style.display!=='none')c.checked=true})">تحديد الكل</button>
    <button class="ghost" type="button" onclick="document.querySelectorAll('.fopt input').forEach(c=>{if(c.closest('.fopt').style.display!=='none')c.checked=false})">إلغاء الكل</button>
  </div>
  <div style="max-height:46vh;overflow:auto;border:1px solid #d9e6df;border-radius:10px;padding:8px">
  ${vals.map(v=>`<label class="fopt" style="display:flex;gap:8px;align-items:center;padding:6px 4px;cursor:pointer"><input type="checkbox" value="${encodeURIComponent(v)}" ${!cur||cur.includes(v)?'checked':''}> ${esc(v)}</label>`).join('')||'<div>لا توجد قيم</div>'}
  </div>
  <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
    <button class="act" type="button" onclick="applyColFilter('${scope}','${key}',${vals.length})">تطبيق</button>
    <button class="ghost" type="button" onclick="delete colFilters.${scope}['${key}'];document.querySelector('#dlg').close();render()">مسح الفلتر</button>
    <button class="ghost" type="button" onclick="document.querySelector('#dlg').close()">إغلاق</button>
  </div>`;
  dlg.showModal();}
function applyColFilter(scope,key,total){
  /* لو كتبت في بحث الفلتر ودست تطبيق، الفلترة على اللي ظاهر قدامك بس.
     قبل كده القيم المخفية كانت لسه معلّمة فالتطبيق يعتبره «الكل» ويلغي الفلتر. */
  const q=(document.querySelector('.fsearch')?.value||'').trim();
  let boxes=[...document.querySelectorAll('.fopt input')];
  if(q)boxes=boxes.filter(c=>c.closest('.fopt').style.display!=='none');
  const checked=boxes.filter(c=>c.checked).map(c=>decodeURIComponent(c.value));
  if(!q&&checked.length>=total)delete colFilters[scope][key];
  else colFilters[scope][key]=checked;
  $('#dlg').close();render();
  toast(checked.length?tr('اتطبق الفلتر ✓'):tr('اتطبق الفلتر: لا توجد قيم معلّمة'));}

/* اختيار الموظف بالبحث بالاسم: اكتب ويفلتر وانت بتكتب بدل قائمة طويلة */
function empDatalist(id){return `<datalist id="${id}">${realEmps().map(e=>`<option value="${esc(e.name)}"></option>`).join('')}</datalist>`}
function empByName(name){return realEmps().find(e=>e.name.trim()===String(name||'').trim())}
function stmtMoveEmpSearch(v){const e=empByName(v);if(v.trim()&&!e)return;stmtMoveEmp=e?String(e.id):'';const b=document.querySelector('#stmtMovesBody');if(b)b.innerHTML=stmtMovesRows();const c=document.querySelector('#stmtMovesCount');if(c)c.textContent=stmtMovesList().length+' حركة';const p=document.querySelector('#stmtMovesPrint');if(p)p.innerHTML=stmtMovesPrint();}
function stmtEmpSearch(v){const e=empByName(v);if(e&&e.id!==stmtEmp){stmtEmp=e.id;pgStatement();}}
function moveList(){
  const q=search.trim();
  return [...state.movements].filter(m=>passColFilters('movements',m)
    &&(!q||(state.employees.find(e=>e.id===m.empId)?.name||'').includes(q)||m.type.includes(q)||String(m.note||'').includes(q)||String(m.date).includes(q)))
    .sort((a,b)=>String(b.date).localeCompare(String(a.date)));}
function moveRowsHtml(){
  return moveList().map(m=>`<tr><td>${esc(m.date)}</td><td class="name">${esc(state.employees.find(e=>e.id===m.empId)?.name||'')}</td><td>${esc(m.type)}</td><td>${fmt(m.amount)}</td><td data-notranslate>${esc(m.note)}</td>
  <td class="actcell" style="white-space:nowrap"><button class="ghost" onclick="moveForm(${m.id})">تعديل</button> <button class="danger" onclick="delMove(${m.id})">حذف</button></td></tr>`).join('')
  ||'<tr><td colspan="6">لا توجد حركات في البحث أو الفلتر الحالي</td></tr>';}
function updateMoveRows(){const b=$('#moveRows');if(b)b.innerHTML=moveRowsHtml();const c=$('#moveCount');if(c)c.textContent=moveList().length+' حركة'}
function pgMovements(){
  $('#main').innerHTML=`
  <div class="toolbar"><button class="act" onclick="moveForm()">➕ حركة جديدة</button>
  <input type="search" placeholder="ابحث بالاسم أو الحركة أو البيان…" value="${esc(search)}" oninput="search=this.value;updateMoveRows()">
  <span id="moveCount">${moveList().length} حركة</span>${clearAllBtn('movements')}</div>
  <div class="tblwrap"><table><thead><tr>${fbtn('movements','date','التاريخ')}${fbtn('movements','emp','اسم الموظف')}${fbtn('movements','type','الحركة')}${fbtn('movements','amount','المبلغ / الأيام')}${fbtn('movements','note','بيان')}<th></th></tr></thead>
  <tbody id="moveRows">${moveRowsHtml()}</tbody></table></div>`;
}
function moveForm(id){
  const dlg=$('#dlg');const today=new Date().toISOString().slice(0,10);
  const mv=id?state.movements.find(m=>m.id===id):null;
  dlg.innerHTML=`<h2>${mv?'تعديل حركة يومية':'حركة يومية جديدة'}</h2><form class="grid" method="dialog" onsubmit="saveMove(event,${mv?mv.id:0})">
  <label>التاريخ<input name="date" type="date" value="${mv?esc(mv.date):today}" required></label>
  <label>اسم الموظف<input name="empName" list="empListMove" placeholder="ابحث بالاسم…" autocomplete="off" required value="${mv?esc(state.employees.find(e=>e.id===mv.empId)?.name||''):''}">${empDatalist('empListMove')}</label>
  <label>الحركة<select name="type">${MOVE_TYPES.map(t=>`<option ${mv&&mv.type===t?'selected':''}>${t}</option>`).join('')}</select></label>
  <label>المبلغ (أو أيام الغياب)<input name="amount" type="number" step="any" min="0" inputmode="decimal" value="${mv?mv.amount:''}" required></label>
  <label>بيان<input name="note" value="${mv?esc(mv.note):''}"></label>
  <div style="display:flex;gap:8px;align-items:end"><button class="act">حفظ</button><button class="ghost" type="button" onclick="document.querySelector('#dlg').close()">إلغاء</button></div></form>`;
  dlg.showModal();
}
function saveMove(ev,id){ev.preventDefault();const d=Object.fromEntries(new FormData(ev.target));
  const emp=empByName(d.empName);if(!emp){alert(tr('اختر موظفاً من نتائج البحث بالاسم'));return;}
  const amount=parseFloat(d.amount);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d.date)||isNaN(amount)){alert(tr('اتأكد من التاريخ والمبلغ'));return}
  if(amount<0){alert(tr('المبلغ لا يكون بالسالب'));return}
  if(d.type==='غياب'&&amount>31){alert(tr('أيام الغياب في الشهر لا تزيد عن 31 يوم'));return}
  if(emp.lastMonth&&d.date.slice(0,7)>emp.lastMonth){alert(tr(`الموظف «${emp.name}» آخر شهر داوم فيه ${makeMonth(emp.lastMonth).label}، فما ينفعش تسجل له حركة في شهر بعده. لو رجع الشغل ارجعه من صفحة الموظفين الأول.`));return}
  if(d.date>new Date().toISOString().slice(0,10)&&!confirm(tr('تاريخ الحركة في المستقبل، متأكد إن التاريخ صح؟')))return;
  const data={date:d.date,empId:emp.id,type:d.type,amount,note:d.note||''};
  if(id){
    const m=state.movements.find(m=>m.id===id);
    logEdit(m.empId,`تعديل حركة ${m.type} بتاريخ ${m.date}: المبلغ من ${fmt(m.amount)} إلى ${fmt(data.amount)}${data.type!==m.type?`، والنوع إلى ${data.type}`:''}${data.date!==m.date?`، والتاريخ إلى ${data.date}`:''}`);
    Object.assign(m,data);
  } else {
    state.movements.push({id:Date.now(),...data});
    logEdit(data.empId,`إضافة حركة ${data.type} بمبلغ ${fmt(data.amount)} بتاريخ ${data.date}`);
  }
  $('#dlg').close();save();if(page==='statement')pgStatement();else pgMovements();}
function delMove(id){const m=state.movements.find(m=>m.id===id);if(m&&confirm(tr('حذف الحركة؟'))){logEdit(m.empId,`حذف حركة ${m.type} بمبلغ ${fmt(m.amount)} بتاريخ ${m.date}`);state.movements=state.movements.filter(m=>m.id!==id);save();if(page==='statement')pgStatement();else pgMovements()}}

/* ---------- الرواتب الشهرية ---------- */
const COLS=[['salary','الراتب الأساسي'],['rate1','العمولة'],['rate2','عمولة الموديل'],['pieces','عدد القطع'],['model','الموديل'],['overtime','أوفر تايم'],['bonus','مكافئات'],['otherAdd','إضافات أخرى'],['absenceDays','أيام الغياب'],['absenceDed','خصم الغياب'],['totalDue','إجمالي ما له'],['residence','إقامة'],['loan','سلفة'],['deductions','خصومات'],['otherDed','خصومات أخرى'],['prevBalance','ما قبله'],['totalOwed','إجمالي ما عليه'],['deduct','يخصم'],['insurance','التأمين'],['insDed','خصم التأمين'],['bank','بنك'],['cash','باقي ما له'],['remaining','متبقي عليه']];
const EDITABLE={pieces:1,model:1,deduct:1,insDed:1};
/* الراتب الأساسي والعمولة وعمولة الموديل والتأمين والبنك: عرض فقط،
   وما تتعدلش غير بعد دوس «تعديل»، وما تتطبقش غير بعد دوس «حفظ» */
const GUARDED={salary:1,rate1:1,rate2:1,insurance:1,bank:1};
/* تعليم الخانات: كل خانة «باقي ما له» بلون مختلف، و«متبقي عليه» كلها أحمر فاتح، وإجمالي ما عليه أحمر واضح والتأمين أزرق لو فيه قيمة */
const payCellClass=(k,v)=>[v<0?'neg':'',k==='cash'?'cash-due':'',k==='totalOwed'&&v>0?'owed':'',k==='remaining'?'owed-remaining':'',k==='insurance'&&v>0?'insurance':''].filter(Boolean).join(' ');
const normAr=s=>String(s||'').trim().replace(/\s+/g,' ').replace(/[إأآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').toLowerCase();
function visiblePayEmps(rows){const q=normAr(search);return state.employees.filter(e=>{const r=rows[e.id];return empActiveIn(e,curMonth)
  &&(!q||normAr(e.name).includes(q)||String(r.kashf||'').includes(q))
  &&(!kashfFilter||(kashfFilter==='__none'?!r.kashf:String(r.kashf)===kashfFilter))
  &&passColFilters('payroll',e,rows)})}
function payRows(rows){return visiblePayEmps(rows).map(e=>{const r=rows[e.id];const ed=editingPayEmp===e.id;return `<tr>${empNameCell(e)}${COLS.map(([k])=>GUARDED[k]
    ?(ed?`<td class="${payCellClass(k,r[k])}"><input type="number" step="any" min="0" inputmode="decimal" data-pay-emp="${e.id}" data-pay-key="${k}" value="${r[k]??''}"></td>`
        :`<td data-pay-cell="${e.id}:${k}" class="${payCellClass(k,r[k])}">${fmt(r[k])}</td>`)
    :EDITABLE[k]
    ?`<td><input type="number" step="${k==='pieces'||k==='model'?'1':'any'}" min="0" inputmode="${k==='pieces'||k==='model'?'numeric':'decimal'}" data-pay-input="${e.id}:${k}" value="${r[k]||''}" onchange="setMonthly(${e.id},'${k}',this.value)"></td>`
    :`<td data-pay-cell="${e.id}:${k}" class="${payCellClass(k,r[k])}">${fmt(r[k])}</td>`).join('')}
    <td><input placeholder="رقم الكشف" data-pay-input="${e.id}:kashf" value="${esc(r.kashf)}" onchange="setMonthly(${e.id},'kashf',this.value)"></td><td><input class="wide" data-pay-input="${e.id}:notes" value="${esc(r.notes)}" onchange="setMonthly(${e.id},'notes',this.value)"></td><td class="actcell" style="white-space:nowrap"><label style="display:inline-flex;gap:5px;align-items:center;cursor:pointer;white-space:nowrap;margin-inline-end:6px"><input type="checkbox" style="width:20px;height:20px" ${r.traveling?'':'checked'} ${ed?`data-pay-present="${e.id}"`:`onchange="setTraveling(${e.id},!this.checked)"`}> ${r.traveling?'✈️ مسافر':'مداوم'}</label>${ed
    ?`<button class="act" onclick="savePayEdit(${e.id})">حفظ</button> <button class="ghost" onclick="cancelPayEdit()">إلغاء</button>`
    :`<button class="ghost" onclick="startPayEdit(${e.id})">تعديل</button>`}</td></tr>`}).join('')}
function startPayEdit(id){editingPayEmp=id;updatePayRows();const i=document.querySelector(`input[data-pay-emp="${id}"]`);if(i){i.focus();i.select()}}
function cancelPayEdit(){editingPayEmp=null;updatePayRows()}
function savePayEdit(empId){
  const oldRow=(computeAll(state)[curMonth]||{})[empId]||{};
  const inputs=[...document.querySelectorAll(`input[data-pay-emp="${empId}"]`)];
  state.monthly[curMonth]=state.monthly[curMonth]||{};
  state.monthly[curMonth][empId]=state.monthly[curMonth][empId]||{};
  let changed=0;
  for(const inp of inputs){const k=inp.dataset.payKey;const v=parseFloat(inp.value)||0;
    if(v<0){alert(tr('المبالغ لا تكون بالسالب'));return}
    if(String(oldRow[k]??'')!==String(v)){state.monthly[curMonth][empId][k]=v;changed++;
      logEdit(empId,`تعديل ${MONTHLY_LABELS[k]||k} في ${makeMonth(curMonth).label}: من ${fmt(oldRow[k])} إلى ${fmt(v)}`);}}
  const presentBox=document.querySelector(`input[data-pay-present="${empId}"]`);
  if(presentBox&&!!oldRow.traveling===presentBox.checked){
    state.monthly[curMonth][empId].traveling=!presentBox.checked;changed++;
    logEdit(empId,presentBox.checked?`تعليم الموظف مداوماً من ${makeMonth(curMonth).label}`:`تعليم الموظف مسافراً (إلغاء علامة المداوم) من ${makeMonth(curMonth).label}`);}
  editingPayEmp=null;
  if(changed)save();else toast('ما فيش تغيير يتحفظ');
  updatePayRows();
}
/* مجاميع كل كشف: باقي ما له وبنك الموظفين اللي عليه ومجموعهم */
function kashfSummary(rows){
  const groups={};
  for(const e of state.employees){if(!empActiveIn(e,curMonth))continue;const r=rows[e.id];if(r.traveling)continue;
    const key=r.kashf?String(r.kashf):'__none';
    groups[key]=groups[key]||{count:0,cash:0,bank:0};
    groups[key].count++;groups[key].cash+=Math.max(0,r.cash||0);groups[key].bank+=Math.max(0,r.bank||0);}
  const keys=Object.keys(groups).sort((a,b)=>a==='__none'?1:b==='__none'?-1:(parseFloat(a)-parseFloat(b))||String(a).localeCompare(String(b)));
  if(!keys.length)return '';
  return `<div class="panel kashfpanel"><h2 style="font-size:17px;margin:0 0 8px">🧾 مجاميع الكشوف — ${curMonthObj().label}</h2>
  <div class="tblwrap kashfwrap"><table><thead><tr><th>رقم الكشف</th><th>عدد الموظفين</th><th class="pcash">باقي ما له</th><th>بنك</th><th>المجموع (باقي ما له + بنك)</th></tr></thead>
  <tbody>${keys.map(k=>{const g=groups[k];return `<tr><td class="name">${k==='__none'?'بدون كشف':esc(k)}</td><td>${g.count}</td><td class="cash-due">${fmt(g.cash)}</td><td>${fmt(g.bank)}</td><td><b>${fmt(g.cash+g.bank)}</b></td></tr>`}).join('')}</tbody></table></div></div>`;
}
function kashfOptions(rows){
  const vals=[...new Set(realEmpsIn(curMonth).map(e=>String(rows[e.id].kashf||'')).filter(Boolean))]
    .sort((a,b)=>(parseFloat(a)-parseFloat(b))||String(a).localeCompare(String(b)));
  return `<option value="">كل الكشوف</option>${vals.map(v=>`<option value="${esc(v)}" ${kashfFilter===v?'selected':''}>كشف ${esc(v)}</option>`).join('')}<option value="__none" ${kashfFilter==='__none'?'selected':''}>بدون كشف</option>`;
}
function payTotalsRow(rows){
  const subset={};for(const e of visiblePayEmps(rows))subset[e.id]=rows[e.id];
  const t=monthTotals(subset);
  const travelers=visiblePayEmps(rows).filter(e=>rows[e.id].traveling).length;
  return `<tr><td class="name">الإجمالي</td>${COLS.map(([k])=>`<td class="${payCellClass(k,t[k]||0)}">${fmt(t[k]||0)}</td>`).join('')}<td></td><td></td><td>✈️ ${travelers} مسافر</td></tr>`;
}
/* تحديث النتائج فقط من غير إعادة رسم خانة البحث، عشان الكتابة ما تفقدش التركيز ولا تقفل لوحة المفاتيح */
function updatePayRows(){const rows=computeAll(state)[curMonth];const b=$('#payRows');if(b)b.innerHTML=payRows(rows);
  const f=$('#payTotals');if(f)f.innerHTML=payTotalsRow(rows);
  const sm=$('#kashfSummary');if(sm)sm.innerHTML=kashfSummary(rows);
  const ps=$('#printSheet');if(ps)ps.innerHTML=printSheet(rows);}
/* شيت الطباعة: الفلتر الحالي بس، وخانات محددة، والمجاميع تحت */
function printSheet(rows){
  const emps=visiblePayEmps(rows);
  const subset={};for(const e of emps)subset[e.id]=rows[e.id];
  const t=monthTotals(subset);
  const kashfs=[...new Set(emps.map(e=>String(rows[e.id].kashf||'')).filter(Boolean))]
    .sort((a,b)=>(parseFloat(a)-parseFloat(b))||String(a).localeCompare(String(b)));
  const kashfTop=kashfFilter==='__none'?'بدون كشف'
    :kashfFilter?`كشف رقم ${esc(kashfFilter)}`
    :kashfs.length===1?`كشف رقم ${esc(kashfs[0])}`
    :kashfs.length>1?`كشوف رقم ${kashfs.map(esc).join('، ')}`:'بدون كشف';
  return `<h2>رواتب شهر ${curMonthObj().label} ${kashfTop}</h2>
  <table class="printtable payrollprint"><thead><tr><th>الاسم</th><th>إجمالي ما له</th><th>يخصم</th><th>خصم التأمين</th><th>البنك</th><th class="pcash">باقي ما له</th><th>ملاحظات</th></tr></thead>
  <tbody>${emps.map(e=>{const r=rows[e.id];return `<tr><td class="pname">${esc(e.name)}</td><td class="pdue ${r.totalDue<0?'neg':''}">${fmt(r.totalDue)}</td><td class="${r.deduct<0?'neg':''}">${fmt(r.deduct)}</td><td class="${r.insDed<0?'neg':''}">${fmt(r.insDed)}</td><td class="${r.bank<0?'neg':''}">${fmt(r.bank)}</td><td class="pcash ${r.cash<0?'neg':''}">${fmt(r.cash)}</td><td>${esc(r.notes||'')}</td></tr>`}).join('')||'<tr><td colspan="7">لا يوجد موظفون في الفلتر الحالي</td></tr>'}</tbody>
  <tfoot><tr><td class="pname">الإجمالي</td><td class="pdue">${fmt(t.totalDue||0)}</td><td>${fmt(t.deduct||0)}</td><td>${fmt(t.insDed||0)}</td><td>${fmt(t.bank||0)}</td><td class="pcash">${fmt(t.cash||0)}</td><td></td></tr></tfoot></table>`;
}
function pgPayroll(){
  const all=computeAll(state);const rows=all[curMonth];
  $('#main').innerHTML=`
  <div id="kashfSummary">${kashfSummary(rows)}</div>
  <div class="toolbar paytoolbar"><select onchange="curMonth=this.value;editingPayEmp=null;kashfFilter='';colFilters.payroll={};pgPayroll()">${months().map(m=>`<option value="${m.key}" ${curMonth===m.key?'selected':''}>${m.label}</option>`).join('')}</select>
  <input type="search" placeholder="🔍 ابحث بالاسم…" aria-label="بحث بالاسم في الرواتب الشهرية" style="flex:1 1 260px;font-size:calc(var(--fs)*1.02);font-weight:600" value="${esc(search)}" oninput="search=this.value;updatePayRows()">
  <select onchange="kashfFilter=this.value;updatePayRows()">${kashfOptions(rows)}</select>
  <button class="ghost" onclick="window.print()">🖨 طباعة</button>${clearAllBtn('payroll')}</div>
  <div class="tblwrap"><table><thead><tr>${fbtn('payroll','name','الاسم')}${COLS.map(c=>fbtn('payroll',c[0],c[1])).join('')}${fbtn('payroll','kashf','رقم الكشف')}${fbtn('payroll','notes','ملاحظات')}<th>تعديل <button type="button" class="fbtn${colFilters.payroll.traveling?' on':''}" title="فلتر مداوم / مسافر" onclick="openColFilter('payroll','traveling','مداوم / مسافر')">▼</button></th></tr></thead>
  <tbody id="payRows">${payRows(rows)}</tbody>
  <tfoot id="payTotals">${payTotalsRow(rows)}</tfoot></table></div>
  <div id="printSheet" class="printsheet">${printSheet(rows)}</div>`;
}
const MONTHLY_LABELS={salary:'الراتب الأساسي',rate1:'العمولة',rate2:'عمولة الموديل',insurance:'التأمين',bank:'البنك',pieces:'عدد القطع',model:'الموديل',deduct:'يخصم',insDed:'خصم التأمين',notes:'ملاحظات',kashf:'رقم الكشف'};
function setMonthly(empId,key,val){
  const oldRow=(computeAll(state)[curMonth]||{})[empId]||{};
  const oldVal=oldRow[key];
  if(key!=='notes'&&key!=='kashf'&&val!==''&&parseFloat(val)<0){
    alert(tr('المبالغ لا تكون بالسالب'));updatePayRows();return}
  if(key==='insDed'&&parseFloat(val)>0&&(oldRow.insBase||0)<=0){
    alert(tr('الموظف ده ما عليهوش تأمين أصلاً، فلا يصح خصم تأمين منه'));updatePayRows();return}
  if(key==='insDed'&&parseFloat(val)>(oldRow.insBase||0)){
    alert(tr('خصم التأمين أكبر من مبلغ التأمين نفسه'));updatePayRows();return}
  state.monthly[curMonth]=state.monthly[curMonth]||{};
  state.monthly[curMonth][empId]=state.monthly[curMonth][empId]||{};
  if(val===''&&key!=='notes'&&key!=='kashf') delete state.monthly[curMonth][empId][key];
  else state.monthly[curMonth][empId][key]=(key==='notes'||key==='kashf')?String(val).trim():(parseFloat(val)||0);
  const newVal=(computeAll(state)[curMonth]||{})[empId]?.[key];
  if(String(oldVal??'')!==String(newVal??''))
    logEdit(empId,`تعديل ${MONTHLY_LABELS[key]||key} في ${makeMonth(curMonth).label}: من ${(key==='notes'||key==='kashf')?`«${oldVal||''}»`:fmt(oldVal)} إلى ${(key==='notes'||key==='kashf')?`«${newVal||''}»`:fmt(newVal)}`);
  save();
  /* تحديث صف الموظف والمجاميع في مكانهم: التركيز وموضع التمرير يفضلوا ثابتين
     وانت بتدخل قطع 100 موظف ورا بعض */
  const rows=computeAll(state)[curMonth];const r=rows[empId];
  if(r)for(const [k] of COLS){const c=document.querySelector(`[data-pay-cell="${empId}:${k}"]`);
    if(c){c.textContent=fmt(r[k]);c.className=r[k]<0?'neg':''}}
  const f=$('#payTotals');if(f)f.innerHTML=payTotalsRow(rows);
  const sm=$('#kashfSummary');if(sm)sm.innerHTML=kashfSummary(rows);
  const ps=$('#printSheet');if(ps)ps.innerHTML=printSheet(rows);
  if(key==='kashf')updatePayRows();
}


/* علامة المداوم: الكل معلّم مداوم، وشيل العلامة يخليه مسافر من الشهر ده ويكمل في اللي بعده لحد ما ترجع العلامة يدوياً */
function setTraveling(empId,checked){
  state.monthly[curMonth]=state.monthly[curMonth]||{};
  state.monthly[curMonth][empId]=state.monthly[curMonth][empId]||{};
  state.monthly[curMonth][empId].traveling=!!checked;
  logEdit(empId,checked?`تعليم الموظف مسافراً (إلغاء علامة المداوم) من ${makeMonth(curMonth).label}`:`تعليم الموظف مداوماً من ${makeMonth(curMonth).label}`);
  save();updatePayRows();
}

/* ---------- صفحة السلف ---------- */
/* لكل موظف أخد سلفة: إجمالي السلف مجمع، وإجمالي اللي اتدفع (يخصم) مجمع، والباقي */
function loanRowsData(){
  const all=computeAll(state);
  return realEmps().map(e=>{
    const loans=state.movements.filter(m=>m.empId===e.id&&m.type==='سلفه')
      .sort((a,b)=>String(a.date).localeCompare(String(b.date)));
    const taken=loans.reduce((a,m)=>a+(parseFloat(m.amount)||0),0);
    const paid=months().filter(m=>!e.lastMonth||m.key<=e.lastMonth).reduce((a,m)=>a+((all[m.key]||{})[e.id]?.deduct||0),0);
    return {id:e.id,name:e.name,dept:(e.dept||'').trim(),count:loans.length,
      taken,paid,remaining:taken-paid,
      lastLoan:loans.length?loans[loans.length-1].date:''};
  }).filter(r=>r.count>0);
}
function loanVisible(){return loanRowsData().filter(r=>
  (!search||r.name.includes(search))&&passColFilters('loans',r))}
function loanRowsHtml(){
  return loanVisible().map(r=>`<tr><td class="name" style="cursor:pointer" title="اضغط لعرض تفاصيل سلف الموظف" onclick="loanDetail(${r.id})">${esc(r.name)}</td>
  <td>${esc(r.dept)}</td><td>${r.count}</td><td>${fmt(r.taken)}</td><td>${fmt(r.paid)}</td>
  <td class="${r.remaining>0?'neg':''}"><b>${fmt(r.remaining)}</b></td><td>${esc(r.lastLoan||'—')}</td></tr>`).join('')
  ||'<tr><td colspan="7">لا يوجد موظفون أخدوا سلف في الفلتر الحالي</td></tr>';
}
function loanTotalsHtml(){
  const list=loanVisible();
  const t=list.reduce((a,r)=>({taken:a.taken+r.taken,paid:a.paid+r.paid,remaining:a.remaining+r.remaining}),{taken:0,paid:0,remaining:0});
  return `<tr><td class="name">الإجمالي (${list.length} موظف)</td><td></td><td>${list.reduce((a,r)=>a+r.count,0)}</td>
  <td>${fmt(t.taken)}</td><td>${fmt(t.paid)}</td><td class="${t.remaining>0?'neg':''}">${fmt(t.remaining)}</td><td></td></tr>`;
}
function loanCardsHtml(){
  const list=loanVisible();
  const t=list.reduce((a,r)=>({taken:a.taken+r.taken,paid:a.paid+r.paid,remaining:a.remaining+r.remaining}),{taken:0,paid:0,remaining:0});
  return `<div class="card"><div class="t">إجمالي السلف</div><div class="v">${fmt(t.taken)} د.ك</div></div>
  <div class="card"><div class="t">إجمالي المدفوع (يخصم)</div><div class="v green">${fmt(t.paid)} د.ك</div></div>
  <div class="card"><div class="t">الباقي</div><div class="v ${t.remaining>0?'red':'green'}">${fmt(t.remaining)} د.ك</div></div>
  <div class="card"><div class="t">موظفون أخدوا سلف</div><div class="v">${list.length}</div></div>`;
}
/* تحديث النتائج فقط من غير إعادة رسم خانة البحث، عشان الكتابة ما تفقدش التركيز ولا تقفل لوحة المفاتيح */
function updateLoanRows(){
  const b=$('#loanRows');if(b)b.innerHTML=loanRowsHtml();
  const f=$('#loanTotals');if(f)f.innerHTML=loanTotalsHtml();
  const c=$('#loanCards');if(c)c.innerHTML=loanCardsHtml();
  const p=document.querySelector('.printsheet');if(p&&loanTab==='summary')p.innerHTML=loanSummaryPrint();
}
let loanTab='summary', loanMonth='';
function loanTabsHtml(){
  return `<div class="toolbar" style="margin-bottom:10px"><select class="tabselect" onchange="loanTab=this.value;pgLoans()">
    <option value="summary" ${loanTab==='summary'?'selected':''}>💵 السلف</option>
    <option value="monthly" ${loanTab==='monthly'?'selected':''}>🧾 السلفة وإجمالي ما له بالشهر</option></select></div>`;
}
/* التاب التانية: الاسم وإجمالي ما له حسب فلتر الشهر والسلفة اللي عليه
   (باقي السلفة لحد آخر الشهر المختار)، وجنبها خانة «يخصم» فاضية */
function loanMonthRowsData(){
  const all=computeAll(state);
  const ym=loanMonth||curMonth;
  return realEmpsIn(ym).map(e=>{
    const taken=state.movements
      .filter(m=>m.empId===e.id&&m.type==='سلفه'&&String(m.date).slice(0,7)<=ym)
      .reduce((a,m)=>a+(parseFloat(m.amount)||0),0);
    const paid=months().filter(m=>m.key<=ym)
      .reduce((a,m)=>a+((all[m.key]||{})[e.id]?.deduct||0),0);
    return {id:e.id,name:e.name,totalDue:(all[ym]||{})[e.id]?.totalDue||0,
      loanRemaining:taken-paid};
  }).filter(r=>r.loanRemaining>0&&(!search||r.name.includes(search)));
}
function loanMonthRowsHtml(){
  return loanMonthRowsData().map(r=>`<tr><td class="name">${esc(r.name)}</td>
  <td>${fmt(r.totalDue)}</td><td class="neg"><b>${fmt(r.loanRemaining)}</b></td><td></td></tr>`).join('')
  ||'<tr><td colspan="4">لا يوجد موظفون عليهم سلفة في الشهر ده</td></tr>';
}
function loanMonthTotalsHtml(){
  const list=loanMonthRowsData();
  return `<tr><td class="name">الإجمالي (${list.length} موظف)</td>
  <td>${fmt(list.reduce((a,r)=>a+r.totalDue,0))}</td>
  <td>${fmt(list.reduce((a,r)=>a+r.loanRemaining,0))}</td><td></td></tr>`;
}
function loanMonthPrint(){
  const list=loanMonthRowsData();
  return `<h2>السلفة وإجمالي ما له — ${makeMonth(loanMonth||curMonth).label}</h2>
  <table class="printtable"><thead><tr><th>الاسم</th><th>إجمالي ما له</th><th>السلفة اللي عليه</th><th>يخصم</th></tr></thead>
  <tbody>${list.map(r=>`<tr><td class="pname">${esc(r.name)}</td><td class="pdue">${fmt(r.totalDue)}</td><td>${fmt(r.loanRemaining)}</td><td class="pblank"></td></tr>`).join('')||'<tr><td colspan="4">لا يوجد موظفون عليهم سلفة في الشهر ده</td></tr>'}</tbody>
  <tfoot><tr><td class="pname">الإجمالي</td><td class="pdue">${fmt(list.reduce((a,r)=>a+r.totalDue,0))}</td><td>${fmt(list.reduce((a,r)=>a+r.loanRemaining,0))}</td><td class="pblank"></td></tr></tfoot></table>`;
}
/* طباعة السلف بطريقتين: الأولى الاسم وإجمالي السلف والمدفوع والباقي بس،
   والتانية الاسم والباقي وتوقيع الموظف (خانة فاضية للتوقيع) */
function loanSummaryPrint(mode){
  const list=loanVisible();
  const t=list.reduce((a,r)=>({taken:a.taken+r.taken,paid:a.paid+r.paid,remaining:a.remaining+r.remaining}),{taken:0,paid:0,remaining:0});
  if(mode==='sign'){
    return `<h2>السلف — توقيع الموظف</h2>
    <table class="printtable"><thead><tr><th>الاسم</th><th>الباقي</th><th>توقيع الموظف</th></tr></thead>
    <tbody>${list.map(r=>`<tr><td class="pname">${esc(r.name)}</td><td>${fmt(r.remaining)}</td><td class="pblank"></td></tr>`).join('')||'<tr><td colspan="3">لا يوجد موظفون أخدوا سلف في الفلتر الحالي</td></tr>'}</tbody>
    <tfoot><tr><td class="pname">الإجمالي (${list.length} موظف)</td><td>${fmt(t.remaining)}</td><td class="pblank"></td></tr></tfoot></table>`;
  }
  return `<h2>السلف</h2>
  <table class="printtable"><thead><tr><th>الاسم</th><th>إجمالي السلف</th><th>المدفوع</th><th>الباقي</th></tr></thead>
  <tbody>${list.map(r=>`<tr><td class="pname">${esc(r.name)}</td><td>${fmt(r.taken)}</td><td>${fmt(r.paid)}</td><td>${fmt(r.remaining)}</td></tr>`).join('')||'<tr><td colspan="4">لا يوجد موظفون أخدوا سلف في الفلتر الحالي</td></tr>'}</tbody>
  <tfoot><tr><td class="pname">الإجمالي (${list.length} موظف)</td><td>${fmt(t.taken)}</td><td>${fmt(t.paid)}</td><td>${fmt(t.remaining)}</td></tr></tfoot></table>`;
}
function printLoans(mode){
  const p=document.querySelector('.printsheet');
  if(p)p.innerHTML=loanSummaryPrint(mode);
  window.print();
}
function updateLoanMonthRows(){
  const b=$('#loanMonthRows');if(b)b.innerHTML=loanMonthRowsHtml();
  const f=$('#loanMonthTotals');if(f)f.innerHTML=loanMonthTotalsHtml();
  const p=$('#loanPrintSheet');if(p)p.innerHTML=loanMonthPrint();
}
function pgLoans(){
  if(loanTab==='monthly'){
    if(!loanMonth||!months().some(m=>m.key===loanMonth))loanMonth=curMonth;
    $('#main').innerHTML=`${loanTabsHtml()}
    <div class="toolbar"><select onchange="loanMonth=this.value;pgLoans()">${months().map(m=>`<option value="${m.key}" ${loanMonth===m.key?'selected':''}>${m.label}</option>`).join('')}</select>
    <input placeholder="ابحث بالاسم…" value="${esc(search)}" oninput="search=this.value;updateLoanMonthRows()">
    <button class="ghost" onclick="window.print()">🖨 طباعة</button></div>
    <div class="tblwrap"><table><thead><tr><th>الاسم</th><th>إجمالي ما له</th><th>السلفة اللي عليه</th><th>يخصم</th></tr></thead>
    <tbody id="loanMonthRows">${loanMonthRowsHtml()}</tbody>
    <tfoot id="loanMonthTotals">${loanMonthTotalsHtml()}</tfoot></table></div>
    <div id="loanPrintSheet" class="printsheet">${loanMonthPrint()}</div>`;
    return;
  }
  $('#main').innerHTML=`${loanTabsHtml()}
  <div class="toolbar"><input placeholder="ابحث بالاسم…" value="${esc(search)}" oninput="search=this.value;updateLoanRows()">
  <button class="ghost" onclick="printLoans('summary')">🖨 طباعة السلف</button>
  <button class="ghost" onclick="printLoans('sign')">🖨 طباعة توقيع الموظف</button>${clearAllBtn('loans')}</div>
  <div class="cards" id="loanCards">${loanCardsHtml()}</div>
  <div class="tblwrap"><table><thead><tr>${fbtn('loans','name','الاسم')}${fbtn('loans','dept','القسم')}${fbtn('loans','count','عدد السلف')}${fbtn('loans','taken','إجمالي السلف')}${fbtn('loans','paid','إجمالي المدفوع (يخصم)')}${fbtn('loans','remaining','الباقي')}${fbtn('loans','lastLoan','آخر سلفة')}</tr></thead>
  <tbody id="loanRows">${loanRowsHtml()}</tbody>
  <tfoot id="loanTotals">${loanTotalsHtml()}</tfoot></table></div>
  <div class="printsheet">${loanSummaryPrint()}</div>`;
}
function loanDetail(id){
  const e=state.employees.find(x=>x.id===id);if(!e)return;
  const all=computeAll(state);
  const loans=state.movements.filter(m=>m.empId===id&&m.type==='سلفه')
    .sort((a,b)=>String(a.date).localeCompare(String(b.date)));
  const r=loanRowsData().find(x=>x.id===id)||{taken:0,paid:0,remaining:0};
  const pays=months().filter(m=>!e.lastMonth||m.key<=e.lastMonth).map(m=>({label:m.label,deduct:(all[m.key]||{})[id]?.deduct||0})).filter(p=>p.deduct);
  const dlg=$('#dlg');
  dlg.innerHTML=`<h2>💵 سلف ${esc(e.name)}</h2>
  <div class="cards" style="grid-template-columns:repeat(auto-fit,minmax(120px,1fr))">
    <div class="card"><div class="t">إجمالي السلف</div><div class="v" style="font-size:19px">${fmt(r.taken)} د.ك</div></div>
    <div class="card"><div class="t">إجمالي المدفوع</div><div class="v green" style="font-size:19px">${fmt(r.paid)} د.ك</div></div>
    <div class="card"><div class="t">الباقي</div><div class="v ${r.remaining>0?'red':'green'}" style="font-size:19px">${fmt(r.remaining)} د.ك</div></div>
  </div>
  <h3 style="margin:10px 0 6px;color:#064e3b">السلف اللي أخدها</h3>
  ${loans.length?`<div class="tblwrap" style="box-shadow:none;max-height:32vh;min-height:0"><table><thead><tr><th>التاريخ</th><th>المبلغ</th><th>بيان</th></tr></thead>
  <tbody>${loans.map(m=>`<tr><td>${esc(m.date)}</td><td>${fmt(m.amount)}</td><td>${esc(m.note||'')}</td></tr>`).join('')}</tbody></table></div>`:'<p>لا توجد سلف مسجلة.</p>'}
  <h3 style="margin:14px 0 6px;color:#064e3b">المدفوع (يخصم) بالشهور</h3>
  ${pays.length?`<div class="tblwrap" style="box-shadow:none;max-height:32vh;min-height:0"><table><thead><tr><th>الشهر</th><th>يخصم</th></tr></thead>
  <tbody>${pays.map(p=>`<tr><td class="name">${p.label}</td><td>${fmt(p.deduct)}</td></tr>`).join('')}</tbody></table></div>`:'<p>لسه ما اتدفعش حاجة.</p>'}
  <div style="display:flex;gap:8px;margin-top:14px"><button class="ghost" type="button" onclick="document.querySelector('#dlg').close()">إغلاق</button></div>`;
  dlg.showModal();
}

/* ---------- كشف حساب ---------- */
/* كيرو هو اللي يحدد خانات طباعة كشف الحساب، واختياره بيتحفظ */
const STMT_COLS=[['month','الشهر'],['kashf','رقم الكشف'],...COLS];
function stmtPrintCols(){
  const saved=Array.isArray(state.stmtPrintCols)?state.stmtPrintCols.filter(k=>STMT_COLS.some(c=>c[0]===k)):[];
  return saved.length?saved:STMT_COLS.map(c=>c[0]);
}
function stmtColsForm(){
  const cur=stmtPrintCols();const dlg=$('#dlg');
  dlg.innerHTML=`<h2 style="margin:0 0 10px">🖨 خانات طباعة كشف الحساب</h2>
  <p style="margin:0 0 10px;color:#46635a">علّم على الخانات اللي عايزها تطلع في الطباعة بس، واختيارك هيتحفظ.</p>
  <div style="display:flex;gap:8px;margin-bottom:10px">
    <button class="ghost" type="button" onclick="document.querySelectorAll('.scol input').forEach(c=>c.checked=true)">تحديد الكل</button>
    <button class="ghost" type="button" onclick="document.querySelectorAll('.scol input').forEach(c=>c.checked=false)">إلغاء الكل</button>
  </div>
  <div style="max-height:50vh;overflow:auto;border:1px solid #d9e6df;border-radius:10px;padding:8px;display:grid;grid-template-columns:1fr 1fr;gap:2px 10px">
  ${STMT_COLS.map(([k,l])=>`<label class="scol" style="display:flex;gap:8px;align-items:center;padding:6px 4px;cursor:pointer"><input type="checkbox" value="${k}" ${cur.includes(k)?'checked':''}> ${l}</label>`).join('')}
  </div>
  <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
    <button class="act" type="button" onclick="saveStmtCols()">حفظ</button>
    <button class="ghost" type="button" onclick="document.querySelector('#dlg').close()">إغلاق</button>
  </div>`;
  dlg.showModal();
}
function saveStmtCols(){
  const checked=[...document.querySelectorAll('.scol input:checked')].map(c=>c.value);
  if(!checked.length){toast('اختار خانة واحدة على الأقل للطباعة');return}
  state.stmtPrintCols=checked;
  $('#dlg').close();save();pgStatement();
}
function stmtVisibleMonths(){const emp=state.employees.find(e=>e.id===stmtEmp);
  return stmtMonths().filter(m=>!emp?.lastMonth||m.key<=emp.lastMonth);}
function stmtPrintSheet(all){
  const emp=state.employees.find(e=>e.id===stmtEmp);
  const cols=STMT_COLS.filter(([k])=>stmtPrintCols().includes(k));
  const cell=(k,m,r)=>k==='month'?`<td class="pname">${m.label}</td>`
    :k==='kashf'?`<td>${esc(r.kashf||'—')}</td>`
    :`<td class="${k==='cash'?'pcash':k==='totalDue'?'pdue':''} ${r[k]<0?'neg':''}">${fmt(r[k])}</td>`;
  const totals={};for(const m of stmtVisibleMonths()){const r=all[m.key]?.[stmtEmp]||{};
    for(const [k] of cols)if(k!=='month'&&k!=='kashf'&&!r.traveling)totals[k]=(totals[k]||0)+Math.max(0,r[k]||0);}
  return `<div${cols.length>8?' class="landscape"':''}><h2>كشف حساب — ${esc(emp?emp.name:'')}</h2>
  <table class="printtable"><thead><tr>${cols.map(([k,l])=>`<th class="${k==='cash'?'pcash':''}">${l}</th>`).join('')}</tr></thead>
  <tbody>${stmtVisibleMonths().map(m=>{const r=all[m.key]?.[stmtEmp]||{};return `<tr>${cols.map(([k])=>cell(k,m,r)).join('')}</tr>`}).join('')}</tbody>
  <tfoot><tr>${cols.map(([k],i)=>i===0?'<td class="pname">الإجمالي</td>'
    :k==='month'||k==='kashf'?'<td></td>'
    :`<td class="${k==='cash'?'pcash':k==='totalDue'?'pdue':''}">${fmt(totals[k]||0)}</td>`).join('')}</tr></tfoot></table></div>`;
}
let stmtTab='account', stmtMoveEmp='', stmtMoveMonth='';
function stmtMovesList(){
  return [...state.movements]
    .filter(m=>(!stmtMoveEmp||m.empId===+stmtMoveEmp)
      &&(!stmtMoveMonth||String(m.date).slice(0,7)===stmtMoveMonth))
    .sort((a,b)=>String(b.date).localeCompare(String(a.date)));
}
function stmtMoveMonths(){
  const keys=new Set(months().map(m=>m.key));
  for(const m of state.movements){const ym=String(m.date||'').slice(0,7);if(/^\d{4}-\d{2}$/.test(ym))keys.add(ym);}
  return [...keys].sort().reverse().map(makeMonth);
}
function stmtMovesRows(){
  return stmtMovesList().map(m=>`<tr><td>${esc(m.date)}</td><td class="name">${esc(state.employees.find(e=>e.id===m.empId)?.name||'')}</td><td>${esc(m.type)}</td><td>${fmt(m.amount)}</td><td>${esc(m.note||'')}</td>
  <td class="actcell" style="white-space:nowrap"><button class="ghost" onclick="moveForm(${m.id})">تعديل</button> <button class="danger" onclick="delMove(${m.id})">حذف</button></td></tr>`).join('')
  ||'<tr><td colspan="6">لا توجد حركات يومية في الفلتر الحالي</td></tr>';
}
function stmtMovesPrint(){
  const emp=stmtMoveEmp?state.employees.find(e=>e.id===+stmtMoveEmp):null;
  const mon=stmtMoveMonth?makeMonth(stmtMoveMonth).label:'كل الشهور';
  return `<h2>الحركات اليومية — ${esc(emp?emp.name:'كل الموظفين')} — ${mon}</h2>
  <table class="printtable"><thead><tr><th>التاريخ</th><th>اسم الموظف</th><th>الحركة</th><th>المبلغ / الأيام</th><th>بيان</th></tr></thead>
  <tbody>${stmtMovesList().map(m=>`<tr><td>${esc(m.date)}</td><td class="pname">${esc(state.employees.find(e=>e.id===m.empId)?.name||'')}</td><td>${esc(m.type)}</td><td>${fmt(m.amount)}</td><td>${esc(m.note||'')}</td></tr>`).join('')||'<tr><td colspan="5">لا توجد حركات يومية في الفلتر الحالي</td></tr>'}</tbody></table>`;
}
function pgStatement(){
  if(!state.employees.some(e=>e.id===stmtEmp))stmtEmp=state.employees[0]?.id;
  const all=computeAll(state);
  const tabs=`<div class="toolbar" style="margin-bottom:10px"><select class="tabselect" onchange="stmtTab=this.value;pgStatement()">
    <option value="account" ${stmtTab==='account'?'selected':''}>🧾 كشف الحساب</option>
    <option value="moves" ${stmtTab==='moves'?'selected':''}>📅 الحركات اليومية</option></select></div>`;
  if(stmtTab==='moves'){
    $('#main').innerHTML=`${tabs}
    <div class="toolbar">
      <input list="empListStmtMoves" placeholder="كل الموظفين — ابحث بالاسم…" autocomplete="off" value="${stmtMoveEmp?esc(state.employees.find(e=>e.id===+stmtMoveEmp)?.name||''):''}" oninput="stmtMoveEmpSearch(this.value)">${empDatalist('empListStmtMoves')}
      <select onchange="stmtMoveMonth=this.value;pgStatement()"><option value="">كل الشهور</option>${stmtMoveMonths().map(m=>`<option value="${m.key}" ${stmtMoveMonth===m.key?'selected':''}>${m.label}</option>`).join('')}</select>
      <button class="act" onclick="moveForm()">➕ حركة جديدة</button>
      <button class="ghost" onclick="window.print()">🖨 طباعة</button>
      <span id="stmtMovesCount">${stmtMovesList().length} حركة</span></div>
    <div class="tblwrap"><table><thead><tr><th>التاريخ</th><th>اسم الموظف</th><th>الحركة</th><th>المبلغ / الأيام</th><th>بيان</th><th></th></tr></thead>
    <tbody id="stmtMovesBody">${stmtMovesRows()}</tbody></table></div>
    <div class="printsheet" id="stmtMovesPrint">${stmtMovesPrint()}</div>`;
    return;
  }
  $('#main').innerHTML=`${tabs}
  <div class="toolbar"><input list="empListStmt" placeholder="ابحث باسم الموظف…" autocomplete="off" value="${esc(state.employees.find(e=>e.id===stmtEmp)?.name||'')}" oninput="stmtEmpSearch(this.value)" onchange="stmtEmpSearch(this.value)">${empDatalist('empListStmt')}
  <button class="ghost" onclick="stmtColsForm()">🖨 خانات الطباعة</button>
  <button class="ghost" onclick="window.print()">🖨 طباعة</button>${monthsBtn()}</div>
  <div class="tblwrap"><table><thead><tr><th>الشهر</th><th>رقم الكشف</th>${COLS.map(c=>`<th>${c[1]}</th>`).join('')}</tr></thead>
  <tbody>${stmtEmp==null?`<tr><td colspan="${COLS.length+2}">لا يوجد موظفون بعد — ضيف موظف أو استورد إكسيل من صفحة الموظفين</td></tr>`:stmtVisibleMonths().map(m=>{const r=all[m.key]?.[stmtEmp]||{};return `<tr><td class="name">${m.label}</td><td>${esc(r.kashf||'—')}</td>${COLS.map(([k])=>`<td class="${payCellClass(k,r[k])}">${fmt(r[k])}</td>`).join('')}</tr>`}).join('')}</tbody></table></div>
  <div class="printsheet">${stmtPrintSheet(all)}</div>`;
}


/* ---------- الإعدادات: اللون والخط والعنوان واللغة ---------- */
const DEFAULT_TITLE=document.querySelector('header h1')?.textContent||'برنامج الرواتب';
const FONTS=[["'Segoe UI',Tahoma,Arial,sans-serif",'Segoe UI'],["Tahoma,Arial,sans-serif",'Tahoma'],["Arial,sans-serif",'Arial'],["'Traditional Arabic','Times New Roman',serif",'Traditional Arabic'],["'Simplified Arabic',Tahoma,sans-serif",'Simplified Arabic'],["Georgia,'Times New Roman',serif",'Georgia']];
const COLOR_PRESETS=['#0b6b4f','#1d4ed8','#7c3aed','#b45309','#be123c','#0f766e','#334155','#a16207'];
function settings(){if(!state)return{};state.settings=state.settings||{};return state.settings}
const I18N={
'برنامج الرواتب — تجريبي':'Payroll Program — Demo','برنامج الرواتب':'Payroll Program',
'نسخة تجريبية ببيانات وهمية للتجربة فقط — البرنامج الأصلي على الويندوز ببياناتك الحقيقية':'Demo with fake data for trying only — the real program on Windows has your real data',
'الموظفون والحركات اليومية والرواتب الشهرية والسلف وكشف الحساب — يعمل بدون إنترنت وبياناتك على جهازك':'Employees, daily movements, monthly payroll, loans and statements — works offline, your data stays on your device',
'إصدار':'Version','الرئيسية':'Home','الموظفون':'Employees','الحركات اليومية':'Daily Movements','الرواتب الشهرية':'Monthly Payroll',
'السلف':'Loans','كشف حساب':'Statement','كشف الحساب':'Statement','تصدير إكسيل':'Export Excel','مراجعة الشيت':'Sheet Review','الإعدادات':'Settings',
'رواتب سنة':'Payroll of','إجمالي سنة':'Total of','إجمالي السنة':'Year total','إجمالي الموظفين':'Total employees','مداوم':'Present','مسافر':'Traveling',
'المداومون':'Present employees','المسافرون':'Traveling employees','المداومين':'present employees','المسافرين':'traveling employees',
'لا يوجد موظفون':'No employees','اضغط لعرض أسماء':'Click to show names of','لا توجد رواتب بعد':'No payroll yet',
'رسم بياني دائري لإجمالي رواتب شهور السنة':'Pie chart of monthly payroll totals','السنة':'Year','الشهر':'Month','رواتب':'Payroll',
'يناير':'January','فبراير':'February','مارس':'March','أبريل':'April','مايو':'May','يونيو':'June','يوليو':'July','أغسطس':'August','سبتمبر':'September','أكتوبر':'October','نوفمبر':'November','ديسمبر':'December',
'ابحث بالاسم أو رقم الكشف':'Search by name or statement no.','ابحث باسم الموظف':'Search by employee name','ابحث بالاسم':'Search by name','ابحث في القيم ثم اضغط تطبيق':'Search values then press Apply','ابحث في القيم':'Search values','اتطبق الفلتر ✓':'Filter applied ✓','اتطبق الفلتر: لا توجد قيم معلّمة':'Filter applied: no values ticked',
'كل الأقسام':'All departments','موظف جديد':'New employee','اسم الموظف':'Employee name','القسم':'Department','الوظيفة':'Job','نوع الأجر':'Pay type',
'الراتب الثابت':'Fixed salary','قطعة':'Piece','البنك':'Bank','التأمين':'Insurance','تعديل':'Edit','حذف':'Delete','حفظ':'Save','إلغاء':'Cancel','إغلاق':'Close',
'تعديل موظف':'Edit employee','إضافة الموظف':'Add employee','نوع الأجر (ثابت / قطعة / ثابت + عموله)':'Pay type (fixed / piece / fixed + commission)',
'ثابت + عموله':'Fixed + commission','ثابت':'Fixed','الراتب والعمولة وعمولة الموديل والبنك والتأمين تتعدل من الرواتب الشهرية في الشهر المطلوب، وتسري عليه وعلى اللي بعده بس.':'Salary, commission, model commission, bank and insurance are edited from Monthly Payroll in the required month, applying from that month onward only.',
'حذف الموظف':'Delete employee','آخر شهر داوم فيه':'Last month worked','تعديل آخر شهر':'Edit last month','إرجاعه للعمل':'Restore to work','حذف من بعد الشهر ده':'Remove after this month','هيتمسح الموظف وحركاته اليومية وبيانات رواتبه الشهرية، ومش هينفع التراجع.':'The employee, their daily movements and monthly payroll data will be deleted. This cannot be undone.',
'اضغط لعرض تعديلات الموظف':'Click to show employee edits','تعديلات':'Edits of','لسه ما فيش تعديلات متسجلة على الموظف ده. أي تعديل من دلوقتي هيظهر هنا.':'No edits recorded for this employee yet. Any edit from now on will appear here.',
'الراتب الأساسي':'Base salary','العمولة':'Commission','عمولة الموديل':'Model commission','عدد القطع':'Pieces','الموديل':'Model',
'تعليم الموظف مداوماً من':'Marking employee present from','تعليم الموظف مسافراً (إلغاء علامة المداوم) من':'Marking employee traveling (removing present mark) from',
'حركة جديدة':'New movement','التاريخ':'Date','الحركة':'Movement','المبلغ / الأيام':'Amount / days','بيان':'Note','لا توجد حركات مسجلة بعد':'No movements recorded yet',
'تعديل حركة يومية':'Edit daily movement','حركة يومية جديدة':'New daily movement','المبلغ (أو أيام الغياب)':'Amount (or absence days)',
'اختر موظفاً من نتائج البحث بالاسم':'Choose an employee from the name search results','تعديل حركة':'Edit movement','إضافة حركة':'Add movement',
'حذف الحركة؟':'Delete this movement?','حذف حركة':'Delete movement','بمبلغ':'amount','بتاريخ':'on','المبلغ من':'Amount from','، والنوع إلى':', type to','، والتاريخ إلى':', date to',
'أوفر تايم':'Overtime','مكافئات':'Bonuses','إضافات اخري':'Other additions','إضافات أخرى':'Other additions','غياب':'Absence','أيام الغياب':'Absence days','خصم الغياب':'Absence deduction',
'اقامه':'Residence','إقامة':'Residence','سلفه':'Loan','سلفة':'Loan','خصومات اخري':'Other deductions','خصومات أخرى':'Other deductions','خصومات':'Deductions','ما قبله':'Previous balance',
'فلتر':'Filter','مسح كل الفلاتر':'Clear all filters','تحديد الكل':'Select all','إلغاء الكل':'Clear all','لا توجد قيم':'No values','تطبيق':'Apply','مسح الفلتر':'Clear filter',
'إجمالي ما له':'Total due','يخصم':'Deduct','خصم التأمين':'Insurance deduction','باقي ما له':'Remaining due','إجمالي ما عليه':'Total owed','متبقي عليه':'Remaining owed',
'رقم الكشف':'Statement no.','ملاحظات':'Notes','بدون كشف':'No statement','كل الكشوف':'All statements','كشوف رقم':'Statements','كشف رقم':'Statement','كشف':'Statement',
'مجاميع الكشوف':'Statement totals','عدد الموظفين':'Employees','المجموع (باقي ما له + بنك)':'Total (remaining due + bank)','بنك':'Bank',
'رواتب شهر':'Payroll of','لا يوجد موظفون في الفلتر الحالي':'No employees in the current filter','فلتر مداوم / مسافر':'Present / traveling filter','مداوم / مسافر':'Present / traveling',
'ما فيش تغيير يتحفظ':'No change to save','طباعة':'Print','طباعة السلف':'Print loans','طباعة توقيع الموظف':'Print employee signature','توقيع الموظف':'Employee signature','المدفوع':'Paid','السلف — توقيع الموظف':'Loans — employee signature','الإجمالي':'Total','الاسم':'Name','د.ك':'KWD','تجريبي':'Demo','موظف':'employee','شهر':'month',
'السلفة وإجمالي ما له بالشهر':'Loan & total due by month','السلفة وإجمالي ما له':'Loan & total due','السلفة اللي عليه':'Outstanding loan',
'إجمالي السلف':'Total loans','إجمالي المدفوع (يخصم)':'Total paid (deduct)','إجمالي المدفوع':'Total paid','الباقي':'Remaining','عدد السلف':'Loans count','آخر سلفة':'Last loan',
'موظفون أخدوا سلف':'Employees who took loans','اضغط لعرض تفاصيل سلف الموظف':'Click to show employee loan details',
'لا يوجد موظفون أخدوا سلف في الفلتر الحالي':'No employees with loans in the current filter','لا يوجد موظفون عليهم سلفة في الشهر ده':'No employees with an outstanding loan this month',
'السلف اللي أخدها':'Loans taken','المبلغ':'Amount','لا توجد سلف مسجلة.':'No loans recorded.','المدفوع (يخصم) بالشهور':'Paid (deduct) by month','لسه ما اتدفعش حاجة.':'Nothing paid yet.','سلف':'loans',
'تحديد شهور كشف الحساب':'Set statement months','حذف الشهر من كشف الحساب':'Remove month from statement','إضافة شهر':'Add month','إضافة الشهر':'Add the month',
'من شهر':'From month','إلى شهر':'To month','تطبيق الفترة':'Apply period','الشهر ده موجود أصلاً':'This month already exists','لازم يفضل شهر واحد على الأقل':'At least one month must remain',
'شهر البداية بعد شهر النهاية':'Start month is after end month','الفترة كبيرة قوي، أقصى حاجة':'Period too long, maximum',
'التحديد ده لكشف الحساب بس. الرواتب الشهرية أوتوماتيك: أول ما الشهر يبدأ بيتحسب على طول من غير ما تحدده.':'This selection is for the statement only. Monthly payroll is automatic: as soon as a month starts it is calculated right away.',
'خانات الطباعة':'Print columns','خانات طباعة كشف الحساب':'Statement print columns','علّم على الخانات اللي عايزها تطلع في الطباعة بس، واختيارك هيتحفظ.':'Tick the columns you want in print only; your choice is saved.',
'اختار خانة واحدة على الأقل للطباعة':'Choose at least one column for printing','كل الشهور':'All months','كل الموظفين':'All employees','لا توجد حركات يومية في الفلتر الحالي':'No daily movements in the current filter',
'تنزيل شيت إكسيل طبق الأصل من ملفك':'Download an Excel sheet identical to your file','تنزيل شيت الإكسيل':'Download Excel sheet',
'نسخة احتياطية من بيانات البرنامج':'Backup of program data','تنزيل نسخة احتياطية':'Download backup','استرجاع نسخة':'Restore backup',
'جارٍ تجهيز الملف':'Preparing the file','تم تنزيل الملف:':'File downloaded:','تم الإلغاء':'Cancelled',
'في النسخة التجريبية التصدير مقفول، وبيشتغل في برنامج الويندوز ببياناتك الحقيقية.':'Export is locked in the demo; it works in the Windows program with your real data.',
'حدث خطأ:':'An error occurred:','تم الحفظ':'Saved',
'دي نسخة تجريبية ببيانات وهمية. البرنامج الأصلي على الويندوز فيه مراجعة شيتك الحقيقي والأخطاء اللي لقيناها وإصلاحها، وتصدير إكسيل طبق الأصل من ملفك.':'This is a demo with fake data. The real Windows program contains the review of your actual sheet, the errors found and fixed, and an identical Excel export.',
'جرّب: ضيف حركة يومية، أو عدّل عدد القطع في الرواتب الشهرية، وهتلاقي الحسابات بتتحدث لوحدها.':'Try: add a daily movement, or edit piece counts in Monthly Payroll, and the calculations update by themselves.',
'اللون':'Color','الخط':'Font','حجم الخط':'Font size','عنوان البرنامج':'Program title','اللغة':'Language','العربية':'Arabic','الإنجليزية':'English',
'اختر لون البرنامج':'Choose the program color','لون مخصص':'Custom color','رجوع للافتراضي':'Reset to default',
'الإعدادات بتتحفظ على الجهاز وتفضل ثابتة.':'Settings are saved on this device and stay fixed.',
'المبالغ لا تكون بالسالب':'Amounts cannot be negative','المبلغ لا يكون بالسالب':'Amount cannot be negative',
'أيام الغياب في الشهر لا تزيد عن 31 يوم':'Absence days in a month cannot exceed 31',
'تاريخ الحركة في المستقبل، متأكد إن التاريخ صح؟':'Movement date is in the future. Is the date correct?',
'اتأكد من التاريخ والمبلغ':'Check the date and amount','الشهر ده بعيد قوي، اتأكد من السنة':'That month is too far away, check the year',
'الاسم ده مسجل لموظف تاني، ولازم كل اسم يبقى مختلف عشان الحسابات وكشف الحساب والإكسيل ما يتلخبطوش':'This name belongs to another employee; every name must be unique so accounts, statements and Excel do not mix up',
'الموظف ده ما عليهوش تأمين أصلاً، فلا يصح خصم تأمين منه':'This employee has no insurance, so no insurance deduction applies',
'خصم التأمين أكبر من مبلغ التأمين نفسه':'Insurance deduction is larger than the insurance amount itself',
'تعذر الحفظ على الجهاز، التعديل لم يُحفظ. نزّل نسخة احتياطية من صفحة تصدير إكسيل.':'Could not save on this device; the change was not saved. Download a backup from Export Excel.',
'الملف ده مش نسخة احتياطية سليمة':'This file is not a valid backup','الملف ده مش نسخة احتياطية من برنامج الرواتب':'This file is not a payroll program backup',
'استرجاع النسخة دي هيستبدل البيانات الحالية كلها. متأكد؟ نزّل نسخة احتياطية من الحالية الأول لو محتاجها.':'Restoring will replace all current data. Are you sure? Download a backup of the current data first if you need it.',
'تعذر قراءة الملف':'Could not read the file','ابحث بالاسم أو القسم أو الوظيفة':'Search by name, department or job',
'ابحث بالاسم أو الحركة أو البيان':'Search by name, movement or note','لا توجد حركات في البحث أو الفلتر الحالي':'No movements in the current search or filter',
'حركة':'movement'
};
const I18N_KEYS=Object.keys(I18N).sort((a,b)=>b.length-a.length);
function tr(s){if(settings().lang!=='en'||!s)return s;let out=String(s);for(const k of I18N_KEYS)if(out.includes(k))out=out.split(k).join(I18N[k]);return out}
let translating=false;
/* الترجمة قابلة للرجوع: بنحفظ النص العربي الأصلي قبل ترجمته، ولما اللغة ترجع عربي بنرجّع الأصل —
   خصوصاً النصوص الثابتة اللي مش بتتعاد كتابتها مع كل صفحة (سطر التعريف وشارة الإصدار في الأعلى). */
const ORIG_TEXT=new WeakMap(),ORIG_ATTR=new WeakMap();
function translateDom(){
  if(translating)return;translating=true;
  const en=settings().lang==='en';
  const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
  for(const n of nodes){
    if(n.parentElement?.closest('header h1,.name,.pname,[data-notranslate]'))continue;
    const saved=ORIG_TEXT.get(n);
    if(en){
      if(saved&&n.nodeValue===saved.translated)continue;
      const t=tr(n.nodeValue);
      if(t!==n.nodeValue){ORIG_TEXT.set(n,{orig:n.nodeValue,translated:t});n.nodeValue=t}
    }else if(saved&&n.nodeValue===saved.translated){n.nodeValue=saved.orig;ORIG_TEXT.delete(n)}
  }
  document.querySelectorAll('[placeholder],[title]').forEach(el=>{
    let saved=ORIG_ATTR.get(el);
    for(const a of ['placeholder','title']){
      const v=el.getAttribute(a);if(!v)continue;
      const s=saved&&saved[a];
      if(en){
        if(s&&v===s.translated)continue;
        const t=tr(v);
        if(t!==v){saved=saved||{};saved[a]={orig:v,translated:t};ORIG_ATTR.set(el,saved);el.setAttribute(a,t)}
      }else if(s&&v===s.translated){el.setAttribute(a,s.orig);delete saved[a]}
    }
  });
  translating=false;
}
new MutationObserver(()=>{if(settings().lang==='en')translateDom()}).observe(document.documentElement,{childList:true,subtree:true});
function applySettings(){
  const s=settings(),color=s.color||'#0b6b4f',font=s.font||FONTS[0][0],size=s.fontSize||18;
  const root=document.documentElement.style;
  root.setProperty('--brand',color);
  root.setProperty('--font',font);
  root.setProperty('--fs',size+'px');
  /* العنوان الافتراضي بيترجم مع اللغة ويرجع عربي معاها؛ العنوان اللي كتبه المستخدم بنفسه يفضل زي ما هو */
  const title=s.title||(s.lang==='en'?tr(DEFAULT_TITLE):DEFAULT_TITLE);
  const h=document.querySelector('header h1');if(h)h.textContent=title;
  document.title=title;
  document.documentElement.lang=s.lang==='en'?'en':'ar';
  document.documentElement.dir=s.lang==='en'?'ltr':'rtl';
  translateDom();
}
function setSetting(k,v){settings()[k]=v;save();applySettings();renderNav();render()}
function resetSettings(){state.settings={};save();applySettings();renderNav();render()}
function pgSettings(){
  const s=settings(),color=s.color||'#0b6b4f';
  $('#main').innerHTML=`<div class="panel" style="max-width:640px"><h2>⚙️ الإعدادات</h2>
  <form class="grid" onsubmit="event.preventDefault()">
  <label>عنوان البرنامج<input value="${esc(s.title||DEFAULT_TITLE)}" onchange="setSetting('title',this.value.trim())"></label>
  <label>اللغة<select onchange="setSetting('lang',this.value)">
    <option value="ar" ${s.lang!=='en'?'selected':''}>العربية</option>
    <option value="en" ${s.lang==='en'?'selected':''}>الإنجليزية (English)</option></select></label>
  <label>الخط<select onchange="setSetting('font',this.value)">
    ${FONTS.map(([v,l])=>`<option value="${esc(v)}" ${(s.font||FONTS[0][0])===v?'selected':''}>${l}</option>`).join('')}</select></label>
  <label>حجم الخط<select onchange="setSetting('fontSize',+this.value)">
    ${[16,17,18,19,20,22,24].map(n=>`<option value="${n}" ${(s.fontSize||18)===n?'selected':''}>${n}</option>`).join('')}</select></label>
  </form>
  <p style="margin:16px 0 8px;font-weight:700">اللون — اختر لون البرنامج</p>
  <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center">
    ${COLOR_PRESETS.map(c=>`<button type="button" title="${c}" onclick="setSetting('color','${c}')" style="width:42px;height:42px;border-radius:50%;background:${c};border:${color===c?'4px solid #17352b':'2px solid #c9d8d0'};cursor:pointer"></button>`).join('')}
    <label style="display:flex;align-items:center;gap:6px">لون مخصص <input type="color" value="${color}" onchange="setSetting('color',this.value)" style="width:52px;height:42px;padding:2px;cursor:pointer"></label>
  </div>
  <p style="color:#5a7268">الإعدادات بتتحفظ على الجهاز وتفضل ثابتة.</p>
  <button class="ghost" onclick="resetSettings()">رجوع للافتراضي</button></div>`;
}


/* ---------- تصدير إكسيل ---------- */
function pgExport(){
  $('#main').innerHTML=`<div class="panel"><h2>📥 تنزيل شيت إكسيل طبق الأصل من ملفك</h2>
  <p>ينزّل نفس ملفك بنفس الصفحات والتنسيق والمعادلات: الرئيسية، بيانات الموظفين، الحركات اليومية، الشهور الأوتوماتيك (${months()[0].label} إلى ${months()[months().length-1].label}، وملف الإكسيل بياخد آخر 13 شهر)، وكشف حساب — محدّثاً ببيانات البرنامج الحالية، ومع إصلاح الأخطاء الصامتة التي كانت تمنع الحركات اليومية من الوصول للشهور.</p>
  <button class="act" onclick="doExport()">تنزيل شيت الإكسيل</button>
  <div id="expMsg" style="margin-top:12px"></div></div>
  <div class="panel"><h2>نسخة احتياطية من بيانات البرنامج</h2>
  <button class="ghost" onclick="backup()">تنزيل نسخة احتياطية</button>
  <label class="ghost" style="display:inline-block">استرجاع نسخة <input type="file" accept=".json" style="display:none" onchange="restore(this)"></label></div>`;
}
async function doExport(){
  const msg=$('#expMsg');msg.textContent='جارٍ تجهيز الملف…';
  try{
    if(window.payrollAPI){const r=await window.payrollAPI.exportExcel(state,stmtEmp);msg.innerHTML=r?`<div class="ok">تم تنزيل الملف: ${esc(r)}</div>`:'تم الإلغاء';}
    else msg.innerHTML='<div class="warn">التصدير يعمل من داخل برنامج الويندوز المثبّت.</div>';
  }catch(e){msg.innerHTML=`<div class="err">حدث خطأ: ${esc(e.message)}</div>`}
}
function backup(){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(state)],{type:'application/json'}));a.download='نسخة-احتياطية-الرواتب-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000)}
function restore(inp){const f=inp.files[0];if(!f)return;f.text().then(t=>{
  let data;try{data=JSON.parse(t)}catch(e){alert(tr('الملف ده مش نسخة احتياطية سليمة'));return}
  if(!data||!Array.isArray(data.employees)||!Array.isArray(data.movements)||typeof data.monthly!=='object'||!data.monthly){
    alert(tr('الملف ده مش نسخة احتياطية من برنامج الرواتب'));return}
  if(!confirm(tr('استرجاع النسخة دي هيستبدل البيانات الحالية كلها. متأكد؟ نزّل نسخة احتياطية من الحالية الأول لو محتاجها.')))return;
  state=normalizeState(data);curMonth=state.months[state.months.length-1];stmtEmp=realEmps()[0]?.id;
  applySettings();save();renderNav();render();
}).catch(()=>alert(tr('تعذر قراءة الملف')));inp.value=''}

/* ---------- مراجعة الشيت ---------- */
function pgAudit(){
  $('#main').innerHTML=`<div class="panel"><h2>🔍 مراجعة شيت الرواتب الأصلي</h2>
  <p><b>فكرة الشيت:</b> 86 موظفاً فعلياً (و14 خانة احتياطية «موظف 88–100») في أقسام البدلات والدشاديش والأقمشة والخامات وعام. لكل موظف راتب ثابت و/أو سعر قطعة وسعر موديل ومبلغ بنك وتأمين 20. الحركات اليومية (أوفر تايم، مكافئات، إضافات، غياب، إقامة، سلفة، خصومات) تتجمع شهرياً، و«إجمالي ما له» = الراتب + القطع + الموديل + الإضافات − خصم الغياب (الراتب ÷ 30 × أيام الغياب)، و«باقي ما له» = ما له − يخصم − خصم التأمين − البنك، و«متبقي عليه» = ما عليه − يخصم ويترحّل للشهر التالي في «ما قبله». الشهور الأوتوماتيك (${months()[0].label} إلى ${months()[months().length-1].label}، وملف الإكسيل بياخد آخر 13 شهر)، وكشف حساب لكل موظف، وصفحة رئيسية بإجمالي الرواتب والسلف.</p>
  <div class="err"><b>خطأ أساسي:</b> الحركات اليومية لا تصل إلى الشهور أصلاً؛ عمود الشهر فيها نص «Jan-27» بينما معادلات الشهور تقارنه بتاريخ حقيقي، فالنتيجة صفر دائماً بدون أي رسالة خطأ. كذلك «أوفر تايم» مكتوبة بهمزة في الحركات وبدونها في الشهور، و«غياب» مقابل «أيام الغياب»، فلا يتجمعان حتى لو صُحّح التاريخ.</div>
  <div class="err"><b>صفحة الرئيسية:</b> عمود «السلف» يجمع كل الخصومات لا السلف فقط، وبنفس خطأ التاريخ فهو صفر دائماً، ولا تشمل ديسمبر 2026.</div>
  <div class="ok"><b>التأمين:</b> في الشيت كان رصيده يبقى 20 كل شهر وبمعادلة ثابتة. في البرنامج بيتخصم مرة واحدة في السنة: لو اتخصم في شهر، باقي شهور السنة ما يجيش عليه تأمين ولا يتخصم تاني، ويرجع أول السنة اللي بعدها.</div>
  <div class="warn"><b>البنك:</b> مبلغ البنك يترحّل كما هو كل شهر، فالموظفون بالقطعة يظهر «باقي ما له» لهم سالباً قبل إدخال عدد القطع (إجمالي باقي ما له الحالي −3,788 لأن البنك 10,593 والرواتب الثابتة 6,805).</div>
  <div class="warn"><b>بيانات تحتاج تأكيد:</b> الموظف «اسلام» بالقطعة وسعرا القطعة والموديل عنده صفر، وقسم «الدشاديش» مكتوب بصورتين (بمسافة وبدونها) فينقسم في أي تجميع، وأسماء كثيرة بمسافات زائدة، وخانة «موظف 100» مكررة مرتين، وكشف الحساب يبحث بمطابقة تقريبية قد ترجع موظفاً آخر عند اختلاف الاسم، وفيه معادلات ملصقة كنص في خلية بعيدة.</div>
  <div class="ok"><b>في البرنامج:</b> الحسابات نفسها كما هي، مع إصلاح وصول الحركات اليومية للشهور واختلاف كتابة «أوفر تايم» و«غياب»، وعمود السلف يجمع السلف فقط، وكشف الحساب بمطابقة دقيقة. ملفك الأصلي لم يُمسّ، والتصدير يخرج بنفس شكله ومعادلاته بعد إصلاح هذه الأخطاء.</div></div>`;
}
init();
