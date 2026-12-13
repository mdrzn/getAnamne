// Service worker. Receives capture payloads from the bridge, parses them with the
// shared parsers and stores normalized conversations in IndexedDB (via db.js).
// Parse failures go to this worker's console.
importScripts("config.js", "db.js", "parsers.js", "platforms.js","obsidian.js","zip.js","transfer.js");

// Verbose progress logging — only in DEV builds. Real failures use console.warn so they
// stay visible in store builds for support diagnostics.
const dlog = (...a) => { if (self.ANAMNE_CONFIG && self.ANAMNE_CONFIG.DEV) console.log(...a); };

// Up to 1.2.3 a request log and raw bodies were kept in chrome.storage for the
// popup's Diagnostics view. Drop them on update.
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.remove(["cam_seen", ...["chatgpt", "claude", "gemini", "perplexity", "grok", "deepseek"].map((p) => "cam_lastbody_" + p)]);
});

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (!msg || msg.from !== "cam" || !msg.payload) return;
  const p = msg.payload;
  if (p.type === "capture") handleCapture(p, sender).catch(e=>console.warn("[Anamne]",e.message));
  else if (p.type === "error" && p.platform) status(p.platform,false);
});

// Prompt-library picker (content script) requests — content scripts run in the
// page origin and can't read the extension's IndexedDB, so we serve it here.
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.from !== "anamne-picker") return;
  if (msg.action === "getPrompts") {
    self.AnamneDB.getAllPrompts()
      .then((prompts) => sendResponse({ ok: true, prompts: prompts || [] }))
      .catch((e) => sendResponse({ ok: false, error: String(e) }));
    return true; // keep channel open for async sendResponse
  }
  if (msg.action === "recordUse" && msg.id) {
    self.AnamneDB.recordPromptUse(msg.id).then(() => sendResponse({ ok: true })).catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (msg.action === "openManager") {
    chrome.tabs.create({ url: chrome.runtime.getURL("prompts.html") });
  }
});

// platform id → parser on CAMParsers
const PARSERS = {
  chatgpt: "parseChatGPT", claude: "parseClaude", deepseek: "parseDeepSeek",
  grok: "parseGrok", perplexity: "parsePerplexity", gemini: "parseGemini",
};

async function status(platform,ok) {
  if (!Object.hasOwn(PARSERS,platform)) return;
  await chrome.storage.local.set({["status_"+platform]:{ok,at:Date.now()}});
}
async function handleCapture(p, sender) {
  const {settings={},pause=0,excluded=[]}=await chrome.storage.local.get(["settings","pause","excluded"]);
  if (!Object.hasOwn(PARSERS,p.platform) || pause>Date.now() || settings.disabled?.includes(p.platform)) return;
  if (settings.temporary!==false && (/temporary-chat=true/.test(sender.url||"") ||
      /"(?:is_temporary|is_temporary_chat|history_and_training_disabled)"\s*:\s*true/.test(p.body))) return;
  if (p.kind === "stream") {
    // As of 2026, the streaming POST only returns a handoff envelope — the actual
    // reply streams over a separate SSE/WebSocket channel. No content to store; the
    // full-conversation GET (on load/refresh) is the clean source of truth.
    return;
  }
  let conv = null;
  try {
    const fnName = PARSERS[p.platform];
    if (fnName && self.CAMParsers[fnName]) conv = self.CAMParsers[fnName](p.body, p.url);
  } catch (e) {
    return status(p.platform,false);
  }
  if (!conv) {
    // Gemini fans out dozens of batchexecute calls; only hNvQHb carries the
    // conversation, so only a miss there is worth logging.
    if (p.platform === "gemini" && !/rpcids=hNvQHb/.test(p.url)) return;
    return status(p.platform,false);
  }
  try {
    if (excluded.includes(conv.id)) return;
    if (settings.images===false) for (const m of conv.messages) delete m.images;
    if (typeof conv.id!=="string") conv.id=String(conv.id);
    await self.AnamneDB.saveCapture({ ...conv, capturedAt: Date.now() });
    await status(p.platform,true);
    await updateBadge();
    if (sender.tab?.id!=null) {
      const tabId=sender.tab.id;
      chrome.action.setBadgeText({tabId,text:"✓"}).catch(()=>{});
      setTimeout(()=>chrome.action.setBadgeText({tabId,text:null}).catch(()=>{}),2000);
    }
    if (settings.images===false) return;
  } catch (e) {
    return status(p.platform,false);
  }
  // Also capture images. ChatGPT bytes are fetched by the content script (the
  // download needs the page session); Gemini's image URLs are public, so the
  // background fetches them directly.
  try {
    const tabId = sender && sender.tab && sender.tab.id;
    if (p.platform === "chatgpt" || p.platform === "gemini") {
      if (capturingConvs.has(conv.id)) dlog("[anamne] images already in progress for", conv.id);
      else {
        capturingConvs.add(conv.id);
        setTimeout(() => capturingConvs.delete(conv.id), 120000); // clear after the batch window
        if (p.platform === "chatgpt" && tabId != null) await captureChatGPTImages(p.body, conv.id, tabId);
        else if (p.platform === "gemini") await captureGeminiImages(p.body, conv.id);
      }
    }
  } catch (e) { console.warn("[anamne] image capture failed:", e); }
}

