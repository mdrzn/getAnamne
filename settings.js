"use strict";
const $=id=>document.getElementById(id);
const say=text=>$("status").textContent=text;
const sites=["chatgpt","claude","gemini","perplexity","grok","deepseek"];
const mb=n=>(n/1048576).toFixed(1)+" MiB";
const storage=chrome.storage.local;
function action(id,fn,event="onclick") {
  $(id)[event]=async ()=>{
    $(id).disabled=true;
    say("");
    try { await fn(); }
    catch(e) { say(e.name==="AbortError"?"Cancelled":e.message); }
    finally { $(id).disabled=false; }
  };
}
async function refresh() {
  const values=await storage.get(null);
  const {settings={},layout,excluded=[],lastBackup,lastSync}=values;
  const config=layout ? JSON.parse(layout) : {};
  $("sites").replaceChildren();
  for (const site of sites) {
    const row=document.createElement("label"), box=document.createElement("input"), stamp=document.createElement("small");
    box.type="checkbox"; box.checked=!settings.disabled?.includes(site); box.value=site;
    box.onchange=saveSettings;
    const s=values["status_"+site];
    stamp.textContent=s ? (s.ok?"Saved ":"Failed ")+new Date(s.at).toLocaleString() : "No recent attempts";
    row.append(box,CAMParsers.assistantName(site),stamp); $("sites").append(row);
  }
  $("images").checked=settings.images!==false;
  $("temporary").checked=settings.temporary!==false;
  $("auto").checked=!!settings.auto;
  $("days").value=settings.days||0;
  $("resetExcluded").hidden=!excluded.length;
  $("path").value=config.path||"{{platform}}";
  $("fields").value=config.fields||"";
  $("template").value=config.template||"{{frontmatter}}\n{{body}}";
  const h=await Obsidian.getVaultHandle();
  $("pick").textContent=h ? "Change folder · "+h.name : "Connect folder";
  $("disconnect").hidden=$("resync").hidden=!h;
  $("syncState").textContent=lastSync||"";
  const dir=await AnamneDB.kvGet("backup_dir");
  $("stop").hidden=!dir;
  $("scheduled").textContent=dir ? "Daily copies in "+dir.name+". "+(lastBackup||"Keep Chrome running. Old backups are kept.") : "";
  const model=await AnamneDB.kvGet("wordModel");
  $("modelState").textContent=model ? model.name+" · "+mb(model.size) : "";
  $("removeModel").hidden=!model;
  const {usage}=await navigator.storage.estimate();
  $("usage").textContent=(await AnamneDB.countConversations())+" conversations · "+(await AnamneDB.getAllAssetIds()).length+" images · "+mb(usage)+" used";
}
async function saveSettings() {
  const settings={images:$("images").checked,temporary:$("temporary").checked,auto:$("auto").checked,
    days:Number($("days").value),disabled:[...document.querySelectorAll("#sites input:not(:checked)")].map(el=>el.value)};
  await storage.set({settings}); say("Settings saved");
}
for (const id of ["images","temporary","auto","days"]) action(id,async ()=>{
  if (id==="days" && Number($("days").value) && !confirm("Permanently remove older conversations at the next cleanup, including saved messages?")) return refresh();
  await saveSettings();
},"onchange");
action("resetExcluded",async ()=>{await storage.remove("excluded"); await refresh();});
action("choose",()=>{ $("file").value=""; $("file").click(); });
action("file",async ()=>{
  const file=$("file").files[0];
  if (!file) return;
  say("Checking archive…");
  const data=await Transfer.inspect(file);
  const local=new Set((await AnamneDB.summaries()).map(c=>c.id));
  const count=data.conversations.filter(c=>!local.has(c.id)).length;
  const message=[count+" new conversations",data.conversations.length-count+" already saved",
    data.prompts.length+" prompts in file",data.assets.length+" images in file",
    (data.skipped||0)+" skipped records", (data.missing||0)+" missing images"].join("\n");
  if (!confirm(message+"\n\nMerge into this archive?")) return say("Cancelled");
  const restore=data.prefs && confirm("Also restore preferences and saved searches? Automatic deletion and sync will stay off.");
  const n=await AnamneDB.mergeArchive(data);
  if (restore) {
    const {settings={},queries=[],layout="",excluded=[]}=data.prefs;
    await storage.set({settings:{...settings,days:0,auto:false},queries,layout,excluded});
    if (["dark","light"].includes(data.theme)) localStorage.setItem("anamne-theme",data.theme);
  }
  if (data.prompts.length) await AnamneDB.kvSet("prompts_seeded",true);
  chrome.runtime.sendMessage({action:"refreshBadge"}).catch(()=>{});
  await refresh(); say("Imported "+n+" conversations. Reopen any archive tabs.");
},"onchange");
action("backup",async ()=>{
  const abort=new AbortController();
  $("cancel").hidden=false; $("cancel").onclick=()=>abort.abort();
  try {
    say("Preparing backup…");
    await Transfer.save(true,null,(i,n)=>say("Saving image "+i+" of "+n),abort.signal);
    say("Backup created");
  } finally { $("cancel").hidden=true; }
});
action("schedule",async ()=>{
  const dir=await showDirectoryPicker({mode:"readwrite"});
  if (!confirm("Save a readable copy here daily? Old backups are kept until you remove them.")) return;
  await AnamneDB.kvSet("backup_dir",dir);
  await storage.remove("lastBackup"); await refresh();
});
action("stop",async ()=>{await AnamneDB.kvDel("backup_dir"); await refresh();});
action("pick",async ()=>{await Obsidian.pickVaultFolder(); await refresh();});
action("disconnect",async ()=>{await Obsidian.forgetVault(); await refresh();});
action("resync",async ()=>{
  say("Syncing…");
  const r=await Obsidian.syncAllNew(await AnamneDB.summaries(),true);
  say("Written "+r.written+" of "+r.total+". "+(r.errors[0]?.message||""));
});
action("layout",async ()=>{
  const template=$("template").value,fields=$("fields").value,path=$("path").value;
  if (!template.includes("{{body}}") || !template.startsWith("{{frontmatter}}") || /^---/m.test(fields) || /(^|\/)\.{1,2}(\/|$)/.test(path))
    throw Error("Start with {{frontmatter}}, include {{body}} and use valid folders and fields.");
  await storage.set({layout:JSON.stringify({template,fields,path})}); say("Layout saved. Sync to update notes.");
});
action("chooseModel",()=>$("model").click());
action("model",async ()=>{
  if (!$("model").files.length) return;
  await AnamneDB.kvSet("wordModel",$("model").files[0]); await refresh(); say("Reopen the archive to use this model.");
},"onchange");
action("removeModel",async ()=>{await AnamneDB.kvDel("wordModel"); await refresh(); say("Reopen the archive to unload the model.");});
action("clean",async ()=>{const n=await AnamneDB.pruneAssets(); await refresh(); say(n+" unused images removed");});
action("clear",async ()=>{
  if (prompt("Type DELETE to remove every conversation, saved message and captured image from this browser. Backups and Obsidian files are kept.")!=="DELETE") return;
  await AnamneDB.clearConversations(); await AnamneDB.pruneAssets();
  chrome.runtime.sendMessage({action:"refreshBadge"}).catch(()=>{});
  await refresh(); say("Conversations removed");
});
refresh().catch(e=>say(e.message));
