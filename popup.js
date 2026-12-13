"use strict";
const main = document.getElementById("main");
const foot = document.getElementById("foot");

const PLATFORM_NAMES = { chatgpt: "ChatGPT", claude: "Claude", gemini: "Gemini", perplexity: "Perplexity", grok: "Grok", deepseek: "DeepSeek" };
const RECENT = 5;
const MAX_HITS = 8;

const ICO_SEARCH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>';
const ICO_OBS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M12 2.5l7.5 4.5v9L12 21.5 4.5 16V7z"/></svg>';

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

// The archive reads q, platform and id from its URL.
function openArchive(params) {
  const qs = new URLSearchParams(params || {}).toString();
  chrome.tabs.create({ url: chrome.runtime.getURL("archive.html") + (qs ? "?" + qs : "") });
  window.close();
}

// Short relative timestamp ("now", "12m", "7h", "3d"), then a date.
function relTime(ts) {
  if (!ts) return "";
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return "now";
  const m = Math.floor(s / 60); if (m < 60) return m + "m";
  const h = Math.floor(m / 60); if (h < 24) return h + "h";
  const d = Math.floor(h / 24); if (d < 7) return d + "d";
  return new Date(ts).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function setStatus(msg, kind) {
  const el = document.getElementById("status");
  if (!el) return;
  el.textContent = msg || "";
  el.className = "status" + (kind ? " " + kind : "");
}

function rowHtml(c, query) {
  let title = esc(c.title || "Untitled");
  if (query) {
    const i = (c.title || "").toLowerCase().indexOf(query.toLowerCase());
    if (i >= 0) {
      const t = c.title || "";
      title = esc(t.slice(0, i)) + "<mark>" + esc(t.slice(i, i + query.length)) + "</mark>" + esc(t.slice(i + query.length));
    }
  }
  return `<a tabindex="0" class="row" data-id="${esc(c.id)}" title="${esc(PLATFORM_NAMES[c.platform] || c.platform)}">
    <span class="dot ${esc(c.platform)}"></span><span class="title">${title}</span><span class="meta">${relTime(c.capturedAt)}</span></a>`;
}

// Title matches first, then conversations whose messages contain the query.
UI.label(document.getElementById("settings"),"gear","Settings");
const pause=document.getElementById("pause");
async function showPause(){
  const {pause:end,settings={}}=await chrome.storage.local.get(["pause","settings"]);
  pause.value=end>Date.now()?"paused":"0";
  const off=settings.disabled?.length===6;
  pause.options[0].textContent=off?"Sites off":"Saving chats";
  document.getElementById("captureDot").classList.toggle("off",off||end>Date.now());
  pause.title=end>Date.now()?"Paused until "+new Date(end).toLocaleString():"Pause automatic saving";
}
showPause();
pause.onchange=async ()=>{
  const tomorrow=new Date(); tomorrow.setHours(24,0,0,0);
  const until=pause.value==="day"?+tomorrow:Date.now()+Number(pause.value)*60000;
  await chrome.storage.local.set({pause:until});
  await showPause();
};
let searchWorker,seq=0;
let convs = [];

async function render() {
  convs = (await AnamneDB.summaries() || []).sort((a, b) => (b.capturedAt || 0) - (a.capturedAt || 0));
  const handle = Obsidian.supported() ? await Obsidian.getVaultHandle() : null;
  const idx = handle ? await Obsidian.getSyncIndex() : null;
  const pending = handle ? convs.filter((c) => !Obsidian.isSynced(idx, c)).length : 0;
  renderFooter(handle);
  if (!convs.length) return renderEmpty();

  const counts = {};
  for (const c of convs) counts[c.platform] = (counts[c.platform] || 0) + 1;
  const plats = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);

  main.innerHTML = `
    <div class="search">${ICO_SEARCH}<input id="q" type="search" placeholder="Search ${convs.length} conversation${convs.length === 1 ? "" : "s"}" autocomplete="off" autofocus></div>
    <div class="mix">
      <div class="bar">${plats.map((p) => `<span class="${esc(p)}" style="flex:${counts[p]}"></span>`).join("")}</div>
      <div class="legend">${plats.map((p) => `<a tabindex="0" data-plat="${esc(p)}" title="Open ${esc(PLATFORM_NAMES[p] || p)} conversations"><span class="dot ${esc(p)}"></span>${esc(PLATFORM_NAMES[p] || p)} <b>${counts[p]}</b></a>`).join("")}</div>
    </div>
    ${pending ? `<div class="syncbar"><span class="txt"><b>${pending}</b> new to save in <b>${esc(handle.name)}</b></span><button class="btn primary" id="syncAll">Sync</button></div>` : ""}
    <div class="status" id="status"></div>
    <div class="sechd"><div><button id="recentTab" aria-pressed="true">Recent</button><button id="savedTab" aria-pressed="false">Saved</button></div><a tabindex="0" id="openArchive">Open archive ↗</a></div>
    <div class="list" id="list"></div>`;

  const q = document.getElementById("q");
  let saved=false;
  const showList = (hits) => {
    const query = q.value.trim();
    if (query && !hits) {
      searchWorker ||= new Worker("search-worker.js");
      searchWorker.onmessage=({data})=>{
        if (data.seq!==seq || !q.isConnected) return;
        if (data.error) return setStatus(data.error,"bad");
        showList(new Set(data.hits));
      };
      searchWorker.postMessage({query,seq:++seq});
      return;
    }
    const items=convs.filter(c=>(!query||hits.has(c.id))&&(!saved||c.starred)).slice(0,query?MAX_HITS:RECENT);
    document.getElementById("list").innerHTML = items.length
      ? items.map((c) => rowHtml(c, query)).join("")
      : !query ? '<div class="none">Star a message in the archive to find it here.</div>' : `<div class="none">Nothing matches “${esc(query)}”. Press Enter to search the archive.</div>`;
    document.querySelectorAll(".row").forEach((r) => (r.onclick = () => openArchive({id:r.dataset.id, ...(saved?{saved:"1"}:{})})));
  };
  for(const id of ["recentTab","savedTab"]) document.getElementById(id).onclick=()=>{
    saved=id==="savedTab";
    document.getElementById("recentTab").setAttribute("aria-pressed",!saved);
    document.getElementById("savedTab").setAttribute("aria-pressed",saved);
    showList();
  };
  q.addEventListener("input", ()=>showList());
  q.addEventListener("keydown", (e) => {
    const rows = [...document.querySelectorAll(".row")];
    const cur = rows.findIndex((r) => r.classList.contains("kb"));
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!rows.length) return;
      const next = e.key === "ArrowDown" ? Math.min(rows.length - 1, cur + 1) : Math.max(0, cur - 1);
      rows.forEach((r, i) => r.classList.toggle("kb", i === next));
    } else if (e.key === "Enter") {
      if (cur >= 0) openArchive({ id: rows[cur].dataset.id, saved:saved?"1":"" });
      else openArchive({q:q.value.trim(),saved:saved?"1":""});
    }
  });
  showList();
  document.getElementById("openArchive").onclick = () => openArchive({q:q.value.trim(),saved:saved?"1":""});
  document.querySelectorAll("[data-plat]").forEach((a) => (a.onclick = () => openArchive({ platform: a.dataset.plat })));
  const sync = document.getElementById("syncAll");
  if (sync) sync.onclick = async () => {
    sync.disabled = true;
    setStatus("Syncing…");
    try {
      const r = await Obsidian.syncAllNew(convs);
      if (r.errors.length) sync.disabled=false;
      if (r.errors.length) setStatus(`Synced ${r.written} of ${r.total}. ${r.errors.length} failed: ${r.errors[0].message}`, "bad");
      else { await render(); setStatus(`Synced ${r.written} conversation${r.written === 1 ? "" : "s"} to ${handle.name}.`, "ok"); }
    } catch (e) {
      setStatus(e.message, "bad");
      sync.disabled = false;
    }
  };
}

