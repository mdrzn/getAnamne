importScripts("db.js","parsers.js","search.js");
const docs=new Map();
let model,refresh;
async function rebuild() {
  const rows=await AnamneDB.summaries();
  const ids=new Set(rows.map(c=>c.id));
  for (const id of docs.keys()) if (!ids.has(id)) docs.delete(id);
  const changed=rows.filter(c=>!c.exportVersion || docs.get(c.id)?.version!==c.exportVersion);
  for (let i=0;i<changed.length;i+=100) {
    const batch=changed.slice(i,i+100);
    const db=await AnamneDB.openDB();
    const store=db.transaction("conversations").objectStore("conversations");
    await Promise.all(batch.map(row=>new Promise((resolve,reject)=>{
      const req=store.get(row.id);
      req.onsuccess=()=>{ if (req.result) docs.set(row.id,Query.index(req.result)); resolve(); };
      req.onerror=()=>reject(req.error);
    })));
  }
}
// Optional local word vectors in text format (fastText .vec or GloVe).
async function readModel(file) {
  const words=new Map();
  let stream=file.stream(), tail="", dim=0;
  if (file.name.endsWith(".gz")) stream=stream.pipeThrough(new DecompressionStream("gzip"));
  const reader=stream.pipeThrough(new TextDecoderStream()).getReader();
  while (true) {
    const {value:chunk,done}=await reader.read(); if(done) break;
    const lines=(tail+chunk).split("\n"); tail=lines.pop();
    for (const line of lines) {
      const [word,...values]=line.trim().split(/\s+/);
      if (values.length<2 || values.length>1024 || !word) continue;
      const coords=Float32Array.from(values,Number);
      if (!coords.every(Number.isFinite)) continue;
      dim ||= coords.length;
      if (coords.length===dim) words.set(word.toLowerCase(),coords);
      if (words.size>=50000) break;
    }
    if (words.size>=50000) break;
  }
  if (tail.trim() && words.size<50000) {
    const [word,...values]=tail.trim().split(/\s+/);
    if (values.length===dim && dim && values.every(x=>Number.isFinite(Number(x)))) words.set(word.toLowerCase(),Float32Array.from(values,Number));
  }
  await reader.cancel();
  if (!words.size) throw Error("Choose a text word-vector model (.vec or .txt)");
  return {words,dim};
}
function embedding(text) {
  const vec=new Float32Array(model.dim);
  for (const word of new Set(text.match(/[\p{L}\d]+/gu))) {
    const v=model.words.get(word);
    if (v) for (let i=0;i<v.length;i++) vec[i]+=v[i];
  }
  const norm=Math.hypot(...vec)||1;
  return vec.map(x=>x/norm);
}
onmessage=async ({data:{query,seq,reset,semantic}})=>{
  try {
    if (!refresh || reset) refresh=(refresh||Promise.resolve()).then(rebuild);
    await refresh;
    const q=Query.parse(query);
    const rows=[...docs.values()];
    let hits;
    if (semantic && q.terms.length) {
      if (!model) {
        const file=await AnamneDB.kvGet("wordModel");
        if (!file) throw Error("Choose a local word-vector model in Settings first.");
        model=await readModel(file);
      }
      const v=embedding(q.terms.join(" "));
      hits=rows.filter(c=>Query.match(c,{...q,terms:[]})).map(c=>{
        c.vector ||= embedding(c.all);
        return [c.id,c.vector.reduce((sum,x,i)=>sum+x*v[i],0)];
      }).filter(([,score])=>score>0).sort((a,b)=>b[1]-a[1]).map(([id])=>id);
    } else hits=rows.filter(c=>Query.match(c,q)).map(c=>c.id);
    postMessage({seq,hits});
  } catch(e) { postMessage({seq,error:e.message}); }
};
