// SOURCES and FILES are injected by build.py
async function readTable(id){
  const response=await fetch('https://docs.google.com/document/d/'+id+'/mobilebasic',{signal:AbortSignal.timeout(9000)});
  if(!response.ok)throw Error('source');
  let row,cell;const tableRows=[];
  const clear=()=>{cell=null;};
  const parser=new HTMLRewriter().on('table tr',{element(e){row=[];tableRows.push(row);e.onEndTag(()=>{row=null;});}})
    .on('table tr td, table tr th',{element(e){if(!row)return;cell={text:'',image:''};row.push(cell);e.onEndTag(clear);},text(t){if(cell)cell.text+=t.text;}})
    .on('td p, th p, td br',{element(){if(cell)cell.text+='\n';}})
    .on('td img',{element(e){const src=e.getAttribute('src')||'';if(cell&&!cell.image&&/^https:\/\/[\w.-]+\.googleusercontent\.com\//.test(src))cell.image=src;}});
  await parser.transform(response).text();
  const titles=['ผู้อภิปราย','พรรค','เวลา','ประเด็น'];let cols;const rows=[];
  for(const cells of tableRows){
    const values=cells.map(c=>c.text.replace(/\u00a0/g,' ').trim());
    const header=titles.map(t=>values.findIndex(v=>v.replace(/\s/g,'')===t));
    if(header.every(n=>n>=0)){cols=header;continue;}
    if(!cols||!values.some(Boolean)&&!cells.some(c=>c.image))continue;
    const [name,party,time,topic]=cols.map(i=>values[i]||'');
    rows.push({name,party,time,topic,image:cells[cols[0]]?.image||''});
  }
  if(!cols)throw Error('table');
  return {rows,updated:new Date().toISOString()};
}
export default {async fetch(request){
  const path=new URL(request.url).pathname;
  if(path.startsWith('/api/')){
    const day=path.slice(5);if(!Object.hasOwn(SOURCES,day))return new Response('Unknown day',{status:404});
    const headers={'access-control-allow-origin':'*','content-type':'application/json','cache-control':'no-store'};
    try{return new Response(JSON.stringify(await readTable(SOURCES[day])),{headers});}
    catch{return new Response(JSON.stringify({error:'อ่านเอกสารไม่ได้'}),{status:502,headers});}
  }
  const file=FILES[path==='/'?'index.html':path.slice(1)];
  return file?new Response(file[1],{headers:{'content-type':file[0]+'; charset=utf-8'}}):new Response('Not found',{status:404});
}};
