// File-only imports. No entry names are used as filesystem paths on restore.
(function(root) {
  "use strict";
  const enc = new TextEncoder();
  const decode = bytes => JSON.parse(new TextDecoder().decode(bytes));
  const types = ["chatgpt","claude","perplexity","gemini","grok","deepseek"];
  const valid = value => typeof value==="string" && value.length>0 && value.length<4096 &&
    !/[\u0000-\u001f]/.test(value) && !Object.hasOwn(Object.prototype,value);
  function check(ok) { if (!ok) throw Error("Invalid or incomplete import. No changes made."); }
  function validate(data) {
    if (data.prefs) {
      const {settings={},queries=[],layout="",excluded=[]}=data.prefs;
      check(settings && typeof settings==="object" && Array.isArray(settings.disabled||[]) &&
        (settings.disabled||[]).every(x=>types.includes(x)));
      check(Array.isArray(queries) && queries.every(x=>typeof x==="string") && Array.isArray(excluded) && excluded.every(valid));
      check(typeof layout==="string");
      if (layout) {
        const conf=JSON.parse(layout);
        check(typeof conf.path==="string" && typeof conf.fields==="string" && typeof conf.template==="string" &&
          conf.template.startsWith("{{frontmatter}}") && conf.template.includes("{{body}}"));
      }
    }
    for (const list of [data.conversations,data.folders,data.assets,data.prompts]) {
      check(Array.isArray(list) && list.every(x=>x && valid(x.id)));
      check(new Set(list.map(x=>x.id)).size===list.length);
    }
    const strings = x => Array.isArray(x) && x.every(y=>typeof y==="string");
    for (const c of data.conversations) {
      check(types.includes(c.platform) && typeof c.title==="string" && Number.isFinite(c.capturedAt));
      check(Array.isArray(c.messages) && c.messages.every(m=>m && typeof m.text==="string" &&
        ["assistant","user"].includes(m.role) && strings(m.images||[])));
      check(strings(c.tags||[]) && strings(c.related||[]) && Array.isArray(c.images||[]) &&
        (c.images||[]).every(a=>valid(a.fileId) && (!a.filename || typeof a.filename==="string")));
      check(!c.saved || Object.values(c.saved).every(v=>v && typeof v.text==="string"));
    }
    for (const p of data.prompts) check(typeof p.title==="string" && typeof p.body==="string" && strings(p.tags||[]));
    const tree = new Map(data.folders.map(f=>[f.id,f.parentId]));
    for (const f of data.folders) {
      check(typeof f.name==="string");
      const seen = new Set();
      for (let id=f.id;id;id=tree.get(id)) {
        check(!seen.has(id) && tree.has(id)); seen.add(id);
      }
    }
    return data;
  }
  function branches(item) {
    const map = item.mapping;
    const parents = new Set(Object.values(map).map(n=>n.parent));
    const leaves = Object.keys(map).filter(k=>!parents.has(k));
    if (leaves.length<=1) return [item];
    // Put the current branch first so that subsequent live saves use its real ID.
    leaves.sort((a,b)=>Number(b===item.current_node)-Number(a===item.current_node));
    return leaves.map((leaf,i)=>{
      const mapping = Object.create(null);
      for (let key=leaf; key && Object.hasOwn(map,key); key=map[key].parent) {
        check(!mapping[key]); mapping[key]=map[key];
      }
      return {...item,mapping,conversation_id:i ? "chatgpt-branch-"+item.conversation_id+"-"+leaf : item.conversation_id,
        title:(item.title||"Untitled")+(i?" (branch "+(i+1)+")":"")};
    });
  }
  function parseHistory(list) {
    check(Array.isArray(list));
    const conversations = [], ids = new Set();
    let skipped=0;
    for (const item of list) {
      const gpt = !!item.mapping;
      const id = gpt ? item.conversation_id || item.id : item.uuid;
      if (!valid(id) || (!gpt && !item.chat_messages)) { skipped++; continue; }
      const variants = gpt ? branches({...item,conversation_id:id}) : [item];
      for (const variant of variants) {
        const c = (gpt ? CAMParsers.parseChatGPT : CAMParsers.parseClaude)(JSON.stringify(variant),"");
        if (!c || ids.has(c.id)) { skipped++; continue; }
        ids.add(c.id);
        const t = item.update_time || item.updated_at || item.create_time || item.created_at || c.messages[0]?.time;
        c.capturedAt = (typeof t==="number" ? t*(t<1e12 ? 1000 : 1) : Date.parse(t)) || Date.now();
        c.firstCapturedAt=Date.now(); c.tags=[]; c.images=[]; c.folderId=null;
        conversations.push(c);
      }
    }
    if (!conversations.length) throw Error("No readable ChatGPT or Claude conversations found.");
    return validate({conversations,skipped,assets:[],folders:[],prompts:[]});
  }
  async function inspect(file) {
    if (/\.json$/i.test(file.name)) {
      const data=parseHistory(JSON.parse(await file.text()));
      data.missing=data.conversations.reduce((n,c)=>n+c.messages.flatMap(m=>m.images||[]).length,0);
      return data;
    }
    const files = await AnamneZip.reader(file);
    if (files.has("anamne.json")) {
      const data = decode(await files.get("anamne.json")());
      check(data.format==="anamne" && data.version===1);
      validate(data);
      for (let i=0;i<data.assets.length;i++) {
        const a=data.assets[i], get=files.get("assets/"+i);
        check(get && /^image\/(png|jpeg|jpg|gif|webp|avif|bmp)$/i.test(a.mime));
        a.bytes=new Blob([await get()],{type:a.mime});
      }
      return data;
    }
    const rows=[];
    for (const [name,get] of files) {
      if (/(^|\/)conversations(?:[-_]\d+)?\.json$/i.test(name)) {
        const list=decode(await get());
        check(Array.isArray(list));
        for (const c of list) rows.push(c);
      }
    }
    const data=parseHistory(rows);
    const images = new Map();
    for (const path of files.keys()) {
      const name=path.split("/").pop(), match=name.match(/^(file[-_][a-z0-9_]+).*?\.(png|jpe?g|gif|webp|avif)$/i);
      if (match) images.set(match[1],{path,filename:name,mime:"image/"+match[2].toLowerCase().replace(/^jpg$/,"jpeg")});
    }
    const loaded=new Set();
    for (const c of data.conversations) for (const fileId of new Set(c.messages.flatMap(m=>m.images||[]))) {
      const im=images.get(fileId);
      if (!im) { data.missing=(data.missing||0)+1; continue; }
      const {path,...meta}=im;
      c.images.push({...meta,fileId});
      if (loaded.has(fileId)) continue;
      const bytes=new Blob([await files.get(path)()],{type:im.mime});
      data.assets.push({...meta,id:fileId,bytes,size:bytes.size}); loaded.add(fileId);
    }
    return data;
  }
  async function* entries(backup,report) {
    if (backup) {
      const data=await AnamneDB.snapshot();
      const referenced=new Set(data.conversations.flatMap(c=>(c.images||[]).map(a=>a.fileId)));
      data.assets=data.assets.filter(a=>referenced.has(a.id));
      for (const a of data.assets) referenced.delete(a.id);
      if (referenced.size) throw Error("Backup incomplete. Missing images: "+referenced.size+". Reopen the original chats to retry.");
      const prefs=await chrome.storage.local.get(["settings","layout","queries","excluded"]);
      const json={...data,format:"anamne",version:1,prefs,theme:root.localStorage?.getItem("anamne-theme") || (await chrome.storage.local.get("theme")).theme,
        assets:data.assets.map(({bytes,...a})=>({...a,mime:bytes.type||a.mime}))};
      const meta=enc.encode(JSON.stringify(json));
      if (meta.length>512*1024*1024) throw Error("Backup metadata exceeds 512 MiB");
      yield {name:"anamne.json",data:meta};
      for (const [i,a] of data.assets.entries()) {
        report.progress(i+1,data.assets.length);
        if (a.bytes.size>512*1024*1024) throw Error("Image exceeds 512 MiB");
        yield {name:"assets/"+i,data:new Uint8Array(await a.bytes.arrayBuffer())};
      }
      return;
    }
    const all=await AnamneDB.summaries();
    for (const [i,row] of all.entries()) {
      report.progress(i+1,all.length);
      const c=await AnamneDB.getConversation(row.id);
      if (!c) continue;
      const base="AI Conversations/";
      yield {name:base+CAMParsers.assistantName(c.platform)+"/"+CAMParsers.vaultFilename(c),data:enc.encode(CAMParsers.toObsidianMarkdown(c))};
      for (const a of CAMParsers.assetVaultPaths(c,c.images||[])) {
        const asset=await AnamneDB.getAsset(a.fileId);
        if (!asset?.bytes) { report.missing++; continue; }
        yield {name:base+a.dir+"/"+a.vaultName,data:new Uint8Array(await asset.bytes.arrayBuffer())};
      }
    }
  }
  async function save(backup,folder,progress=()=>{},signal) {
    const name="anamne-"+(backup?"backup-":"markdown-")+new Date().toISOString().replace(/[:.]/g,"-")+".zip";
    const file=folder ? await folder.getFileHandle(name,{create:true}) :
      window.showSaveFilePicker ? await window.showSaveFilePicker({suggestedName:name}) : null;
    const out=file && await file.createWritable();
    const parts=[], writer=AnamneZip.writer(), report={missing:0,progress};
    const push=async bytes=>{
      signal?.throwIfAborted();
      if (out) await out.write(bytes); else parts.push(bytes);
    };
    try {
      for await (const item of entries(backup,report)) for (const part of writer.add(item)) await push(part);
      await push(new Blob(writer.finish()));
      if (out) await out.close();
      else {
        const link=document.createElement("a");
        link.href=URL.createObjectURL(new Blob(parts,{type:"application/zip"}));
        link.download=name; link.click();
        setTimeout(()=>URL.revokeObjectURL(link.href),60000);
      }
      return report.missing;
    } catch(e) { if(out) await out.abort().catch(()=>{}); throw e; }
  }
  root.Transfer={inspect,save,parseHistory,validate};
})(self);
