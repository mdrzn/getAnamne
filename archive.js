// Archive page controller. Reads conversations + folders from IndexedDB (db.js),
// uses the pure logic in archive-logic.js for search/filtering/tree-building, and
// renders a three-pane UI: sidebar (search + views + platforms + folder tree +
// tags), conversation list, and a reading pane with per-conversation actions.
"use strict";

const state = {
  convs: [],
  folders: [],
  query: "",
  platform: "all",
  // folderSel: "all" | "unfiled" | <folderId>
  folderSel: "all",
  tag: null,
  selectedId: null,
  checked: new Set(), // multi-select for bulk actions
};

const $ = (id) => document.getElementById(id);

const svg = (d, cls = "i") => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON = {
  search: svg('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>'),
  all: svg('<path d="M4 6h16M4 12h16M4 18h10"/>'),
  inbox: svg('<path d="M4 13l2.5-7h11L20 13v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/><path d="M4 13h5l1 2h4l1-2h5"/>'),
  folder: svg('<path d="M3.5 7a1.5 1.5 0 0 1 1.5-1.5h4l2 2h8A1.5 1.5 0 0 1 20.5 9v8a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 17z"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  pencil: svg('<path d="M4 20h4L19 9l-4-4L4 16z"/>'),
  x: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  trash: svg('<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 12.5h9l1-12.5"/>'),
  download: svg('<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>'),
  sync: svg('<path d="M12 2.5l7.5 4.5v9L12 21.5 4.5 16V7z"/>'),
  image: svg('<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M20.5 16l-5-5-8.5 8.5"/>'),
  msg: svg('<path d="M5 5h14v10H9l-4 4z"/>'),
  ext: svg('<path d="M14 4h6v6M20 4l-9 9M18 14v5H5V6h5"/>'),
  tag: svg('<path d="M3.5 12V4.5H11l9 9-7.5 7.5z"/><circle cx="7.5" cy="8.5" r="1.2"/>'),
  step: svg('<circle cx="12" cy="12" r="8"/><path d="M12 8v4l2.5 2"/>'),
  moon: svg('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>'),
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
};
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
// "27 Nov", or "27 Nov 2025" outside the current year.
function shortDate(ms) {
  const d = new Date(ms);
  const o = { day: "numeric", month: "short" };
  if (d.getFullYear() !== new Date().getFullYear()) o.year = "numeric";
  return d.toLocaleDateString(undefined, o);
}
function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"]/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])
  );
}

async function load() {
  [state.convs, state.folders] = await Promise.all([
    AnamneDB.getAllConversations(),
    AnamneDB.getAllFolders(),
  ]);
  renderAll();
  dirty=true;
  if (state.query) requestSearch(true);
}

// The popup opens the archive with ?q=, ?platform= or ?id= already chosen.
function applyUrlParams() {
  const p = new URLSearchParams(location.search);
  if (p.get("saved")==="1") state.savedOnly=true;
  if (p.get("q")) { state.query = p.get("q"); $("search").value = state.query; }
  if (p.get("platform")) state.platform = p.get("platform");
  if (p.get("id")) state.selectedId = p.get("id");
}

function currentFolderIds() {
  if (state.folderSel === "all") return null;
  if (state.folderSel === "unfiled") return [null];
  return ArchiveLogic.descendantFolderIds(state.folders, state.folderSel);
}
function filtered() {
  const subset=state.convs.filter(c=>(!state.hits || state.hits.has(c.id)) &&
    (!state.savedOnly || Object.values(c.saved||{}).some(v=>v.star)));
  const matches=ArchiveLogic.filterConversations(subset, {
    platform: state.platform,
    folderIds: currentFolderIds(),
    tag: state.tag,
  });
  return state.hits && state.semantic ? matches.sort((a,b)=>state.hits.get(a.id)-state.hits.get(b.id)) : matches;
}
function folderName(id) {
  const f = state.folders.find((x) => x.id === id);
  return f ? f.name : null;
}

function renderAll() {
  const list=filtered();
  if (!list.some(x=>x.id===state.selectedId)) state.selectedId=list[0]?.id;
  $("savedOnly").setAttribute("aria-pressed",!!state.savedOnly);
  $("recent").setAttribute("aria-pressed",!state.savedOnly && !state.query && state.platform==="all" && state.folderSel==="all" && !state.tag);
  $("hint").hidden=!state.folders.length||!!localStorage.folderHint;
  renderSidebar();
  renderList();
  renderReader();
}