// --- Image capture (ChatGPT) -------------------------------------------------
function sendToTab(tabId, msg) {
  return new Promise((resolve) => {
    try { chrome.tabs.sendMessage(tabId, msg, (resp) => { void chrome.runtime.lastError; resolve(resp); }); }
    catch (_) { resolve(null); }
  });
}
function b64ToBlob(b64, mime) {
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime || "application/octet-stream" });
}
const capturingConvs = new Set(); // guard against the double conversation-GET on load

// Gemini: image URLs are public lh3 links embedded in the captured payload, so we
// fetch the bytes straight from the background (no page session needed).
async function captureGeminiImages(body, convId) {
  const assets = self.CAMParsers.geminiImageAssets(body);
  dlog("[anamne] gemini images: found", assets.length, "for conv", convId);
  if (!assets.length) return;
  const images = assets.map((a) => ({ fileId: a.fileId, filename: a.filename, mime: a.mime, width: a.width, height: a.height }));
  await self.AnamneDB.updateConversation(convId, { images, exportVersion: crypto.randomUUID() });
  for (const a of assets) {
    // Skip only if we already have a *valid* (non-placeholder) image; re-fetch tiny/corrupt ones.
    const existing = await self.AnamneDB.getAsset(a.fileId);
    if (existing && existing.size >= GEMINI_MIN_IMG_BYTES) continue;
    const bytes = await fetchGeminiImage(a);
    if (!bytes) continue;
    try {
      await self.AnamneDB.storeAsset({ id: a.fileId, mime: a.mime, bytes, size: bytes.size, filename: a.filename, width: a.width, height: a.height, capturedAt: Date.now() },convId);
      dlog("[anamne] stored gemini image", a.fileId, Math.round(bytes.size / 1024) + "KB");
    } catch (e) { console.warn("[anamne] gemini image fail", a.fileId, e); }
  }
}

// These lh3 URLs need the user's Google cookies — the page's <img> loads carry them, and
// a cookieless fetch only gets whichever images happen to be publicly cached (the rest
// come back as a ~600B placeholder). We fetch WITH credentials: because both lh3 hosts
// (googleusercontent.com AND the redirect target lh3.google.com) are in host_permissions,
// the extension fetch bypasses CORS *and* sends cookies, authorizing every image like the
// page does. We append the Gemini UI's own `=s<size>-rj?alr=yes` form (asking a large size
// first so originals stay full-res, falling back to the proven s1024); bytes come as JPEG.
// A wrong/oversized request can still 200 with a tiny placeholder, so we reject anything
// implausibly small and let the next suffix try.
const GEMINI_IMG_SUFFIXES = ["=s4096-rj?alr=yes", "=s1024-rj?alr=yes"];
const GEMINI_MIN_IMG_BYTES = 2048;
async function fetchGeminiImage(a) {
  let lastInfo = "";
  for (const suf of GEMINI_IMG_SUFFIXES) {
    try {
      const r = await fetchImageOrResolve(a.url + suf, 0);
      if (r && r.blob) return r.blob;
      if (r) lastInfo = r.info;
    } catch (e) { console.warn("[anamne] gemini fetch error", a.fileId, suf, e.message); }
  }
  console.warn("[anamne] gemini image rejected", a.fileId, lastInfo || "(no response)");
  return null;
}

