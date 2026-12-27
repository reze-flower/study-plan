'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const paths = {
  day:'M4 5h16v16H4z M4 10h16 M8 3v4 M16 3v4 M9 15l2 2 4-4',
  all:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  exams:'M2 9l10-5 10 5-10 5L2 9zm4 2v6q6 5 12 0v-6m4-2v7',
  review:'M14 4H4v16h16v-9 M9 15l1-4L19 2l3 3-9 9z',
  clock:'M12 3a9 9 0 1 0 .01 0 M12 7v5l3 2',
  book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  pin:'M19 10q0 5-7 12-7-7-7-12a7 7 0 1 1 14 0 M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  left:'M15 6l-6 6 6 6',right:'M9 6l6 6-6 6', down:'M6 9l6 6 6-6',
  arrow:'M4 12h16m-6-6 6 6-6 6',ok:'M5 12l5 5L20 7',copy:'M8 8h12v13H8zM4 16H3V3h12v1',
  mug:'M3 9h14v5a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6z M17 10h2a3 3 0 0 1-2 6 M7 3v2m5-2v2',
  chart:'M12 3a9 9 0 1 0 9 9h-9z M16 2.8v5.1h5.1Q20 4 16 2.8z'
};
const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[name]+'"/></svg>';
const tabs = {day:'日程',all:'总览',exams:'考试',review:'复盘'};
const palette = {'高数':'jade','线代':'blue','C语言':'apricot','大计':'plum','思法':'rose','英语':'blue','学科导论':'plum'};
const color = e => palette[e.subject] || 'grey';
const min = t => Number(t.slice(0,2))*60 + Number(t.slice(3,5));
const dur = e => min(e.end)-min(e.start);
const total = (es,k='自习') => es.filter(e=>e.kind===k).reduce((s,e)=>s+dur(e),0);
const lengthText = n => (n>=60 ? Math.floor(n/60)+'小时':'') + (n%60 || n===0 ? (n%60)+'分钟':'');
const week = d => '日一二三四五六'[new Date(d+'T00:00:00Z').getUTCDay()];
const dateText = d => (+d.slice(5,7))+'月'+(+d.slice(-2))+'日';
const dateDiff = (a,b) => Math.round((Date.parse(a)-Date.parse(b))/86400000);
const short = s => s==='C语言'?'C 语言':s;
const now = () => new Date(Date.now()+28800000).toISOString();
const range = e => e.start+' – '+e.end;
let plan, dates=[], day, today, time, exams=[], mode='day', only=false, allOpen=false;
let fetching=false, stale=false, toastTimer, persistent=true;
const doneSet = new Set(), opened = new Set();
const key = e => 'study-plan:v1:'+JSON.stringify([e.date,e.kind,e.subject,e.title,e.rep]);
const done = e => doneSet.has(key(e));
const esFor = d => plan.events.filter(e=>e.date===d);
const isStudy = e => e.kind==='自习';
const isNow = e => e.date===today && e.start<=time && time<e.end;
const isNext = e => e.date>today || (e.date===today && time<e.start);
const isCore = e => ['自习','考试','课程','出发'].includes(e.kind);
const ratio = (a,b) => b ? Math.round(a*100/b) : 0;
const closest = d => dates.find(x=>x>=d) || dates.at(-1);
function toast(t){
  $('toast').textContent=t;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>$('toast').classList.remove('show'),2800);
}
function readChecks(){
  try{
    for(const e of plan.events.filter(isStudy)){
      const k=key(e);
      if(localStorage.getItem(k)==='1') doneSet.add(k); else doneSet.delete(k);
    }
  }catch{ persistent=false }
}
function updateClock(){
  const stamp=now(), old=today;
  today=stamp.slice(0,10);time=stamp.slice(11,16);
  if(mode!=='review' && old!==today && day===old && dates.length) day=closest(today);
}
function setData(data){
  const cnt=new Map();
  data.events.forEach((e,i)=>{
    const id=JSON.stringify([e.date,e.kind,e.subject,e.title]);
    e.i=i; e.rep=cnt.get(id)||0;cnt.set(id,e.rep+1);
  });
  plan=data;dates=Object.keys(data.days).sort();
  exams=data.events.filter(e=>e.kind==='考试');
  updateClock();
  if(!dates.includes(day)) day=closest(today);
  readChecks();
  $('nav').hidden=false;
  render();
}
async function refresh(manual=false){
  if(fetching) return;
  fetching=true;
  $('refresh').classList.add('busy');
  const controller = new AbortController(), timer=setTimeout(()=>controller.abort(),14000);
  try {
    const res=await fetch('./plan.json?v='+Date.now(),{cache:'no-store',signal:controller.signal});
    if(!res.ok) throw Error('network');
    const data=await res.json();
    if(!data.events?.length || !Object.keys(data.days||{}).length || !data.updated) throw Error('data');
    const changed=!plan || plan.updated!==data.updated;
    if(changed){
      const was=!!plan;
      if(was && Date.parse(data.updated)<Date.parse(plan.updated)) throw Error('stale');
      setData(data);
      if(was) toast('日程已更新');
      try{localStorage.setItem('study-plan:cached',JSON.stringify({days:data.days,updated:data.updated,events:data.events}))}catch{}
    }else if(manual) toast('已检查，日程是最新的');
    stale=false;
  } catch(err){
    stale=true;
    if(!plan){
      try{
        const cached=JSON.parse(localStorage.getItem('study-plan:cached'));
        if(cached?.events?.length) setData(cached);
      }catch{}
    }
    if(!plan) $('main').innerHTML='<section class="hero waiting"><h1>暂时无法读取日程</h1><button data-retry class="primary">重新加载</button></section>';
    if(manual && plan) toast('网络未连接，显示上次读取的安排');
  }finally{
    clearTimeout(timer);
    $('sync').textContent=stale?(plan?'上次版本':'未连接'):'日程已同步';
    $('refresh').classList.toggle('offline',stale);
    $('refresh').classList.remove('busy');
    fetching=false;
    if(plan) footer();
  }
}
function footer(){
  $('footer').innerHTML='<span>北京时间 · '+(stale?'上次读取的版本':'日程更新于')+' '+esc(plan.updated.slice(0,16).replace('T',' '))+'</span><span>勾选'+(persistent?'保存在当前浏览器':'仅保留到本次关闭')+'，不会改动学习记录</span>';
}
function nav(){
  $('nav').innerHTML=Object.entries(tabs).map(([id,name])=>'<button data-tab="'+id+'" aria-pressed="'+(mode===id)+'">'+icon(id)+name+'</button>').join('');
}
function hero(){
  const es=esFor(day), same=day===today;
  const active=es.find(isNow);
  const upcoming=plan.events.find(e=>isCore(e) && !done(e) && isNext(e));
  const primary=active && (isCore(active)||active.kind==='笔记') && !done(active) ? active : null;
  let line='';
  if(!same) line=esc(plan.days[day]);
  else if(primary) line='<b>进行中</b> '+esc(short(primary.subject))+' · '+esc(primary.title);
  else if(upcoming) line='<b>下一项</b> '+(upcoming.date===today?'':dateText(upcoming.date)+' ')+upcoming.start+'　'+esc(short(upcoming.subject))+' · '+esc(upcoming.title);
  else line='今天的学习时段已结束';
  const stats=icon('clock')+'自习 '+lengthText(total(es))+'<i></i>'+icon('review')+'笔记 '+lengthText(total(es,'笔记'));
  return '<section class="hero"><div class="eyebrow">'+(same?'<span class="live"></span>今天　'+time:day.slice(0,4)+' 年')+'</div><h1>'+dateText(day)+' <span>星期'+week(day)+'</span></h1><div class="metrics">'+stats+'</div>'+
    (same && (primary||upcoming)?'<button class="lead" data-jump="'+(primary||upcoming).i+'"><span>'+line+'</span>'+icon('arrow')+'</button>':'<p class="lead">'+line+'</p>')+'</section>';
}
function strip(){
  const idx=dates.indexOf(day),start=Math.max(0,Math.min(idx-3,dates.length-7));
  const btn=(side,delta)=>'<button class="square" aria-label="'+(delta<0?'前一天':'后一天')+'" data-date="'+dates[idx+delta]+'" '+(!dates[idx+delta]?'disabled':'')+'>'+icon(side)+'</button>';
  const mid=dates.slice(start,start+7).map(d=>'<button class="date '+(exams.some(e=>e.date===d)?'hasexam':'')+'" data-date="'+d+'" aria-label="'+dateText(d)+' 星期'+week(d)+'" aria-pressed="'+(d===day)+'"><span>'+(d===today?'今天':'周'+week(d))+'</span><strong>'+(d.endsWith('-01')?'1月1':+d.slice(-2))+'</strong></button>').join('');
  return '<div class="strip">'+btn('left',-1)+mid+btn('right',1)+'</div>';
}
function ring(count,n) {
  const p=ratio(count,n);
  return '<div class="ring" style="--p:'+p+'%"><span>'+count+'<small> / '+n+'</small></span></div>';
}
function progress(){
  const es=esFor(day).filter(isStudy);
  const subjects=[...new Set(es.map(e=>e.subject))];
  const count=es.filter(done).length;
  return '<section class="card progress"><h2>'+icon('chart')+(day===today?'今日进度':'自习进度')+'</h2>'+
    (es.length?'<div class="progressMain">'+ring(count,es.length)+'<div><b>已完成 '+lengthText(total(es.filter(done)))+'</b><small>计划自习 '+lengthText(total(es))+'</small></div></div>':'<p>今天没有自习安排</p>')+
    subjects.map(s=>{const entries=es.filter(e=>e.subject===s);return '<div class="subject '+color(entries[0])+'"><i></i>'+esc(short(s))+'<div class="bar"><div style="width:'+ratio(total(entries.filter(done)),total(entries))+'%"></div></div><span>'+lengthText(total(entries))+'</span></div>'}).join('')+'</section>';
}
function examList(compact){
  const pending=exams.filter(e=>isNow(e)||isNext(e));
  const next=compact?pending.slice(0,3):exams;
  return '<section class="card exams"><div class="sectionHead"><h2>'+icon('exams')+(compact?'近期考试':'考试安排')+'</h2>'+(compact?'<button class="link" data-tab="exams">全部'+icon('right')+'</button>':'<span>共 '+exams.length+' 场</span>')+'</div>'+
    next.map(e=>{
      const gap=dateDiff(e.date,today), status=isNow(e)?'正在考试':!isNext(e)?'已结束':gap===0?'今天':gap===1?'明天':gap+' 天后';
      const leave=esFor(e.date).find(o=>o.kind==='出发'&&o.subject===e.subject);
      return '<button data-jump="'+e.i+'" class="exam"><span class="stamp">'+e.date.slice(5).replace('-','/')+'<small>周'+week(e.date)+'</small></span><span class="examName"><b>'+esc(compact?short(e.subject):e.title.replace(/期末考试$/,''))+'</b><small>'+range(e)+'</small>'+(compact?'':'<small>'+esc(e.place)+(leave?'　'+leave.start+' 出发':'')+'</small>')+'</span><span class="gap">'+status+'</span>'+icon('right')+'</button>'
    }).join('')+(!next.length?'<p>本轮考试已结束</p>':'')+'</section>';
}
function entry(e) {
  const study=isStudy(e), note=e.kind==='笔记', main=isCore(e), current=isNow(e);
  const show=opened.has(key(e)) || allOpen;
  const tag=main||note?'<span class="tag">'+esc(short(e.subject))+'</span>':icon(e.kind==='休息'?'mug':'clock');
  let title=e.title;
  if(e.kind==='考试') title='期末考试';
  const place=e.place?'<span class="place">'+icon('pin')+esc(e.place)+'</span>':'';
  return '<li id="event'+e.i+'" class="entry '+color(e)+(main?' core':'')+(note?' note':'')+(current?' current':'')+(done(e)?' checked':'')+'">'+
    '<div class="time"><b>'+e.start+'</b><small>'+e.end+'</small></div><div class="track"><i></i></div><div class="item">'+
    '<button class="eventBtn" data-event="'+e.i+'" aria-expanded="'+show+'"><div class="itemTitle">'+tag+'<strong>'+esc(title)+'</strong>'+icon('down')+'</div>'+
    (main||current?'<div class="itemMeta">'+(current?'<em>进行中</em>':'')+dur(e)+' 分钟'+place+'</div>':'')+'</button>'+
    (study?'<button class="check" aria-label="完成 '+esc(e.title)+'" aria-pressed="'+done(e)+'" data-check="'+e.i+'">'+icon('ok')+'</button>':'')+
    '<div class="detail" '+(show?'':'hidden')+'>'+esc(e.detail)+(!main&&!current?place:'')+'</div></div></li>';
}
function schedule(){
  const list=esFor(day).filter(e=>!only||isStudy(e)||e.kind==='笔记');
  return hero()+strip()+'<div class="layout"><section class="card agenda"><div class="sectionHead"><h2>'+(day===today?'今日日程':'当日日程')+'</h2><div class="switch"><button data-only="0" aria-pressed="'+!only+'">全部</button><button data-only="1" aria-pressed="'+only+'">自习与笔记</button></div></div>'+
    '<ol>'+list.map(entry).join('')+'</ol>'+(list.length?'':'<p>当天没有自习和笔记安排。</p>')+
    '<div class="bottom"><button class="link" data-details>'+(allOpen?'收起详情':'展开全部详情')+'</button><button class="link" data-tab="review">复盘这一天'+icon('arrow')+'</button></div></section>'+
    '<aside>'+progress()+examList(true)+'</aside></div>';
}
function overview(){
  const durations=dates.map(d=>total(esFor(d))),max=Math.max(...durations,1);
  return '<h1 class="pageTitle">全程总览</h1><p class="sub">'+dates.length+' 天　自习 '+lengthText(total(plan.events))+'　笔记 '+lengthText(total(plan.events,'笔记'))+'</p>'+
    '<div class="card calendar">'+dates.map((d,i)=>{
      const es=esFor(d),ex=es.filter(e=>e.kind==='考试');
      return '<button class="overview '+(d===today?'today':'')+'" data-date="'+d+'"><span>'+dateText(d)+'<small>周'+week(d)+'</small></span><span>'+esc(plan.days[d])+(ex.length?'<em>考试</em>':'')+'</span><div class="bar"><div style="width:'+ratio(durations[i],max)+'%"></div></div><span>'+lengthText(durations[i])+'</span>'+icon('right')+'</button>';
    }).join('')+'</div>';
}
const draft=new Map();
function review(){
  const es=esFor(day).filter(isStudy);
  return '<h1 class="pageTitle">每日复盘</h1>'+strip()+'<section class="card review"><h2>'+dateText(day)+' · 已勾选 '+es.filter(done).length+' / '+es.length+' 段自习</h2>'+
    '<p>补充真实进度，复制后发到计划会话调整后续安排。</p><div class="reviewList">'+es.map(e=>'<div>'+icon(done(e)?'ok':'clock')+e.start+'　'+esc(short(e.subject)+' · '+e.title)+'</div>').join('')+'</div>'+
    '<label for="notes">我的补充</label><textarea rows="5" id="notes" placeholder="学到哪一步、卡住的题、实际用时或临时安排…">'+esc(draft.get(day))+'</textarea><button class="primary" data-copy>'+icon('copy')+'复制复盘内容</button><p>补充文字只留在本页，刷新或关闭后清空。</p><textarea aria-label="可复制的复盘" hidden readonly id="fallback"></textarea></section>';
}
async function copyReview(){
  const txt='今日复盘（'+day+'）\n请核对各科实际记录，按进度调整后续日程并更新在线课表。勾选只作参考。\n'+esFor(day).filter(isStudy).map(e=>(done(e)?'已勾选':'未勾选')+' '+e.start+' '+e.subject+' '+e.title).join('\n')+'\n我的补充　'+$('notes').value;
  try{await navigator.clipboard.writeText(txt);toast('已复制，可粘贴到计划会话')}
  catch{const box=$('fallback');box.hidden=false;box.value=txt;box.select();toast('请复制已选中的内容')}
}
function render(){
  nav();
  $('main').innerHTML=mode==='day'?schedule():mode==='all'?overview():mode==='exams'?'<h1 class="pageTitle">期末考试</h1><p class="sub">北京时间 · 点击查看考试当天安排</p>'+examList(false):review();
  footer();
}
function changeMode(next){
  mode=next;render();window.scrollTo(0,0);
}
document.addEventListener('input',e=>{if(e.target.id==='notes')draft.set(day,e.target.value)});
document.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b || b.disabled) return;
  const a=b.dataset;
  if(b.id==='refresh'||'retry' in a) return refresh(true);
  if(a.tab){
    if(a.tab==='day') {day=closest(today);only=false}
    return changeMode(a.tab);
  }
  if(a.date){
    day=a.date;
    if(mode==='all'){only=false;return changeMode('day')}
    render();return;
  }
  if('jump' in a){
    const item=plan.events[Number(a.jump)];day=item.date;only=false;mode='day';
    opened.add(key(item));render();
    const node=$('event'+item.i);
    node.querySelector('.eventBtn').focus({preventScroll:true});
    node.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});return;
  }
  if('check' in a){
    const item=plan.events[Number(a.check)],k=key(item),v=!done(item);
    if(v)doneSet.add(k);else doneSet.delete(k);
    try{if(v)localStorage.setItem(k,'1');else localStorage.removeItem(k)}catch{persistent=false}
    render();document.querySelector('[data-check="'+item.i+'"]').focus({preventScroll:true});return;
  }
  if('event' in a){
    const item=plan.events[Number(a.event)],v=b.getAttribute('aria-expanded')!=='true';
    if(allOpen){allOpen=false;esFor(day).forEach(o=>opened.add(key(o)));document.querySelector('[data-details]').textContent='展开全部详情'}
    if(v)opened.add(key(item));else opened.delete(key(item));
    b.setAttribute('aria-expanded',String(v));b.parentNode.querySelector('.detail').hidden=!v;return;
  }
  if('details' in a){allOpen=!allOpen;opened.clear();return render()}
  if('only' in a){only=a.only==='1';return render()}
  if('copy' in a)copyReview();
});
function tick(){
  if(!plan) return;
  const last=today+time;
  updateClock();
  if(last!==today+time && mode!=='review'){
    const b=document.activeElement, selector=b?.hasAttribute('data-event')?'[data-event="'+b.dataset.event+'"]':null;
    render();
    if(selector)document.querySelector(selector)?.focus({preventScroll:true});
  }
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden){tick();refresh()}});
window.addEventListener('online',()=>refresh());
window.addEventListener('pageshow',e=>{if(e.persisted){tick();refresh()}});
window.addEventListener('storage',e=>{if(plan && (!e.key || e.key.startsWith('study-plan:v1:'))){readChecks();render()}});
setInterval(()=>{if(!document.hidden)tick()},10000);
setInterval(()=>{if(!document.hidden)refresh()},60000);
refresh();