// ---------- sidebar ----------
function renderSidebar() {
  // "Unfiled" only means something once there are folders.
  const unfiled = state.convs.filter((c) => c.folderId == null).length;
  $("recent").innerHTML="Recent <span>"+state.convs.length+"</span>";
  $("views").innerHTML =
    (state.folders.length ? navRow("unfiled", ICON.inbox, "Unfiled", unfiled, state.folderSel === "unfiled") : "");

  // Sites with at least one conversation; clicking the active one clears the filter.
  const counts = {};
  state.convs.forEach((c) => (counts[c.platform] = (counts[c.platform] || 0) + 1));
  $("platforms").innerHTML = Object.keys(counts)
    .sort((a, b) => counts[b] - counts[a])
    .map((k) => plat(k, CAMParsers.assistantName(k), counts[k]))
    .join("");

  const tree = ArchiveLogic.buildFolderTree(state.folders);
  $("folders").innerHTML = tree.length
    ? folderTreeHtml(tree, 0)
    : `<div class="sidehint">Group conversations by project. Drag a conversation onto a folder to file it.</div>`;

  const tags = ArchiveLogic.allTags(state.convs);
  $("tagsec").hidden = !tags.length;
  $("tags").innerHTML = tags
    .map((t) => `<span class="tagchip${state.tag === t.tag ? " active" : ""}" data-tag="${esc(t.tag)}">#${esc(t.tag)} <span class="n">${t.count}</span></span>`)
    .join("");

  wireSidebar();
}
function navRow(key, icon, label, count, active) {
  return `<div class="navrow${active ? " active" : ""}" data-view="${key}" data-drop="${key === "unfiled" ? "unfiled" : ""}">
    ${icon}<span>${label}</span><span class="c">${count || ""}</span></div>`;
}
function plat(key, label, count) {
  return `<div class="navrow${state.platform === key ? " active" : ""}" data-plat="${esc(key)}" title="${state.platform === key ? "Show all sites" : "Show only " + esc(label)}">
    <span class="dot ${esc(key)}"></span><span>${esc(label)}</span><span class="c">${count || ""}</span></div>`;
}
function folderTreeHtml(nodes, depth) {
  return nodes
    .map((n) => {
      const count = state.convs.filter((c) => c.folderId === n.id).length;
      return (
        `<div class="frow${state.folderSel === n.id ? " active" : ""}" data-folder="${esc(n.id)}" style="padding-left:${8 + depth * 14}px">
          ${ICON.folder}<span class="fname">${esc(n.name)}</span>
          <span class="c">${count || ""}</span>
          <span class="acts">
            <button class="tiny" data-act="rename" data-id="${esc(n.id)}" title="Rename folder">${ICON.pencil}</button>
            <button class="tiny danger" data-act="del" data-id="${esc(n.id)}" title="Delete folder">${ICON.x}</button>
          </span>
        </div>` + folderTreeHtml(n.children, depth + 1)
      );
    })
    .join("");
}

function wireSidebar() {
  $("views").querySelectorAll("[data-view]").forEach((el) => {
    el.onclick = () => {
      state.folderSel = el.dataset.view;
      renderAll();
    };
    if (el.dataset.drop === "unfiled") makeDropTarget(el, null);
  });
  $("platforms").querySelectorAll("[data-plat]").forEach((el) => {
    el.onclick = () => {
      state.platform = state.platform === el.dataset.plat ? "all" : el.dataset.plat;
      renderAll();
    };
  });
  $("folders").querySelectorAll(".frow").forEach((el) => {
    const id = el.dataset.folder;
    el.onclick = (e) => {
      if (e.target.closest("[data-act]")) return;
      state.folderSel = id;
      renderAll();
    };
    makeDropTarget(el, id);
    el.querySelectorAll("[data-act]").forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation();
        if (b.dataset.act === "rename") renameFolder(b.dataset.id);
        else deleteFolder(b.dataset.id);
      };
    });
  });
  $("tags").querySelectorAll("[data-tag]").forEach((el) => {
    el.onclick = () => {
      state.tag = state.tag === el.dataset.tag ? null : el.dataset.tag;
      renderAll();
    };
  });
}

function makeDropTarget(el, folderId) {
  el.addEventListener("dragover", (e) => {
    e.preventDefault();
    el.classList.add("drop");
  });
  el.addEventListener("dragleave", () => el.classList.remove("drop"));
  el.addEventListener("drop", async (e) => {
    e.preventDefault();
    el.classList.remove("drop");
    const id = e.dataTransfer.getData("text/plain");
    if (id) await moveConv(id, folderId);
  });
}

// Escape text, then wrap query-token matches in <mark> (escaped text + escaped
// tokens, so this stays injection-safe).
function highlight(text, query) {
  const escd = esc(text);
  const tokens = Query.parse(query||"").terms
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!tokens.length) return escd;
  return escd.replace(new RegExp("(" + tokens.join("|") + ")", "gi"), "<mark>$1</mark>");
}