// Fetch a Gemini image URL. The `/gg/...=s..-rj?alr=yes` endpoint usually doesn't return
// bytes directly — it returns a tiny text body carrying the next URL in a redirect CHAIN
// (`/gg/…` → `/rd-gg/…` → `/rd-gg/…` → image bytes), which the page's <img> follows
// transparently. So if the response isn't a real image, we read the small body, extract
// the lh3 URL from it, and follow it — up to a few hops. Returns {blob} on success or
// {info} describing the failure (for logging).
async function fetchImageOrResolve(url, depth) {
  const resp = await fetch(url, { credentials: "include" });
  if (!resp.ok) return { info: "http_" + resp.status };
  const ct = resp.headers.get("content-type") || "";
  const buf = await resp.arrayBuffer();
  if (/^image\//.test(ct) && buf.byteLength >= GEMINI_MIN_IMG_BYTES) {
    return { blob: new Blob([buf], { type: ct }) };
  }
  // Not image bytes — follow the next URL in the redirect chain out of the (small) body.
  const text = buf.byteLength < 16384 ? new TextDecoder().decode(buf) : "";
  if (self.ANAMNE_CONFIG && self.ANAMNE_CONFIG.DEV) {
    console.log(`[anamne] gemini non-image body (depth ${depth}, ${ct}, ${buf.byteLength}B) for ${url.slice(0, 80)}…\n`, text.slice(0, 600));
  }
  if (depth < 3 && text) {
    const m = text.match(/https:\/\/lh3\.google(?:usercontent)?\.com\/[^\s"'<>\\]+/);
    if (m && m[0] !== url) return fetchImageOrResolve(m[0], depth + 1);
    return { info: ct + " " + buf.byteLength + "B, no new url in body: " + text.slice(0, 120) };
  }
  return { info: ct + " " + buf.byteLength + "B (not an image)" };
}

async function captureChatGPTImages(body, convId, tabId) {
  let obj;
  try { obj = JSON.parse(body); } catch (_) { return; }
  const assets = self.CAMParsers.chatGPTImageAssets(obj);
  dlog("[anamne] captureImages: found", assets.length, "image asset(s) for conv", convId);
  if (!assets.length) return;
  // Attach refs immediately so the archive + Obsidian know about the images even
  // before (or if) the bytes arrive.
  const images = assets.map((a) => ({ fileId: a.fileId, filename: a.filename, mime: a.mime, width: a.width, height: a.height }));
  await self.AnamneDB.updateConversation(convId, { images, exportVersion: crypto.randomUUID() });
  // Only fetch ones we don't already have; the page streams results back to the
  // "anamne-img-result" listener, which stores them one-by-one.
  const need = [];
  for (const a of assets) if (!(await self.AnamneDB.hasAsset(a.fileId))) need.push(a);
  dlog("[anamne] captureImages: requesting", need.length, "of", assets.length, "(rest already stored)");
  if (need.length) {
    sendToTab(tabId, {
      from: "anamne-img", action: "fetchAssets", conversationId: convId,
      assets: need.map((a) => ({ fileId: a.fileId, mime: a.mime, filename: a.filename, width: a.width, height: a.height })),
    });
  }
}

// Store each image the content script streams back (it carries its own metadata, so
// no server-worker state is needed across restarts).
chrome.runtime.onMessage.addListener((msg) => {
  if (!msg || msg.from !== "anamne-img-result") return;
  if (msg.done) {
    capturingConvs.delete(msg.conversationId);
    dlog("[anamne] image batch done:", msg.ok, "ok,", msg.fail, "failed");
    return;
  }
  if (!msg.ok || !msg.b64) { console.warn("[anamne] image FAIL", msg.fileId, msg.error); return; }
  const bytes = b64ToBlob(msg.b64, msg.mime);
  self.AnamneDB.storeAsset({
    id: msg.fileId, mime: msg.mime, bytes, size: bytes.size,
    filename: msg.filename, width: msg.width, height: msg.height, capturedAt: Date.now(),
  },msg.conversationId)
    .catch((e) => console.warn("[anamne] store failed", msg.fileId, e));
});

// Toolbar badge: the captured-conversation count. (Auto-sync to Obsidian runs in
// the popup on open — MV3 can't reliably write to a local folder from the
// background — so there's no background-sync state to surface here.)
async function updateBadge() {
  try {
    const n = await self.AnamneDB.countConversations();
    chrome.action.setBadgeText({ text: n ? (n > 99 ? "99+" : String(n)) : "" });
    chrome.action.setBadgeBackgroundColor({ color: "#16a34a" });
  } catch (_) {}
}
chrome.runtime.onStartup.addListener(updateBadge);
chrome.runtime.onInstalled.addListener(updateBadge);

// 1.2.0 removed billing and cloud sync. Drop what those left in local storage on
// earlier installs (sign-in token, wrapped key, sync state, payment-library cache).
chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason !== "update") return;
  chrome.storage.local.remove([
    "cloud_token", "cloud_email", "cloud_dek", "cloud_sync_state", "cloud_last_backup", "cloud_pending_id",
    "pro_dev_override", "extensionpay_user", "extensionpay_api_key", "extensionpay_installed_at",
  ]).catch(() => {});
  chrome.storage.sync.remove(["extensionpay_api_key", "extensionpay_installed_at", "extensionpay_user"]).catch(() => {});
});

