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
  const alarm=await chrome.alarms.get("maintenance");
  $("scheduled").textContent=dir ? "Daily copies in "+dir.name+". "+(lastBackup||"Keep Chrome running. Old backups are kept.")+(alarm?" Next attempt at "+new Date(alarm.scheduledTime).toLocaleString():"") : "";
  const model=await AnamneDB.kvGet("wordModel");
  $("modelState").textContent=model ? model.name+" · "+mb(model.size) : "";
  $("removeModel").hidden=!model;
  if(location.hash!=="#storage")return;
  await showSizes(model?.size||0);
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
  await AnamneDB.kvSet("wordModel",$("model").files[0]); await refresh(); say("Model installed.");
},"onchange");
action("removeModel",async ()=>{await AnamneDB.kvDel("wordModel"); await refresh(); say("Model removed.");});
action("clean",async ()=>{const n=await AnamneDB.pruneAssets(); await refresh(); say(n+" unused images removed");});
action("clear",async ()=>{
  if (prompt("Type DELETE to remove every conversation, saved message and captured image from this browser. Backups and Obsidian files are kept.")!=="DELETE") return;
  await AnamneDB.clearConversations(); await AnamneDB.pruneAssets();
  chrome.runtime.sendMessage({action:"refreshBadge"}).catch(()=>{});
  await refresh(); say("Conversations removed");
});


// "Report a problem": a short, fixed-choice report sent to the developer only when
// the user clicks Send. No conversation content and no request log is included.
const REPORT_URL = "https://getanamne.com/report.php";
const REPORT_SITES = { ChatGPT: "chatgpt", Claude: "claude", Gemini: "gemini", Perplexity: "perplexity", Grok: "grok", DeepSeek: "deepseek", "All sites": null };
const REPORT_PROBLEMS = ["Conversations aren't saved", "Some messages are missing", "Images aren't saved", "Obsidian sync doesn't work", "Something else"];

function browserLabel() {
  const ua = navigator.userAgent;
  const m = ua.match(/(Edg|OPR|Chrome)\/(\d+)/);
  const name = m ? { Edg: "Edge", OPR: "Opera", Chrome: "Chrome" }[m[1]] + " " + m[2] : "Unknown browser";
  const os = /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /CrOS/.test(ua) ? "ChromeOS" : /Linux/.test(ua) ? "Linux" : "";
  return os ? name + " · " + os : name;
}

function renderReport(list) {
  const lastSaved = (site) => {
    const key = REPORT_SITES[site];
    const ts = list.reduce((max,c)=>!key||c.platform===key?Math.max(max,c.capturedAt||0):max,0);
    return ts ? new Date(ts).toISOString().slice(0, 10) : "never";
  };
  const opts = (xs) => xs.map((x) => `<option>${x}</option>`).join("");
  $("report").innerHTML =

    `<form class="report" id="reportForm">
      <label>Site<select id="rSite">${opts(Object.keys(REPORT_SITES))}</select></label>
      <label>Problem<select id="rProblem">${opts(REPORT_PROBLEMS)}</select></label>
      <label>Details <span class="opt">(optional)</span><textarea id="rNote" maxlength="600" rows="3" placeholder="What did you expect, and what happened?"></textarea></label>
      <label>Your email <span class="opt">(optional, if you'd like a reply)</span><input id="rEmail" type="email" maxlength="120"></label>
      <div class="hint" id="rAlso"></div>
      <button class="btn primary" id="rSend" type="submit">Send report</button>

    </form>`;
  const site = document.getElementById("rSite");
  const also = () => {
    document.getElementById("rAlso").textContent =
      `Also sent: Anamne v${chrome.runtime.getManifest().version}, ${browserLabel()}, last save from ${site.value}: ${lastSaved(site.value)}. ` +
      `Nothing from your conversations is included.`;
  };
  site.onchange = also;
  also();
  document.getElementById("reportForm").onsubmit = async (e) => {
    e.preventDefault();
    const send = document.getElementById("rSend");
    send.disabled = true;
    say("Sending…");
    try {
      const resp = await fetch(REPORT_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          site: site.value,
          problem: document.getElementById("rProblem").value,
          note: document.getElementById("rNote").value,
          email: document.getElementById("rEmail").value,
          version: chrome.runtime.getManifest().version,
          browser: browserLabel(),
          lastSaved: lastSaved(site.value),
        }),
      });
      if (resp.ok) {
        say("");$("report").textContent="Report sent.";

        return;
      }
      say(resp.status === 429 ? "Too many reports right now. Try again later." : "Couldn't send the report. Try again later.", "bad");
    } catch (_) {
      say("Couldn't send the report. Check your connection.", "bad");
    }
    send.disabled = false;
  };

}

$("reportBtn").onclick=async()=>{renderReport(await AnamneDB.summaries());$("reportBtn").hidden=true;};
async function showSizes(model){
  const [chats,images]=await AnamneDB.storageSizes();
  $("sizes").textContent="Estimated sizes · Chats "+mb(chats)+" · Images "+mb(images)+" · Model "+mb(model);
  $("bar").replaceChildren();
  for(const size of [chats,images,model]){
    const segment=document.createElement("span");
    segment.style.flexGrow=size;$("bar").append(segment);
  }
}
action("download",async()=>{
  say("Downloading English model…");
  const res=await fetch("https://getanamne.com/assets/english-vectors.dat",{credentials:"omit",referrerPolicy:"no-referrer",redirect:"error"});
  if(!res.ok)throw Error("Download failed. Try again later.");
  const data=await res.arrayBuffer();
  const sha=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",data)),n=>n.toString(16).padStart(2,"0")).join("");
  if(sha!=="420568fe9b85387fadf2fcc6bdfc637fd30a3c8579ac756a47189baf8bfcc4ea")throw Error("File verification failed. Model unchanged.");
  await AnamneDB.kvSet("wordModel",new File([data],"GloVe-English.txt.gz"));
  await refresh();say("English model installed");
});
$("version").textContent="Anamne "+chrome.runtime.getManifest().version;
if(window!==parent){
  $("open").hidden=true;$("close").hidden=false;
  $("close").onclick=()=>parent.document.querySelector("#prefs").close();
}
$("theme").value=localStorage.getItem("anamne-theme")||"system";
$("theme").onchange=()=>{
  const theme=$("theme").value;
  localStorage.setItem("anamne-theme",theme);chrome.storage.local.set({theme});applyTheme();
};
$("size").value=localStorage.getItem("reader-size")||15;
$("size").oninput=()=>{
  $("px").textContent=$("size").value+" px";
  localStorage.setItem("reader-size",$("size").value);applyTheme();
};
$("size").oninput();
const sections=["general","capture","import","vault","search","storage","about"];
for(const id of sections){
  const a=document.createElement("a");a.href="#"+id;a.textContent=$(id).querySelector("h2").textContent;
  document.querySelector("nav").append(a);
}
function navigate(){
  const id=sections.includes(location.hash.slice(1))?location.hash.slice(1):"general";
  for(const key of sections)$(key).hidden=key!==id;
  for(const a of document.querySelectorAll("nav a"))a.setAttribute("aria-current",String(a.hash==="#"+id));
  say("");scrollTo(0,0);
  if(id==="storage")refresh().catch(e=>say(e.message));
}
onhashchange=navigate;navigate();
if(location.hash!=="#storage")refresh().catch(e=>say(e.message));
