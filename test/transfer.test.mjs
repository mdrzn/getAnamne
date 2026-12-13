import {test} from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {execFileSync} from "node:child_process";
const require=createRequire(import.meta.url);
globalThis.self=globalThis;
globalThis.CAMParsers=require("../parsers.js");
globalThis.AnamneZip=require("../zip.js");
require("../transfer.js");
require("../search.js");
const node=(id,parent,role)=>({parent,message:{id,author:{role},content:{parts:[id]},create_time:parent?2:1}});
const gpt={id:"test",title:"Branches",mapping:{a:node("a",null,"user"),b:node("b","a","assistant"),c:node("c","a","assistant")},current_node:"c"};
const claude={uuid:"claude-id",name:"Claude test",chat_messages:[{sender:"human",text:"A search term",created_at:"2025-01-01"}]};
test("branches have distinct stable IDs, current branch first",()=>{
  const {conversations:c}=Transfer.parseHistory([gpt,claude,gpt]);
  assert.equal(c.length,3);
  assert.deepEqual(c.map(x=>x.messages.map(m=>m.text)),[["a","c"],["a","b"],["A search term"]]);
  assert.equal(c[0].id,"test");
  assert.equal(c[2].messages[0].time,"2025-01-01");
});
test("reads compressed exports and rejects damaged ZIP records",async()=>{
  const zip=execFileSync("python3",["-I","-c",'import sys,zipfile,io; b=io.BytesIO(); z=zipfile.ZipFile(b,"w",8); z.writestr("data/conversations.json",sys.stdin.buffer.read()); z.close(); sys.stdout.buffer.write(b.getvalue())'],{input:JSON.stringify([claude])});
  assert.equal((await Transfer.inspect(new File([zip],"test.zip"))).conversations.length,1);
  const bytes=AnamneZip.buildZip([{name:"conversations.json",data:new TextEncoder().encode(JSON.stringify([claude]))}]);
  bytes[54]^=1;
  await assert.rejects(Transfer.inspect(new File([bytes],"test.zip")),/Damaged/);
});
test("reject cyclic folders",()=>assert.throws(()=>Transfer.validate({folders:[{id:"f",parentId:"f",name:"f"}],conversations:[],assets:[],prompts:[]})));
test("search grammar",()=>{
  const c=Query.index({...Transfer.parseHistory([claude]).conversations[0],tags:["work"],images:[{}]});
  assert(Query.match(c,Query.parse('from:me "search term" has:image platform:claude after:2024-12-01 tag:work')));
  for (const q of ["from:ai search","before:2025-01-01","has:code",'"term search"']) assert(!Query.match(c,Query.parse(q)));
});
