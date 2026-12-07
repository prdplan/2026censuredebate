import {liveOrigin} from './config.js';
const $ = id => document.getElementById(id);
const dates = ['7', '8', '9', '10', '11'];
const data = new Map();
let selected = 'all', busy = false;
const node = (tag, text, cls) => {const n=document.createElement(tag); if(text)n.textContent=text; if(cls)n.className=cls; return n;};
function norm(text){return String(text).normalize('NFKC').toLowerCase().replace(/[๐-๙]/g,c=>String(c.charCodeAt(0)-3664)).replace(/(\d)[.:](?=\d)/g,'$1:').replace(/\u200b/g,'');}
for(const day of ['all',...dates]){
  const b=node('button',day==='all'?'ทุกวัน':day+' ธ.ค.');b.dataset.day=day;
  b.onclick=()=>{selected=day;render();};$('days').append(b);
}
function card(row){
  const el=node('article'), who=node('div','','who'), info=node('div');
  const fallback=node('span',Array.from(row.name||'—')[0],'face');
  if(row.image){const img=node('img','','face'); img.alt='ภาพประกอบจากต้นฉบับ';img.loading='lazy';img.referrerPolicy='no-referrer';img.onerror=()=>img.replaceWith(fallback);img.src=row.image;who.append(img);}
  else who.append(fallback);
  info.append(node('b',row.name||'รอระบุชื่อ'),node('span',row.party||'รอระบุพรรค','party'));who.append(info);
  const detail=node('div');detail.append(node('span',row.time||'รอระบุเวลา','meta'),node('p',row.topic||'รอบันทึกประเด็น','topic'));el.append(who,detail);return el;
}
function render(){
  const terms=norm($('query').value).trim().split(/\s+/).filter(Boolean), result=$('result');result.replaceChildren();
  for(const b of $('days').children)b.setAttribute('aria-pressed',String(b.dataset.day===selected));
  let count=0;
  for(const day of dates.filter(d=>selected==='all'||selected===d)){
    const s=data.get(day);const rows=(s?.rows||[]).filter(r=>{const t=norm([day+' ธันวาคม 2569',day+' ธ.ค. 69',r.name,r.party,r.time,r.topic].join(' '));return terms.every(w=>t.includes(w));});
    if(terms.length&&!rows.length&&s&&!s.error)continue;
    const h=node('div','','group');h.append(node('h3',day+' ธันวาคม 2569'));result.append(h);
    if(s?.error)result.append(node('p',s.error,'empty'));
    if(rows.length){count+=rows.length;for(const r of rows)result.append(card(r));}
    else if(!s?.error)result.append(node('div',s?'ยังไม่มีรายการอภิปราย':'กำลังอ่านข้อมูล…','empty'));
  }
  if(!result.children.length)result.append(node('p','ไม่พบรายการที่ตรงกับคำค้น','empty'));
  $('heading').textContent='รายการอภิปราย · '+count;
}
async function readDay(day){
  const base=liveOrigin.replace(/\/$/,'');
  try{
    const url=base?base+'/api/'+day:new URL('./api/'+day,location.href);
    const res=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(12000)});if(!res.ok)throw Error();
    const value=await res.json();if(!Array.isArray(value.rows))throw Error();
    try {   const saved = await fetch('./data/' + day + '.json', {     cache: 'no-store',     signal: AbortSignal.timeout(3000)   });    if (saved.ok) {     const snapshot = await saved.json();     const key = r => JSON.stringify(       [r.name, r.party, r.time].map(v => norm(v || '').trim())     );      const photos = new Map();     for (const r of snapshot.rows) {       const id = key(r);       photos.set(id, photos.has(id) ? null : r.image);     }      for (const r of value.rows) {       const path = photos.get(key(r));       if (r.name && path && /^data\/\d+-\d+\.webp$/.test(path)) {         r.image = path + '?v=' + encodeURIComponent(snapshot.updated);       }     }   } } catch {   // ถ้าสำเนายังไม่พร้อม ให้แสดงข้อมูลสดต่อ }  data.set(day,{...value,mode:'สด'});return;
  }catch{}
  try{
    const res=await fetch('./data/'+day+'.json',{cache:'no-store'});if(!res.ok)throw Error();
    const v=await res.json();if(!Array.isArray(v.rows))throw Error();
    data.set(day,{...v,mode:'สำเนา',error:base?'เชื่อมต่อสดไม่ได้ กำลังแสดงสำเนาล่าสุด':null});
  }catch{const old=data.get(day);data.set(day,{...old,error:old?.rows?'อัปเดตไม่ได้ กำลังแสดงข้อมูลรอบก่อน':'ยังอ่านเอกสารไม่ได้ กรุณาลองอัปเดตอีกครั้ง'});}
}
async function refresh(){
  if(busy)return;busy=true;$('reload').disabled=true;
  try{await Promise.all(dates.map(async d=>{await readDay(d);render();}));
    const states=[...data.values()], good=states.filter(s=>s.updated);
    const last=good.length?new Date(Math.min(...good.map(s=>Date.parse(s.updated)))).toLocaleString('th-TH',{timeZone:'Asia/Bangkok',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'';
    $('status').textContent=(good.length?'ข้อมูล ณ '+last+' น.':'ยังไม่มีข้อมูล')+' · '+(states.every(s=>s.mode==='สด'&&!s.error)?'ตรวจทุก 30 วินาที':states.some(s=>s.error)?'บางเอกสารยังอัปเดตไม่ได้':'สำเนาจาก Google Docs');
  }finally{busy=false;$('reload').disabled=false;}
}
$('query').addEventListener('input',render);$('reload').onclick=refresh;render();refresh();setInterval(()=>{if(!document.hidden)refresh();},30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
