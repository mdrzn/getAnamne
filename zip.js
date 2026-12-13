// Minimal ZIP writer for "Export all". Entries are STORED (no compression):
// Markdown is small and images are already compressed, so deflate would buy
// little. Names are UTF-8 (general-purpose flag bit 11).
(function (root) {
  "use strict";

  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function dosDateTime(d) {
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    return { time, date };
  }

  // Two conversations can share a filename (same title, date and short id is
  // unlikely but possible), and a zip with duplicate names loses one on extract.
  function uniqueName(name, seen) {
    if (!seen.has(name)) return name;
    const dot = name.lastIndexOf(".");
    const slash = name.lastIndexOf("/");
    const [base, ext] = dot > slash ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
    let i = 2;
    while (seen.has(`${base} (${i})${ext}`)) i++;
    return `${base} (${i})${ext}`;
  }

  // entries: [{ name: "dir/file.md", data: Uint8Array }] → Uint8Array (.zip bytes)
  function writer(now = new Date()) {
    const enc = new TextEncoder();
    const { time, date } = dosDateTime(now);
    const seen = new Set();

    const centrals = [];
    let offset = 0;

    function add(e) {
      if (!e.name || /(^|[\\/])\.\.?([\\/]|$)|^[\\/]|\x00/.test(e.name)) throw Error("Invalid ZIP path");
      const name = uniqueName(e.name, seen);
      seen.add(name);
      const nameBytes = enc.encode(name);
      const data = e.data;
      const crc = crc32(data);

      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true);
      lh.setUint16(4, 20, true); // version needed
      lh.setUint16(6, 0x0800, true); // UTF-8 names
      lh.setUint16(8, 0, true); // stored
      lh.setUint16(10, time, true);
      lh.setUint16(12, date, true);
      lh.setUint32(14, crc, true);
      lh.setUint32(18, data.length, true);
      lh.setUint32(22, data.length, true);
      lh.setUint16(26, nameBytes.length, true);
      lh.setUint16(28, 0, true);


      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true);
      ch.setUint16(4, 20, true); // version made by
      ch.setUint16(6, 20, true);
      ch.setUint16(8, 0x0800, true);
      ch.setUint16(10, 0, true);
      ch.setUint16(12, time, true);
      ch.setUint16(14, date, true);
      ch.setUint32(16, crc, true);
      ch.setUint32(20, data.length, true);
      ch.setUint32(24, data.length, true);
      ch.setUint16(28, nameBytes.length, true);
      ch.setUint32(42, offset, true);
      centrals.push(new Uint8Array(ch.buffer), nameBytes);

      offset += 30 + nameBytes.length + data.length;
      if (offset>0xffffffff || seen.size>=65535 || nameBytes.length>65535) throw Error("ZIP exceeds classic ZIP limits. Export smaller batches.");
      return [new Uint8Array(lh.buffer), nameBytes, data];
    }
    function finish() {
    const cdSize = centrals.reduce((n, b) => n + b.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, seen.size, true);
    end.setUint16(10, seen.size, true);
    end.setUint32(12, cdSize, true);
    end.setUint32(16, offset, true);

    if (offset+cdSize+22>0xffffffff) throw Error("ZIP exceeds 4 GiB");
    return [...centrals,new Uint8Array(end.buffer)];
    }
    return {add,finish};
  }
  function buildZip(entries, now) {
    const w=writer(now);
    const parts = [...entries.flatMap(w.add), ...w.finish()];
    const out = new Uint8Array(parts.reduce((n, b) => n + b.length, 0));
    let p = 0;
    for (const b of parts) { out.set(b, p); p += b.length; }
    return out;
  }

  // Read only explicitly requested files. Nothing is extracted to disk.
  async function reader(file) {
    const view = async (start,size) => new DataView(await file.slice(start,start+size).arrayBuffer());
    const tail = await view(Math.max(0,file.size-65557),65557);
    let at = tail.byteLength-22;
    while (at>=0 && tail.getUint32(at,true)!==0x06054b50) at--;
    if (at<0) throw Error("Invalid ZIP");
    const count = tail.getUint16(at+10,true);
    let pos = tail.getUint32(at+16,true);
    const files = new Map();
    for (let i=0;i<count;i++) {
      const header = await view(pos,46);
      if (header.getUint32(0,true)!==0x02014b50) throw Error("Invalid ZIP directory or ZIP64");
      const len = header.getUint16(28,true);
      const name = new TextDecoder().decode(await view(pos+46,len));
      pos+=46+len+header.getUint16(30,true)+header.getUint16(32,true);
      if (files.has(name)) throw Error("Ambiguous duplicate archive entry");
      files.set(name,async () => {
        const offset = header.getUint32(42,true);
        const local = await view(offset,30);
        const start = offset+30+local.getUint16(26,true)+local.getUint16(28,true);
        const method = header.getUint16(10,true);
        const size = header.getUint32(24,true);
        if (size>512*1024*1024 || ![0,8].includes(method) || header.getUint16(8,true)&1) throw Error("Unsupported archive entry or file over 512 MiB");
        const blob = file.slice(start,start+header.getUint32(20,true));
        const stream = method ? blob.stream().pipeThrough(new DecompressionStream("deflate-raw")) : blob.stream();
        const bytes = new Uint8Array(size);
        let cursor = 0;
        const reader=stream.getReader();
        while(true) { const {value,done}=await reader.read(); if (done) break; bytes.set(value,cursor); cursor+=value.length; }
        if (cursor!==size || crc32(bytes)!==header.getUint32(16,true)) throw Error("Damaged archive entry");
        return bytes;
      });
    }
    return files;
  }
  const api = { buildZip, crc32, writer, reader };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.AnamneZip = api;
})(typeof self !== "undefined" ? self : this);
