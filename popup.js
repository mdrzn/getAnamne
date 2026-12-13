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
  return `<a class="row" data-id="${esc(c.id)}" title="${esc(PLATFORM_NAMES[c.platform] || c.platform)}">
    <span class="dot ${esc(c.platform)}"></span><span class="title">${title}</span><span class="meta">${relTime(c.capturedAt)}</span></a>`;
}

// Title matches first, then conversations whose messages contain the query.
const pause=document.getElementById("pause");
chrome.storage.local.get("pause").then(r=>{pause.value=r.pause>Date.now()?"paused":"0";});
pause.onchange=async ()=>{
  const tomorrow=new Date(); tomorrow.setHours(24,0,0,0);
  const until=pause.value==="day"?+tomorrow:Date.now()+Number(pause.value)*60000;
  await chrome.storage.local.set({pause:until});
  pause.value=until>Date.now()?"paused":"0";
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
      <div class="legend">${plats.map((p) => `<a data-plat="${esc(p)}" title="Open ${esc(PLATFORM_NAMES[p] || p)} conversations"><span class="dot ${esc(p)}"></span>${esc(PLATFORM_NAMES[p] || p)} <b>${counts[p]}</b></a>`).join("")}</div>
    </div>
    ${pending ? `<div class="syncbar"><span class="txt"><b>${pending}</b> new to save in <b>${esc(handle.name)}</b></span><button class="btn primary" id="syncAll">Sync</button></div>` : ""}
    <div class="status" id="status"></div>
    <div class="sechd"><span class="l" id="listLabel">Recent</span><a id="openArchive">Open archive</a></div>
    <div class="list" id="list"></div>`;

  const q = document.getElementById("q");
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
    const items=query ? convs.filter(c=>hits.has(c.id)).slice(0,MAX_HITS) : convs.slice(0,RECENT);
    document.getElementById("listLabel").textContent = query ? (items.length ? "Matches" : "") : "Recent";
    document.getElementById("list").innerHTML = items.length
      ? items.map((c) => rowHtml(c, query)).join("")
      : `<div class="none">Nothing matches “${esc(query)}”. Press Enter to search the archive.</div>`;
    document.querySelectorAll(".row").forEach((r) => (r.onclick = () => openArchive({ id: r.dataset.id })));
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
      if (cur >= 0) openArchive({ id: rows[cur].dataset.id });
      else openArchive(q.value.trim() ? { q: q.value.trim() } : {});
    }
  });
  showList();
  document.getElementById("openArchive").onclick = () => openArchive(q.value.trim() ? { q: q.value.trim() } : {});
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
  main.innerHTML = `<div class="empty"><b>Nothing saved yet</b>
    Open a conversation on one of these sites and it's saved here.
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
  foot.innerHTML = `${obs}<a id="openPrompts">Prompts</a><a id="openReport">Report a problem</a>
    <span class="sp"></span><span class="ver">v${esc(chrome.runtime.getManifest().version)}</span>`;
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
  document.getElementById("openReport").onclick = () => renderReport(convs);
}

function backLink() {
  return `<span class="back" id="back">← Back</span>`;
}
function wireBack() {
  const b = document.getElementById("back");
  if (b) b.onclick = render;
}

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
    const ts = Math.max(0, ...list.filter((c) => !key || c.platform === key).map((c) => c.capturedAt || 0));
    return ts ? new Date(ts).toISOString().slice(0, 10) : "never";
  };
  const opts = (xs) => xs.map((x) => `<option>${esc(x)}</option>`).join("");
  main.innerHTML =
    backLink() +
    `<form class="report" id="reportForm">
      <label>Site<select id="rSite">${opts(Object.keys(REPORT_SITES))}</select></label>
      <label>Problem<select id="rProblem">${opts(REPORT_PROBLEMS)}</select></label>
      <label>Details <span class="opt">(optional)</span><textarea id="rNote" maxlength="600" rows="3" placeholder="What did you expect, and what happened?"></textarea></label>
      <label>Your email <span class="opt">(optional, if you'd like a reply)</span><input id="rEmail" type="email" maxlength="120"></label>
      <div class="hint" id="rAlso"></div>
      <button class="btn primary" id="rSend" type="submit">Send report</button>
      <div class="status" id="status"></div>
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
    setStatus("Sending…");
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
        main.innerHTML = backLink() + `<div class="done"><b>Thanks, report sent.</b>I'll look into it.</div>`;
        wireBack();
        return;
      }
      setStatus(resp.status === 429 ? "Too many reports right now. Try again later." : "Couldn't send the report. Try again later.", "bad");
    } catch (_) {
      setStatus("Couldn't send the report. Check your connection.", "bad");
    }
    send.disabled = false;
  };
  wireBack();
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
