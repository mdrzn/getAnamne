// Shared query grammar for the search worker and message navigation.
(function(root) {
  function parse(query) {
    const terms=[], fields={};
    for (const token of query.toLowerCase().match(/"[^"]*"|\S+/g)||[]) {
      const match=token.match(/^(platform|before|after|has|language|from|tag):(.+)$/);
      if (match) (fields[match[1]] ||= []).push(match[2]);
      else if (token.replaceAll('"',"")) terms.push(token.replaceAll('"',""));
    }
    return {terms,fields};
  }
  function index(c) {
    const messages=c.messages.map(m=>({role:m.role,text:m.text.toLowerCase()}));
    const text=messages.map(m=>m.text).join("\n");
    const date=CAMParsers.isoDate(CAMParsers.earliestTime(c));
    return {id:c.id,version:c.exportVersion,title:c.title.toLowerCase(),platform:c.platform,
      date,tags:c.tags||[],images:!!c.images?.length,messages,text,
      all:[c.title,...(c.tags||[]),...Object.values(c.saved||{}).map(v=>v.note||"")].join("\n").toLowerCase()+"\n"+text};
  }
  function match(c,{terms,fields:f}) {
    if (f.platform && !f.platform.includes(c.platform)) return false;
    if (f.before && c.date>=f.before[0] || f.after && c.date<f.after[0]) return false;
    if (f.tag?.some(tag=>!c.tags.some(t=>t.toLowerCase()===tag))) return false;
    if (f.has?.includes("image") && !c.images) return false;
    if (f.has?.includes("code") && !c.text.includes("\x60\x60\x60")) return false;
    if (f.language?.some(l=>!c.text.includes("\x60\x60\x60"+l))) return false;
    if (f.from) {
      const rows=c.messages.filter(m=>m.role===(["me","user"].includes(f.from[0])?"user":"assistant"));
      return rows.length>0 && terms.every(t=>rows.some(m=>m.text.includes(t)));
    }
    return terms.every(t=>c.all.includes(t));
  }
  root.Query={parse,index,match};
})(self);