// ---------- list ----------
let windowStart=0;
function renderList(scrollOnly=false) {
  const list = scrollOnly && state.visible ? state.visible : filtered();
  state.visible=list;
  // prune checked ids no longer in the filtered set isn't needed; keep selection
  if (!list.length) {
    if (!state.convs.length) {
      $("list").innerHTML = `<div class="empty"><b>Nothing saved yet</b>
        Open a conversation on ChatGPT, Claude, Gemini, Perplexity, Grok or DeepSeek and it appears here.</div>`;
    } else {
      $("list").innerHTML = `<div class="empty"><b>No matches</b>Try another search, or clear the site, folder or tag filter.</div>`;
    }
    renderBulkBar();
    return;
  }
  const listIds = list.map((c) => c.id);
  const start=Math.max(0,Math.floor($("list").scrollTop/106)-6);
  windowStart=Math.min(start,Math.max(0,list.length-24));
  const stop=Math.min(list.length,windowStart+Math.max(24,Math.ceil(innerHeight/106)+14));
  $("list").classList.toggle("selecting", state.checked.size > 0);
  $("list").innerHTML =
    bulkBarHtml(listIds) +
    '<div style="height:'+windowStart*106+'px"></div>'+
    list.slice(windowStart,stop)
      .map((c) => {
        const fn = folderName(c.folderId);
        const tags = (c.tags || []).map((t) => `<span>#${esc(t)}</span>`).join("");
        const n = (c.messages || []).filter((m) => CAMParsers.messageStep(m) == null).length;
        const checked = state.checked.has(c.id);
        return `<div class="card${state.selectedId === c.id ? " sel" : ""}${checked ? " checked" : ""}" data-id="${esc(c.id)}" draggable="true">
        <label class="ck" title="Select"><input type="checkbox" data-ck="${esc(c.id)}"${checked ? " checked" : ""} /></label>
        <div class="cbody">
          <div class="t"><span class="dot ${esc(c.platform)}" title="${esc(CAMParsers.assistantName(c.platform))}"></span><span class="tt">${highlight(c.title, state.query)}</span><span class="when">${shortDate(c.capturedAt)}</span></div>
          <div class="sn">${highlight(ArchiveLogic.snippet(cleanedView(c), state.query, 180).replace(/\*\*|__|`/g, ""), state.query)}</div>
          <div class="meta">
            <span>${plural(n, "message")}</span>
            ${c.images && c.images.length ? `<span>${plural(c.images.length, "image")}</span>` : ""}
            ${fn ? `<span>${ICON.folder}${esc(fn)}</span>` : ""}
            ${tags}
          </div>
        </div>
      </div>`;
      })
      .join("")+'<div style="height:'+(list.length-stop)*106+'px"></div>';
  $("list")
    .querySelectorAll(".card")
    .forEach((el) => {
      el.oncontextmenu=e=>UI.menu(el,[["Open",()=>el.querySelector(".cbody").click()],["Select range",()=>{selectRange(el.dataset.id,listIds);renderList()}],["Delete",()=>deleteConv(el.dataset.id),true]],e);
      el.querySelector(".cbody").onclick = e => {
        if(e.shiftKey){selectRange(el.dataset.id,listIds);renderList();return;}
        state.anchor=el.dataset.id;
        state.selectedId = el.dataset.id;
        renderList();
        renderReader();
      };
      el.querySelector("[data-ck]").addEventListener("click", (e) => {
        if(e.shiftKey)selectRange(el.dataset.id,listIds,e.target.checked);
        state.anchor=el.dataset.id;
        e.target.checked ? state.checked.add(el.dataset.id) : state.checked.delete(el.dataset.id);
        renderList();
      });
      el.addEventListener("dragstart", (e) => e.dataTransfer.setData("text/plain", el.dataset.id));
    });
  wireBulkBar(listIds);
}

// ---------- bulk actions ----------
function bulkBarHtml(listIds) {
  const n = state.checked.size;
  if (!n) {
    return `<div class="bulkbar"><label class="ck"><input type="checkbox" id="ckAll" /> ${plural(listIds.length, "conversation")}</label></div>`;
  }
  const folderOpts = `<option value="__none">Move to…</option><option value="">No folder</option>` +
    state.folders.map((f) => `<option value="${esc(f.id)}">${esc(f.name)}</option>`).join("");
  return `<div class="bulkbar on">
    <label class="ck"><input type="checkbox" id="ckAll" checked /> <span><b>${n}</b> selected</span></label>
    <span class="bsp"></span>
    <button class="tiny" id="bSync" title="Sync to Obsidian">${ICON.sync}Sync</button>
    ${state.folders.length ? `<select id="bMove">${folderOpts}</select>` : ""}
    <button class="tiny" id="bTag">${ICON.tag}Tag</button>
    <button class="tiny danger" id="bDel">${ICON.trash}Delete</button>
    <button class="tiny" id="bClear" title="Clear selection">${ICON.x}</button>
  </div>`;
}
function renderBulkBar() {
  // for empty list, still allow clearing selection
  if (state.checked.size) state.checked.clear();
}
function checkedConvs() {
  return state.convs.filter((c) => state.checked.has(c.id));
}
function wireBulkBar(listIds) {
  const all = $("ckAll");
  if (all) all.onchange = (e) => {
    if (e.target.checked) listIds.forEach((id) => state.checked.add(id));
    else state.checked.clear();
    renderList();
  };
  const clear = $("bClear");
  if (clear) clear.onclick = () => { state.checked.clear(); renderList(); };
  const del = $("bDel");
  if (del) del.onclick = async () => {
    const items = checkedConvs();
    if (!items.length || !confirm(`Delete ${items.length} conversation(s) from the archive?`)) return;
    await AnamneDB.deleteMany(items.map(c=>c.id));
    if (state.checked.has(state.selectedId)) state.selectedId = null;
    state.checked.clear();
    await load();
  };
  const tag = $("bTag");
  if (tag) tag.onclick = async () => {
    const raw = prompt("Add tag to selected conversations:");
    const t = (raw || "").trim().toLowerCase().replace(/\s+/g, "-");
    if (!t) return;
    for (const c of checkedConvs()) {
      const tags = Array.from(new Set([...(c.tags || []), t]));
      await AnamneDB.updateConversation(c.id, { tags, exportVersion: crypto.randomUUID() });
    }
    await load();
  };
  const move = $("bMove");
  if (move) move.onchange = async (e) => {
    const v = e.target.value;
    if (v === "__none") return;
    for (const c of checkedConvs()) await AnamneDB.updateConversation(c.id, { folderId: v || null });
    await load();
  };
  const sync = $("bSync");
  if (sync) sync.onclick = async () => {
    const items = checkedConvs();
    let ok = 0;
    for (const c of items) { try { await Obsidian.syncOne(c); ok++; } catch (_) {} }
    alert(`Synced ${ok}/${items.length} to Obsidian.` + (ok < items.length ? " Open an unsynced chat and retry to see the error." : ""));
  };
}

// ---------- reader ----------
function selected() {
  return state.convs.find((c) => c.id === state.selectedId) || null;
}
function setStatus(msg, kind) {
  const el = $("status");
  if (el) {
    el.textContent = msg || "";
    el.className = "status" + (kind ? " " + kind : "");
  }
}
function renderReader() {
  const c = selected();
  if (!c) {
    $("reader").innerHTML = `<div class="empty">Select a conversation to read it here.</div>`;
    return;
  }
  if($("reader").dataset.chat!==c.id)$("reader").scrollTop=0;
  $("reader").dataset.chat=c.id;
  const url = CAMParsers.sourceUrl(c);
  const name = CAMParsers.assistantName(c.platform);
  const n = (c.messages || []).filter((m) => CAMParsers.messageStep(m) == null).length;
  const folderOptions =
    `<option value="">No folder</option>` +
    state.folders
      .map((f) => `<option value="${esc(f.id)}"${c.folderId === f.id ? " selected" : ""}>${esc(f.name)}</option>`)
      .join("");
  const tagChips = (c.tags || [])
    .map((t) => `<span class="tagchip" data-rmtag="${esc(t)}" title="Remove tag">#${esc(t)} <span class="x">×</span></span>`)
    .join("");
  $("reader").innerHTML = `
    <button id="moreChat"></button><h2>${esc(c.title)}</h2>
    <div class="rmeta">
      <span><span class="dot ${esc(c.platform)}"></span>${esc(name)}</span>
      <span>${plural(n, "message")}</span>
      <span>Saved ${shortDate(c.capturedAt)}, ${new Date(c.capturedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
      ${url ? `<a href="${esc(url)}" target="_blank" rel="noreferrer">Open in ${esc(name)} ${ICON.ext}</a>` : ""}
    </div>
    <div class="rbar">
      <button class="outline" id="sync">${ICON.sync}Sync to Obsidian</button>
      <button id="export">${ICON.download}Export .md</button>
      ${state.folders.length ? `<select id="movesel" title="Folder">${folderOptions}</select>` : ""}
      <button id="addtag">${ICON.tag}Add tag</button>
      <span class="sp"></span>
      <button class="icon danger" id="del" title="Delete conversation">${ICON.trash}</button>
    </div>
    <div class="actions"><button id="exclude">Never capture again</button><button id="relate">Link a conversation</button><span id="relations"></span><span id="matchNav"></span></div>
    <div class="status" id="status"></div>
    <div class="tagedit" id="tagedit">${tagChips}</div>
    <div id="imagegallery"></div>
    <div id="messages">${renderMessages(c)}</div>`;
  renderConvImages(c);
  addCodeCopyButtons();

  wireMessages(c);
  const items=["relate","exclude","del"].map(id=>{
    const el=$(id);el.hidden=true;return [el.title||el.textContent,()=>el.click(),id==="del"];
  });
  UI.label($("moreChat"),"more","Conversation actions").onclick=()=>UI.menu($("moreChat"),items);
  $("sync").onclick = async () => {
    setStatus("Syncing…");
    try {
      const r = await Obsidian.syncOne(c);
      setStatus("Written to " + r.path, "ok");
    } catch (e) {
      setStatus(e.message, "bad");
    }
  };
  $("export").onclick = () => {
    const md = CAMParsers.toObsidianMarkdown(c);
    const blob = new Blob([md], { type: "text/markdown" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = CAMParsers.vaultFilename(c);
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  $("del").onclick = () => deleteConv(c.id);
  if ($("movesel")) $("movesel").onchange = (e) => moveConv(c.id, e.target.value || null);
  $("addtag").onclick = () => {
    let input = $("tagin");
    if (!input) {
      $("tagedit").insertAdjacentHTML("beforeend", `<input class="tagin" id="tagin" placeholder="tag name" autocomplete="off" />`);
      input = $("tagin");
      input.onkeydown = (e) => {
        if (e.key === "Enter") addTag(c.id, e.target.value);
        if (e.key === "Escape") input.remove();
      };
      input.onblur = () => { if (!input.value.trim()) input.remove(); };
    }
    input.focus();
  };
  $("reader")
    .querySelectorAll("[data-rmtag]")
    .forEach((el) => (el.onclick = () => removeTag(c.id, el.dataset.rmtag)));
}
// Captured images for the open conversation, from the local `assets` store.
// One object URL per image, reused in the top gallery AND inline at each turn.
// Revokes the previous set on each render to avoid leaks.
let galleryUrls = [];
async function renderConvImages(c) {
  galleryUrls.forEach((u) => URL.revokeObjectURL(u));
  galleryUrls = [];
  const urlByFile = new Map();
  const order = [];
  for (const im of c.images || []) {
    if (urlByFile.has(im.fileId)) continue;
    const asset = await AnamneDB.getAsset(im.fileId);
    if (!asset || !asset.bytes) continue;
    const u = URL.createObjectURL(asset.bytes);
    galleryUrls.push(u);
    urlByFile.set(im.fileId, u);
    order.push(im.fileId);
  }
  if (state.selectedId !== c.id) return; // selection changed while loading
  // Images are zoomable (click → lightbox), sized by their parent (.imgstrip thumb
  // vs .msgimgs inline). data-full carries the blob URL for the lightbox.
  const tag = (fid) => `<img data-full="${urlByFile.get(fid)}" src="${urlByFile.get(fid)}" loading="lazy" />`;
  const top = document.getElementById("imagegallery");
  if (top) {
    top.innerHTML = order.length
      ? `<div class="imghd">${plural(order.length, "image")}${order.length > 1 ? ` <button class="tiny" id="dlall">${ICON.download}Download all</button>` : ""}</div>
         <div class="imgstrip">${order.map(tag).join("")}</div>`
      : "";
    const dl = document.getElementById("dlall");
    if (dl) dl.onclick = () => downloadAllImages(c);
  }
  document.querySelectorAll(".msgimgs[data-imgs]").forEach((el) => {
    const ids = el.dataset.imgs.split(",").filter((f) => urlByFile.has(f));
    el.innerHTML = ids.map(tag).join("");
  });
}

// Download every captured image for a conversation (staggered so the browser
// doesn't block the burst).
async function downloadAllImages(c) {
  for (const im of c.images || []) {
    const asset = await AnamneDB.getAsset(im.fileId);
    if (!asset || !asset.bytes) continue;
    const u = URL.createObjectURL(asset.bytes);
    const a = document.createElement("a");
    a.href = u;
    a.download = im.filename || im.fileId + ".png";
    a.click();
    await new Promise((r) => setTimeout(r, 350));
    URL.revokeObjectURL(u);
  }
}

// Lightbox: click any archive image to view it full-size; click the overlay to close.
function openLightbox(url) {
  const lb = document.getElementById("lightbox");
  if (!lb) return;
  lb.querySelector("img").src = url;
  lb.classList.add("open");
}
document.addEventListener("click", (e) => {
  const img = e.target.closest && e.target.closest("img[data-full]");
  if (img) { openLightbox(img.dataset.full); return; }
  const lb = document.getElementById("lightbox");
  if (lb && e.target.closest("#lightbox")) lb.classList.remove("open");
});
// Add a hover "Copy" button to each rendered code block.
function addCodeCopyButtons() {
  document.querySelectorAll("#messages .txt.md pre").forEach((pre) => {
    if (pre.querySelector(".copybtn")) return;
    const code = pre.textContent;
    colorCode(pre.querySelector("code")||pre);
    const btn = document.createElement("button");
    btn.className = "copybtn";
    btn.textContent = "Copy";
    btn.onclick = (e) => {
      e.stopPropagation();
      navigator.clipboard.writeText(code);
      btn.textContent = "Copied";
      setTimeout(() => (btn.textContent = "Copy"), 1200);
    };
    pre.appendChild(btn);
  });
}

// Per-message timestamp → short local date+time. Handles ChatGPT epoch-seconds
// (number) and Claude ISO strings; returns "" if unknown.
function msgTime(t) {
  if (t == null) return "";
  const ms = typeof t === "number" ? (t < 1e12 ? t * 1000 : t) : Date.parse(t);
  if (!ms || isNaN(ms)) return "";
  return shortDate(ms) + ", " + new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
// ChatGPT records saved before 1.2.2 may still carry ChatGPT's UI markup; clean
// their text for display (cached per record object).
const cleanedViews = new WeakMap();
function cleanedView(c) {
  if (c.platform !== "chatgpt") return c;
  let v = cleanedViews.get(c);
  if (!v) {
    v = { ...c, messages: (c.messages || []).map((m) => (m.role === "user" ? m : { ...m, text: CAMParsers.cleanChatGPTMarkup(m.text) })) };
    cleanedViews.set(c, v);
  }
  return v;
}

function renderMessages(c) {
  return (c.messages || [])
    .map((m,i) => {
      const step = CAMParsers.messageStep(m);
      if (step != null) return step ? `<div class="step">${ICON.step}<em>${esc(step)}</em></div>` : "";
      const who = m.role === "assistant" ? `<span class="dot ${esc(c.platform)}"></span>${esc(CAMParsers.assistantName(c.platform))}` : "You";
      const t = msgTime(m.time);
      // Markdown-render the message body (renderer escapes HTML internally).
      const text = c.platform === "chatgpt" && m.role !== "user" ? CAMParsers.cleanChatGPTMarkup(m.text) : m.text;
      const body = text ? `<div class="bubble"><div class="txt md">${AnamneMD.renderMarkdown(text)}</div></div>` : "";
      const fids = (m.images || []).join(",");
      const imgs = fids ? `<div class="msgimgs" data-imgs="${esc(fids)}"></div>` : "";
      return `<div data-index="${i}" class="msg ${esc(m.role)}"><div class="who">${who}${t ? ` <span class="wt">· ${t}</span>` : ""}</div>${body}${imgs}</div>`;
    })
    .join("");
}

// ---------- mutations ----------
async function moveConv(convId, folderId) {
  await AnamneDB.updateConversation(convId, { folderId: folderId || null });
  await load();
}
async function deleteConv(convId) {
  if (!confirm("Delete this conversation from the archive? (Your synced Obsidian file is not touched.)")) return;
  await AnamneDB.deleteConversation(convId);
  if (state.selectedId === convId) state.selectedId = null;
  await load();
}
async function addTag(convId, raw) {
  const tag = (raw || "").trim().toLowerCase().replace(/\s+/g, "-");
  if (!tag) return;
  const c = state.convs.find((x) => x.id === convId);
  const tags = Array.from(new Set([...(c.tags || []), tag]));
  await AnamneDB.updateConversation(convId, { tags, exportVersion: crypto.randomUUID() });
  await load();
}
async function removeTag(convId, tag) {
  const c = state.convs.find((x) => x.id === convId);
  const tags = (c.tags || []).filter((t) => t !== tag);
  await AnamneDB.updateConversation(convId, { tags, exportVersion: crypto.randomUUID() });
  await load();
}
async function createFolder() {
  const name = prompt("Folder name:");
  if (!name || !name.trim()) return;
  const parentId =
    state.folderSel !== "all" && state.folderSel !== "unfiled" ? state.folderSel : null;
  await AnamneDB.putFolder({ id: crypto.randomUUID(), name: name.trim(), parentId });
  await load();
}
async function renameFolder(id) {
  const f = state.folders.find((x) => x.id === id);
  if (!f) return;
  const name = prompt("Rename folder:", f.name);
  if (!name || !name.trim()) return;
  await AnamneDB.putFolder({ ...f, name: name.trim() });
  await load();
}
async function deleteFolder(id) {
  const f = state.folders.find((x) => x.id === id);
  if (!f) return;
  if (!confirm(`Delete folder "${f.name}"? Its conversations and subfolders move up to its parent.`)) return;
  const parent = f.parentId || null;
  for (const child of state.folders.filter((x) => x.parentId === id))
    await AnamneDB.putFolder({ ...child, parentId: parent });
  for (const c of state.convs.filter((c) => c.folderId === id))
    await AnamneDB.updateConversation(c.id, { folderId: parent });
  await AnamneDB.deleteFolderRecord(id);
  if (state.folderSel === id) state.folderSel = parent || "all";
  await load();
}

// ---------- boot ----------
$("newFolder").onclick = createFolder;
$("search").addEventListener("input", (e) => {
  state.query = e.target.value;
  $("list").scrollTop=0;
  requestSearch();
});

// Keyboard nav: "/" focus search, ↑/↓ move selection, Enter open, Esc clear.
document.addEventListener("keydown", (e) => {
  if(document.querySelector("dialog[open]"))return;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName);
  if (e.key === "/" && !typing) {
    e.preventDefault();
    const layout=document.querySelector(".layout");
    if(layout.classList.contains("reading"))$("reading").click();
    if(layout.classList.contains("collapsed"))$("panel").click();
    $("search").focus();return;
  }
  if (e.key === "Escape") {
    if (typing) { document.activeElement.blur(); return; }
    if (state.checked.size) { state.checked.clear(); renderList(); }
    else if(document.querySelector(".layout.reading"))$("reading").click();
    return;
  }
  if (typing) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    const list = filtered();
    if (!list.length) return;
    e.preventDefault();
    const idx = list.findIndex((c) => c.id === state.selectedId);
    const next = e.key === "ArrowDown"
      ? Math.min(list.length - 1, idx + 1)
      : Math.max(0, idx < 0 ? 0 : idx - 1);
    state.selectedId = list[next].id;
    if (next<windowStart || next>=windowStart+20) $("list").scrollTop=next*106;
    renderList();
    renderReader();
    const sel = document.querySelector(".card.sel");
    if (sel) sel.scrollIntoView({ block: "nearest" });
  }
});

async function exportAll() {
  const btn=$("exportAll"), label=btn.innerHTML;
  const abort=new AbortController();
  btn.disabled=true;
  $("cancelExport").hidden=false;
  $("cancelExport").onclick=()=>abort.abort();
  try {
    const missing=await Transfer.save(false,null,(n,total)=>btn.textContent="Exporting "+n+"/"+total,abort.signal);
    if (missing) alert("Markdown exported. Missing images: "+missing);
  } catch(e) { if(e.name!=="AbortError") alert(e.message); }
  finally { btn.disabled=false; btn.innerHTML=label; $("cancelExport").hidden=true; }
}
const exportBtn = document.getElementById("exportAll");
exportBtn.innerHTML = ICON.download + "Export all";
exportBtn.onclick = exportAll;
$("newFolder").innerHTML = ICON.plus;
$("searchwrap").insertAdjacentHTML("afterbegin", ICON.search);

// Theme toggle; the choice is shared with the popup through localStorage.
(function initThemeToggle() {
  const btn = $("themebtn");
  const isDark = () => document.documentElement.getAttribute("data-theme") === "dark";
  const paint = () => {
    btn.innerHTML = isDark() ? ICON.sun : ICON.moon;
    btn.title = isDark() ? "Switch to light mode" : "Switch to dark mode";
  };
  btn.onclick = () => {
    const next = isDark() ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem("anamne-theme", next); chrome.storage.local.set({theme:next}); } catch (e) {}
    paint();
  };
  addEventListener("storage",paint);
  paint();
})();