function renderEmpty() {
  main.innerHTML = `<div class="empty"><b>Save your first conversation</b>
    Open a chat on a supported site to save it automatically.
    <a class="import" target="_blank" href="archive.html#settings/import">Import existing conversations</a>
    <div class="sites">${Object.keys(PLATFORM_NAMES).map((p) => `<span><span class="dot ${p}"></span>${PLATFORM_NAMES[p]}</span>`).join("")}</div></div>`;
}

// Obsidian lives in the footer: a way in for people who want it, out of the way for
// everyone else. The sync bar above appears only when there's something to sync.
function renderFooter(handle) {
  let obs = "";
  if (Obsidian.supported()) {
    obs = handle
      ? `<a id="vault" title="Obsidian folder: ${esc(handle.name)}. Click to change.">${ICO_OBS}<span>${esc(handle.name)}</span></a>`
      : `<a id="vault" title="Save conversations as Markdown notes in an Obsidian vault">${ICO_OBS}<span>Connect Obsidian</span></a>`;
  }
  foot.innerHTML = obs+'<span class="sp"></span><a id="openPrompts">Prompts ↗</a>';
  const v = document.getElementById("vault");
  if (v) v.onclick = async () => {
    try {
      await Obsidian.pickVaultFolder();
      await render();
    } catch (e) {
      if (e && e.name !== "AbortError") setStatus("Couldn't open that folder: " + e.message, "bad");
    }
  };
  document.getElementById("openPrompts").onclick = () => {
    chrome.tabs.create({ url: chrome.runtime.getURL("prompts.html") });
    window.close();
  };
  for (const a of foot.querySelectorAll("a")) a.tabIndex=0;
}

// Theme toggle. The head script already set data-theme (saved choice or OS default);
// this wires the header button to flip + persist it. The choice is shared across all
// extension pages via localStorage (same origin), so the archive/prompts pages follow it.
(function initThemeToggle() {
  const ICON_MOON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>`;
  const ICON_SUN = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`;
  const btn = document.getElementById("themebtn");
  if (!btn) return;
  const isDark = () => document.documentElement.getAttribute("data-theme") === "dark";
  const paint = () => {
    btn.innerHTML = isDark() ? ICON_SUN : ICON_MOON; // show what a click switches TO
    btn.title = isDark() ? "Switch to light mode" : "Switch to dark mode";
  };
  btn.addEventListener("click", () => {
    const next = isDark() ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem("anamne-theme", next); chrome.storage.local.set({theme:next}); } catch (e) {}
    paint();
  });
  paint();
})();

render();
