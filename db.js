// Shared IndexedDB layer for Anamne. Loaded by the service worker
// (importScripts), the popup, and the archive page — so there is exactly one
// database, opened at one version, with no conflicting upgrade races.
//
// Stores:
//   kv            — misc key/value (Obsidian vault handle, etc.)
//   conversations — keyPath "id"; captured + normalized conversations, plus the
//                   user's organization fields (folderId, tags)
//   folders       — keyPath "id"; { id, name, parentId }
(function (root) {
  "use strict";
  const DB_NAME = "anamne";
  const DB_VERSION = 6;
  const META = "summaries";
  const KV = "kv";
  const CONV = "conversations";
  const FOLDERS = "folders";
  const PROMPTS = "prompts";
  const ASSETS = "assets"; // captured image bytes, keyed by content hash

  let dbPromise = null;
  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(KV)) db.createObjectStore(KV);
        if (!db.objectStoreNames.contains(CONV)) db.createObjectStore(CONV, { keyPath: "id" });
        if (!db.objectStoreNames.contains(FOLDERS)) db.createObjectStore(FOLDERS, { keyPath: "id" });
        if (!db.objectStoreNames.contains(PROMPTS)) db.createObjectStore(PROMPTS, { keyPath: "id" });
        {
          const meta = db.objectStoreNames.contains(META) ? req.transaction.objectStore(META) : db.createObjectStore(META, {keyPath:"id"});
          if (!meta.indexNames.contains("files")) meta.createIndex("files", "files", {multiEntry:true});
          const scan = req.transaction.objectStore(CONV).openCursor();
          scan.onsuccess = () => {
            const row = scan.result;
            if (row) { meta.put(summary(row.value)); row.continue(); }
          };
        }
        if (!db.objectStoreNames.contains(ASSETS)) db.createObjectStore(ASSETS, { keyPath: "id" });
      };
      req.onsuccess = () => {
        req.result.onversionchange = () => { req.result.close(); dbPromise = null; };
        resolve(req.result);
      };
      req.onblocked = () => {
        if (root.document) {
          const banner=document.createElement("p");
          banner.setAttribute("role","alert");
          banner.textContent="Close older Anamne tabs and reload the extension to finish the archive upgrade.";
          root.document.body.prepend(banner);
          req.addEventListener("success",()=>banner.remove());
        }
      };
      req.onerror = () => { dbPromise=null; reject(req.error); };
    });
    return dbPromise;
  }

  function reqP(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  // Single-request helper (one op per transaction — safe from auto-commit gaps).
  async function op(store, mode, run) {
    if (mode==="readwrite") return write([store],s=>reqP(run(s)));
    const db = await openDB();
    const tx = db.transaction(store, mode);
    return reqP(run(tx.objectStore(store)));
  }

  // --- kv ---
  const kvGet = (key) => op(KV, "readonly", (s) => s.get(key));
  const kvSet = (key, val) => op(KV, "readwrite", (s) => s.put(val, key));
  const kvDel = (key) => op(KV, "readwrite", (s) => s.delete(key));

  // --- conversations ---
  const getConversation = (id) => op(CONV, "readonly", (s) => s.get(id));
  const getAllConversations = () => op(CONV, "readonly", (s) => s.getAll());
  const countConversations = () => op(CONV, "readonly", (s) => s.count());
  function summary(c) {
    return {id:c.id, platform:c.platform, title:c.title, capturedAt:c.capturedAt,
      exportVersion:c.exportVersion, folderId:c.folderId, tags:c.tags || [],
      starred:Object.values(c.saved||{}).some(v=>v.star), files:(c.images || []).map(x => x.fileId)};
  }
  const summaries = () => op(META, "readonly", s => s.getAll());
  // Only await IndexedDB requests inside this callback. Resolve after COMMIT.
  async function write(stores, fn) {
    const db = await openDB();
    const tx = db.transaction(stores, "readwrite");
    const done = new Promise((resolve,reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error || Error("Write cancelled"));
    });
    try {
      const result = await fn(...stores.map(k => tx.objectStore(k)));
      await done;
      return result;
    } catch (e) {
      try { tx.abort(); } catch {}
      await done.catch(() => {});
      throw e;
    }
  }
  async function removeUnused(meta, assets, ids) {
    let removed = 0;
    for (const id of new Set(ids)) {
      if (!await reqP(meta.index("files").count(id))) { assets.delete(id); removed++; }
    }
    return removed;
  }
  const pruneAssets = () => write([META,ASSETS], async (meta,assets) =>
    removeUnused(meta,assets,await reqP(assets.getAllKeys())));
  const deleteMany = ids => write([CONV,META,ASSETS,KV],async (rows,meta,assets,kv) => {
    const files = [];
    for (const id of ids) {
      const old = await reqP(meta.get(id));
      files.push(...(old?.files || []));
      rows.delete(id); meta.delete(id);
    }
    await removeUnused(meta,assets,files);
    const index = await reqP(kv.get("vaultIndex")) || {};
    for (const id of ids) delete index[id];
    kv.put(index,"vaultIndex");
  });
  const deleteConversation = id => deleteMany([id]);
  const clearConversations = async () => deleteMany((await summaries()).map(c=>c.id));
  const storeAsset = (asset,id) => write([CONV,META,ASSETS],async (rows,meta,assets) => {
    const c = await reqP(rows.get(id));
    if (!c?.images?.some(a=>a.fileId===asset.id)) return false;
    assets.put(asset);
    c.exportVersion = crypto.randomUUID();
    rows.put(c); meta.put(summary(c));
    return true;
  });
  function mutate(id, build) {
    return write([CONV,META,ASSETS],async (rows,meta,assets) => {
      const prev = await reqP(rows.get(id));
      const next = build(prev);
      if (!next || next === prev) return next;
      next.exportVersion = crypto.randomUUID();
      rows.put(next); meta.put(summary(next));
      if (prev?.images?.length) await removeUnused(meta,assets,summary(prev).files);
      return next;
    });
  }
  function saveCapture(conv) {
    return mutate(conv.id, prev => {
      if (prev && prev.platform !== conv.platform) throw Error("Conversation ID conflict");
      const messages = prev && ["chatgpt","gemini"].includes(conv.platform) && root.CAMParsers
        ? root.CAMParsers.mergeMessages(prev.messages,conv.messages) : conv.messages;
      const images = conv.images?.length ? conv.images : prev?.images || [];
      if (prev && prev.title === conv.title && JSON.stringify([messages,images]) === JSON.stringify([prev.messages,prev.images])) return prev;
      return {...prev,...conv,messages,images,capturedAt:conv.capturedAt || Date.now(),
        firstCapturedAt:prev?.firstCapturedAt || Date.now(),folderId:prev?.folderId ?? conv.folderId ?? null,
        tags:prev?.tags || conv.tags || []};
    });
  }
  function updateConversation(id, patch) {
    return mutate(id,prev => {
      if (!prev) return null;
      if (patch.images) {
        const files = new Map((prev.images || []).map(a=>[a.fileId,a]));
        for (const a of patch.images) files.set(a.fileId,a);
        patch = {...patch,images:[...files.values()]};
      }
      if (Object.keys(patch).filter(k=>k!=="exportVersion").every(k=>JSON.stringify(prev[k])===JSON.stringify(patch[k]))) return prev;
      return {...prev,...patch};
    });
  }
  // Existing local records always win. All additions commit together.
  function mergeArchive(data) {
    return write([CONV,META,FOLDERS,PROMPTS,ASSETS],async (rows,meta,folders,prompts,assets) => {
      let count = 0;
      for (const [store,items] of [[folders,data.folders],[prompts,data.prompts],[assets,data.assets]]) {
        for (const item of items || []) if (!await reqP(store.count(item.id))) store.add(item);
      }
      for (const c of data.conversations) {
        if (await reqP(meta.count(c.id))) continue;
        c.exportVersion = crypto.randomUUID();
        rows.add(c); meta.add(summary(c)); count++;
      }
      return count;
    });
  }
  async function snapshot() {
    const db = await openDB();
    const tx = db.transaction([CONV,FOLDERS,PROMPTS,ASSETS]);
    const [conversations,folders,prompts,assets] = await Promise.all([CONV,FOLDERS,PROMPTS,ASSETS].map(k=>reqP(tx.objectStore(k).getAll())));
    return {conversations,folders,prompts,assets};
  }
  // --- folders ---
  const getAllFolders = () => op(FOLDERS, "readonly", (s) => s.getAll());
  async function putFolder(folder) {
    await op(FOLDERS,"readwrite",s=>s.put(folder));
    const idx=await kvGet("vaultIndex");
    if (idx && Object.values(idx).some(rec=>rec.layout?.includes("{{folder}}"))) {
      for (const rec of Object.values(idx)) rec.version=null;
      await kvSet("vaultIndex",idx);
    }
  }
  const deleteFolderRecord = (id) => op(FOLDERS, "readwrite", (s) => s.delete(id));

  // --- prompts ---
  const getAllPrompts = () => op(PROMPTS, "readonly", (s) => s.getAll());
  const getPrompt = (id) => op(PROMPTS, "readonly", (s) => s.get(id));
  const putPrompt = (prompt) => op(PROMPTS, "readwrite", (s) => s.put(prompt));
  const deletePrompt = (id) => op(PROMPTS, "readwrite", (s) => s.delete(id));
  // Increment a prompt's useCount in one transaction (called when inserted).
  async function recordPromptUse(id) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(PROMPTS, "readwrite");
      const s = tx.objectStore(PROMPTS);
      const get = s.get(id);
      get.onsuccess = () => {
        if (!get.result) return resolve(null);
        const merged = { ...get.result, useCount: (get.result.useCount || 0) + 1 };
        const put = s.put(merged);
        put.onsuccess = () => resolve(merged);
        put.onerror = () => reject(put.error);
      };
      get.onerror = () => reject(get.error);
    });
  }

  // --- assets (image bytes) --- keyed by content hash so identical images
  // (reused across messages/conversations) are stored once.
  const getAsset = (id) => op(ASSETS, "readonly", (s) => s.get(id));
  const putAsset = (asset) => op(ASSETS, "readwrite", (s) => s.put(asset));
  const deleteAsset = (id) => op(ASSETS, "readwrite", (s) => s.delete(id));
  const getAllAssetIds = () => op(ASSETS, "readonly", (s) => s.getAllKeys());
  const hasAsset = async (id) => (await op(ASSETS, "readonly", (s) => s.getKey(id))) != null;

  async function storageSizes(){
    const db=await openDB();
    return Promise.all([CONV,ASSETS].map(store=>new Promise((resolve,reject)=>{
      const req=db.transaction(store).objectStore(store).openCursor();
      let bytes=0;
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{
        const cursor=req.result;
        if(!cursor)return resolve(bytes);
        bytes+=store===ASSETS?cursor.value.bytes?.size||0:new Blob([JSON.stringify(cursor.value)]).size;
        cursor.continue();
      };
    })));
  }
  const api = {storageSizes,
    openDB, summaries, pruneAssets, deleteMany, storeAsset, mergeArchive, snapshot,
    kvGet, kvSet, kvDel,
    getConversation, getAllConversations, countConversations,
    deleteConversation, clearConversations, saveCapture, updateConversation,
    getAllFolders, putFolder, deleteFolderRecord,
    getAllPrompts, getPrompt, putPrompt, deletePrompt, recordPromptUse,
    getAsset, putAsset, deleteAsset, getAllAssetIds, hasAsset,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.AnamneDB = api;
})(typeof self !== "undefined" ? self : this);