// Expiration is opt-in. Run at startup and when Chrome wakes the worker.
async function maintain() {
  const {settings={}}=await chrome.storage.local.get("settings");
  if ([30,90,365].includes(settings.days)) {
    const cutoff=Date.now()-settings.days*86400000;
    const ids=(await AnamneDB.summaries()).filter(c=>c.capturedAt<cutoff).map(c=>c.id);
    if (ids.length) { await AnamneDB.deleteMany(ids); await updateBadge(); }
  }
}
chrome.runtime.onInstalled.addListener(async ()=>{
  // Older unreferenced images can be reviewed and cleaned in Settings.
  await chrome.storage.local.remove("cam_synced");
});
chrome.runtime.onStartup.addListener(maintain);
async function daily() {
  const {settings={}}=await chrome.storage.local.get("settings");
  const directory=await AnamneDB.kvGet("backup_dir");
  if (directory) {
    try {
      if (!await Obsidian.hasPermission(directory)) throw Error("Choose the folder again to grant access");
      await Transfer.save(true,directory);
      await chrome.storage.local.set({lastBackup:"Saved "+new Date().toLocaleString()});
    } catch(e) { await chrome.storage.local.set({lastBackup:"Backup failed: "+e.message}); }
  }
  if (settings.auto && await Obsidian.getVaultHandle()) {
    try {
      const r=await Obsidian.syncAllNew(await AnamneDB.summaries(),false,true);
      await chrome.storage.local.set({lastSync:r.errors[0]?.message || "Checked "+new Date().toLocaleString()});
    } catch(e) { await chrome.storage.local.set({lastSync:e.message}); }
  }
  await maintain();
}
chrome.alarms.onAlarm.addListener(a=>{ if (a.name==="maintenance") daily(); });
chrome.alarms.get("maintenance").then(a=>{ if (!a) chrome.alarms.create("maintenance",{periodInMinutes:1440}); });
chrome.runtime.onMessage.addListener(msg=>{ if(msg?.action==="refreshBadge") updateBadge(); });