let worker,sequence=0,dirty=true;
function requestSearch(reset=false) {
  $("filters").setAttribute("aria-pressed",!!state.semantic);
  dirty ||= reset;
  sequence++;
  if (!state.query.trim()) {
    state.hits=null;
    $("searchStatus").textContent="";
    renderAll(); return;
  }
  $("searchStatus").textContent="Searching…";
  worker ||= new Worker("search-worker.js");
  worker.onmessage=({data})=>{
    if (data.seq!==sequence) return;
    $("searchStatus").textContent=data.error||"";
    state.hits=new Map((data.hits||[]).map((id,i)=>[id,i]));
    const list=filtered();
    if (!list.some(c=>c.id===state.selectedId)) state.selectedId=list[0]?.id;
    $("list").scrollTop=0; renderAll();
  };
  worker.postMessage({query:state.query,reset:dirty,seq:sequence,semantic:state.semantic});
  dirty=false;
}
$("list").addEventListener("scroll",()=>{
  const start=Math.max(0,Math.floor($("list").scrollTop/106)-6);
  if (Math.abs(start-windowStart)>=4) renderList(true);
});

$("savedOnly").onclick=()=>{
  state.savedOnly=!state.savedOnly;
  $("savedOnly").setAttribute("aria-pressed",String(state.savedOnly));
  state.selectedId=filtered()[0]?.id; $("list").scrollTop=0; renderAll();
};
function control(parent,label,fn) {
  const b=document.createElement("button");
  b.textContent=label;
  b.onclick=async ()=>{
    try { await fn(); } catch(e) {setStatus(e.message,"bad");}
  };
  parent.append(b);
  return b;
}
async function savedSearches() {
  const {queries=[]}=await chrome.storage.local.get("queries");
  $("queries").replaceChildren();
  queries.forEach(query=>{
    const row=document.createElement("div"); $("queries").append(row);
    control(row,query,()=>{state.query=$("search").value=query; requestSearch();});
    control(row,"×",async ()=>{
      await chrome.storage.local.set({queries:queries.filter(q=>q!==query)}); savedSearches();
    }).title="Remove saved search";
  });
  $("saveQuery").onclick=async ()=>{
    if (!state.query.trim()) return;
    await chrome.storage.local.set({queries:[...new Set([...queries,state.query])]}); savedSearches();
  };
}
function wireMessages(c) {
  $("exclude").onclick=async ()=>{
    if (!confirm("Skip future captures of this conversation? The archived copy will remain until you delete it.")) return;
    const {excluded=[]}=await chrome.storage.local.get("excluded");
    await chrome.storage.local.set({excluded:[...new Set([...excluded,c.id])]}); setStatus("Excluded","ok");
  };
  $("relate").onclick=async ()=>{
    const title=prompt("Enter a unique part of another conversation’s title");
    if (!title) return;
    const matches=state.convs.filter(x=>x.id!==c.id && x.title.toLowerCase().includes(title.toLowerCase()));
    if (matches.length!==1) return setStatus("Found "+matches.length+" matches. Try a more specific title.","bad");
    await AnamneDB.updateConversation(c.id,{related:[...new Set([...(c.related||[]),matches[0].id])]});
    await load();
  };
  for (const id of c.related||[]) {
    const linked=state.convs.find(x=>x.id===id);
    if (linked) control($("relations"),linked.title,()=>{$("recent").click();state.selectedId=id;renderAll();});
    control($("relations"),"×",async ()=>{
      await AnamneDB.updateConversation(c.id,{related:c.related.filter(x=>x!==id)}); await load();
    }).title="Remove link";
  }
  const q=Query.parse(state.query), hits=[];
  for (const el of document.querySelectorAll(".msg[data-index]")) {
    const i=+el.dataset.index, m=c.messages[i];
    const key=m.id?"id:"+m.id:"turn:"+m.role+":"+(m.time??i)+":"+AnamneZip.crc32(new TextEncoder().encode(m.text));
    const rec=c.saved?.[key]||{text:m.text,role:m.role};
    if (state.savedOnly && !rec.star) {el.hidden=true; el.style.display="none"; continue;}
    const actions=document.createElement("div"); actions.className="actions"; el.append(actions);
    const change=async patch=>{
      const saved={...c.saved,[key]:{...rec,...patch}};
      if (!saved[key].star && !saved[key].note) delete saved[key];
      await AnamneDB.updateConversation(c.id,{saved}); await load();
    };
    UI.label(control(actions,"",()=>change({star:!rec.star})),"star",rec.star?"Unsave message":"Save message").setAttribute("aria-pressed",!!rec.star);
    const menu=document.createElement("div");
    control(actions,"Copy Markdown",async ()=>{await navigator.clipboard.writeText(m.text);setStatus("Copied","ok");});
    control(menu,"Note",()=>{
      const note=prompt("Personal note",rec.note||"");
      if (note!==null) return change({note});
    });
    control(menu,"Save prompt",async ()=>{
      const title=prompt("Prompt title",m.text.slice(0,48));
      if (!title) return;
      await AnamneDB.putPrompt({id:crypto.randomUUID(),title,body:m.text,tags:[],createdAt:Date.now(),updatedAt:Date.now(),useCount:0});
      setStatus("Saved to Prompts","ok");
    });
    control(menu,"Export .md",()=>{
      const a=document.createElement("a");
      a.download=CAMParsers.vaultFilename(c).replace(/\.md$/," - "+(i+1)+".md");
      a.href=URL.createObjectURL(new Blob([m.text+"\n\n"+(rec.note||"")],{type:"text/markdown"}));
      a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    });
    UI.label(actions.lastChild,"copy","Copy Markdown");
    const more=UI.label(control(actions,"",()=>UI.menu(more,[...menu.children].map(b=>[b.textContent,()=>b.click()]))),"more","Message actions");
    if (rec.note) {
      const note=document.createElement("div"); note.className="personal"; note.textContent=rec.note; el.append(note);
    }
    if (q.fields.from && m.role!==(["me","user"].includes(q.fields.from[0])?"user":"assistant")) continue;
    if (!q.terms.length) continue;
    const body=el.querySelector(".txt");
    if (!body) continue;
    const walker=document.createTreeWalker(body,NodeFilter.SHOW_TEXT), nodes=[];
    while (walker.nextNode()) if(!walker.currentNode.parentElement.closest("button")) nodes.push(walker.currentNode);
    const pattern=new RegExp(q.terms.map(t=>t.replace(/[.*+?^\x24{}()|[\]\\]/g,"\\$&")).join("|"),"gi");
    for (const node of nodes) {
      const fragment=document.createDocumentFragment(); let end=0;
      for (const match of node.data.matchAll(pattern)) {
        const mark=document.createElement("mark"); mark.textContent=match[0]; hits.push(mark);
        fragment.append(node.data.slice(end,match.index),mark); end=match.index+match[0].length;
      }
      if (end) {fragment.append(node.data.slice(end)); node.replaceWith(fragment);}
    }
  }
  if (hits.length) {
    let at=0;
    const nav=$("matchNav"), counter=document.createElement("span");
    nav.append(counter);
    const jump=n=>{
      hits[at].style.outline="";
      at=(at+n+hits.length)%hits.length;
      counter.textContent=(at+1)+"/"+hits.length+" ";
      hits[at].style.outline="2px solid var(--blue)";
      hits[at].scrollIntoView({block:"center"});
    };
    control(nav,"↑",()=>jump(-1)).title="Previous match";
    control(nav,"↓",()=>jump(1)).title="Next match"; jump(0);
  }
}
applyUrlParams();
bootArchive();
savedSearches();
load().then(()=>{
  $("list").scrollTop=Math.max(0,filtered().findIndex(c=>c.id===state.selectedId)*106-160);
});
