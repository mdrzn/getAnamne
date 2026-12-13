// Vault handles stay in IndexedDB. A lock serializes changes across extension pages.
(function (root) {
  "use strict";
  const getVaultHandle = () => AnamneDB.kvGet("vault_dir");
  const supported = () => typeof window.showDirectoryPicker === "function";
  const hasPermission = async h => await h.queryPermission({mode:"readwrite"}) === "granted";
  const ensurePermission = async h => await hasPermission(h) || await h.requestPermission({mode:"readwrite"}) === "granted";
  const lock = fn => navigator.locks.request("anamne-vault",fn);
  const marker = "\n<!-- Anamne: personal notes below -->\n";
  const digest = async text => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text))),v=>v.toString(16).padStart(2,"0")).join("");
  async function pickVaultFolder() {
    const handle = await window.showDirectoryPicker({mode:"readwrite"});
    return lock(async () => {
      const old = await getVaultHandle();
      if (!old || !await old.isSameEntry(handle)) await AnamneDB.kvDel("vaultIndex");
      await AnamneDB.kvSet("vault_dir",handle);
      return handle;
    });
  }
  const forgetVault = () => lock(async () => {
    await AnamneDB.kvDel("vault_dir");
    await AnamneDB.kvDel("vaultIndex");
  });
  async function getSyncIndex() {
    const idx = await AnamneDB.kvGet("vaultIndex") || {};
    const {layout=""} = await chrome.storage.local.get("layout");
    return {records:idx,layout};
  }
  function isSynced(idx,c) {
    const rec = idx.records[c.id];
    return !!rec && !!c.exportVersion && rec.version===c.exportVersion && rec.layout===idx.layout;
  }
  async function directory(base,parts,create=true) {
    for (const name of parts) base = await base.getDirectoryHandle(name,{create});
    return base;
  }
  async function read(dir,name) {
    try { return await (await dir.getFileHandle(name)).getFile(); }
    catch (e) { if (e.name!=="NotFoundError") throw e; return null; }
  }
  async function write(dir,name,data) {
    const file = await dir.getFileHandle(name,{create:true});
    const stream = await file.createWritable();
    try { await stream.write(data); await stream.close(); }
    catch(e) { await stream.abort().catch(()=>{}); throw e; }
  }
  function noteParts(text) {
    const at = text.indexOf(marker);
    return at < 0 ? [text,""] : [text.slice(0,at),text.slice(at+marker.length)];
  }
  const conflict = path => Error("Existing edits preserved. Move or rename the note before retrying: "+path);
  async function writeConversation(handle,c,idx,folders) {
    const settings = idx.layout ? JSON.parse(idx.layout) : {};
    const base = await directory(handle,["AI Conversations"]);
    const prev = idx.records[c.id];
    const date = CAMParsers.isoDate(CAMParsers.earliestTime(c)) || "unknown";
    const tree = [], seen = new Set();
    let folder = folders.get(c.folderId);
    while (folder && !seen.has(folder.id)) {
      tree.unshift(CAMParsers.sanitizeName(folder.name)); seen.add(folder.id);
      folder = folders.get(folder.parentId);
    }
    const values = {title:c.title,year:date.slice(0,4),month:date.slice(5,7),date,
      platform:CAMParsers.assistantName(c.platform),folder:tree.at(-1)||"Unfiled",id:CAMParsers.shortId(c)};
    const parts = (settings.path || "{{platform}}").split("/").filter(Boolean).flatMap(segment =>
      segment==="{{folder}}" && tree.length ? tree : [CAMParsers.sanitizeName(segment.replace(/{{(\w+)}}/g,(_,k)=>values[k]||k))]);
    if (parts.some(x=>/^\.+$/.test(x)) || parts.length>40) throw Error("Invalid vault path");
    const filename = CAMParsers.vaultFilename(c);
    const path = [...parts,filename].join("/");
    const dir = await directory(base,parts);
    let oldDir, oldName, previousText, personal = "";
    if (prev) {
      const segments = prev.path.split("/");
      oldName = segments.pop();
      try {
        oldDir = await directory(base,segments,false);
        const old = await read(oldDir,oldName);
        if (old) {
          previousText = await old.text();
          const [generated,notes] = noteParts(previousText);
          if (await digest(generated)!==prev.hash) throw conflict(prev.path);
          personal = notes;
        }
      } catch(e) { if (e.name!=="NotFoundError") throw e; }
    }
    const original = CAMParsers.toObsidianMarkdown(c);
    const end = original.indexOf("\n---\n",4)+5;
    const generate = (settings.template || "{{frontmatter}}\n{{body}}").replace(/{{(\w+)}}/g,(_,k)=>{
      if (k==="frontmatter") return original.slice(0,end).replace(/\n---\n$/,()=> (settings.fields ? "\n"+settings.fields : "")+"\n---\n");
      if (k==="body") return original.slice(end).trimStart();
      return Object.hasOwn(values,k) ? values[k] : "";
    });
    let text = generate.replaceAll("](<../_attachments/","](<"+"../".repeat(parts.length)+"_attachments/");
    if (c.related?.length) {
      const links = [];
      for (const id of c.related) {
        const other = await AnamneDB.getConversation(id);
        if (other) links.push("[["+CAMParsers.vaultFilename(other).slice(0,-3)+"]]");
      }
      if (links.length) text+="\n## Related\n\n"+links.join("\n")+"\n";
    }
    if (text.includes(marker)) throw Error("Reserved personal notes marker in conversation");
    const current = await read(dir,filename);
    const before = current ? await current.text() : null;
    if (before!==null && before!==text+marker+personal && before!==original &&
        !(prev?.path===path && before===previousText)) throw conflict(path);
    for (const a of CAMParsers.assetVaultPaths(c,c.images||[])) {
      const asset = await AnamneDB.getAsset(a.fileId);
      if (!asset?.bytes) throw Error("Missing attachment: "+a.vaultName);
      await write(await directory(base,a.dir.split("/")),a.vaultName,asset.bytes);
    }
    if (before!==((await (await read(dir,filename))?.text()) ?? null)) throw conflict(path);
    await write(dir,filename,text+marker+personal);
    const rec = {path,version:c.exportVersion,hash:await digest(text),layout:idx.layout};
    idx.records[c.id]=rec;
    await AnamneDB.kvSet("vaultIndex",idx.records);
    if (previousText!==undefined && prev.path!==path && oldDir) {
      const old = await read(oldDir,oldName);
      if (old && await old.text()===previousText && !await (await oldDir.getFileHandle(oldName)).isSameEntry(await dir.getFileHandle(filename))) await oldDir.removeEntry(oldName);
    }
    return {path:"AI Conversations/"+path};
  }
  async function run(items,force,silent) {
    const h = await getVaultHandle();
    if (!h) throw Error("Connect an Obsidian folder first.");
    if (!await (silent ? hasPermission(h) : ensurePermission(h))) throw Error("Grant folder access to sync.");
    return lock(async () => {
      const current = await getVaultHandle();
      if (!current || !await current.isSameEntry(h)) throw Error("Folder changed. Retry sync.");
      const idx = await getSyncIndex();
      const folders = new Map((await AnamneDB.getAllFolders()).map(f=>[f.id,f]));
      const result = {written:0,total:0,errors:[]};
      for (const item of items) {
        if (!force && isSynced(idx,item)) continue;
        const c = await AnamneDB.getConversation(item.id);
        if (!c) continue;
        result.total++;
        try { result.path=(await writeConversation(h,c,idx,folders)).path; result.written++; }
        catch(e) { result.errors.push({id:c.id,message:e.message}); }
      }
      return result;
    });
  }
  async function syncOne(c) {
    const r = await run([c],true,false);
    if (!r.written) throw Error(r.errors[0]?.message || "Conversation removed");
    return r;
  }
  root.Obsidian = {getVaultHandle,supported,hasPermission,ensurePermission,pickVaultFolder,forgetVault,
    getSyncIndex,isSynced,syncOne,syncAllNew:(items,force=false,silent=false)=>run(items,force,silent)};
})(self);
